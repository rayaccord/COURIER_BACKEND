import Assignment from "../models/Assignment.js";
import Order from "../models/Order.js";
import Courier from "../models/Courier.js";
import Transaction from "../models/Transaction.js";
import settings from "../config/settings.js";
import { recordEvent } from "../services/deliveryEvents.js";
import { cashRequired, isCashOrder } from "../services/cash.js";
import fs from "fs";
import { ARRIVAL_KIND, ARRIVAL_STEPS, arrivalNote, isManual, reportedPoint } from "../services/arrival.js";
import { saveCourierLocation } from "../services/courierLocation.js";
import { TERMS_MESSAGE, termsDone } from "../services/terms.js";
import { weekEarnings } from "../services/earnings.js";
import { countFirstDelivery } from "../services/referrals.js";
import { emailDelivered } from "../services/courierEmails.js";
import {
  ACTIVE_STATUSES,
  BEFORE_PICKUP,
  LEGACY_STATUS,
  NEXT_STATUS,
  autoDispatch,
  offerView,
  releaseCourier,
} from "../services/dispatch.js";
import {
  distanceMeters,
  pointOf,
} from "../services/geo.js";
import Platform from "../models/Platform.js";
import { emitToCourier } from "../sockets/socketServer.js";

const redispatchIfAuto = async (order, exclude) => {
  if (order?.dispatchMode !== "auto" || order.status !== "pending") {
    return;
  }

  const platform = order.platform
    ? await Platform.findById(order.platform)
    : null;

  await autoDispatch({ order, platform, exclude }).catch((error) =>
    console.error("Auto dispatch failed:", error.message)
  );
};

/* GET PENDING ORDERS */
export const getPendingOrders = async (req, res) => {
  try {
    const now = new Date();

    const courier = await Courier.findById(req.user.id);

    const orders = await Order.find({
      status: { $in: ["pending", "assigned"] },
      assignedCouriers: req.user.id,
    }).sort({ createdAt: -1 });

    const offers = await Assignment.find({
      courier: req.user.id,
      status: "offered",
      expiresAt: { $gt: now },
      delivery: { $in: orders.map((order) => order._id) },
    });

    const offerFor = new Map(
      offers.map((offer) => [String(offer.delivery), offer])
    );

    const visible = orders
      .filter(
        (order) =>
          order.status === "pending" ||
          offerFor.has(String(order._id))
      )
      .map((order) => {
        const offer = offerFor.get(String(order._id));

        return offerView(
          order,
          courier,
          offer?.expiresAt || null,
          offer || null
        );
      });

    return res.json(visible);
  } catch (err) {
    return res.status(500).json({
      error: err.message,
    });
  }
};

export const acceptOrder =
  async (req, res) => {
    try {
      const me = await Courier.findById(req.user.id).select("termsVersion");

      if (me && !(await termsDone(me))) {
        return res.status(403).json({ message: TERMS_MESSAGE, code: "terms_required" });
      }

      const order =
        await Order.findById(
          req.params.id
        );

      if (!order) {
        return res.status(404).json({
          message: "Order not found",
        });
      }

      const existingActiveOrder =
        await Order.findOne({
          courier: req.user.id,
          status: { $in: ACTIVE_STATUSES },
        });

      if (existingActiveOrder) {
        return res.status(400).json({
          message:
            "Complete your current delivery before accepting a new one",
        });
      }

      const now = new Date();

      let assignment = null;

      if (order.status === "assigned") {
        assignment = await Assignment.findOneAndUpdate(
          {
            _id: order.currentAssignment,
            courier: req.user.id,
            status: "offered",
            expiresAt: { $gt: now },
          },
          {
            $set: {
              status: "accepted",
              respondedAt: now,
            },
          },
          { returnDocument: "after" }
        );

        if (!assignment) {
          return res.status(409).json({
            message:
              "This delivery request has expired or was given to another courier",
          });
        }
      } else if (
        order.status !== "pending" ||
        !order.assignedCouriers.some(
          (id) => id.toString() === req.user.id
        )
      ) {
        return res.status(409).json({
          message: "Order already accepted",
        });
      }

      const accepted = await Order.findOneAndUpdate(
        {
          _id: order._id,
          courier: null,
          status: order.status,
          ...(assignment
            ? { currentAssignment: assignment._id }
            : { assignedCouriers: req.user.id }),
        },
        {
          $set: {
            status: "accepted",
            courier: req.user.id,
            statusChangedAt: now,
          },
        },
        { returnDocument: "after" }
      );

      if (!accepted) {
        if (assignment) {
          await Assignment.updateOne(
            { _id: assignment._id },
            { $set: { status: "cancelled", reason: "delivery changed" } }
          );
        }

        return res.status(409).json({
          message: "Order already accepted",
        });
      }

      if (!assignment) {
        assignment = await Assignment.create({
          delivery: accepted._id,
          platform: accepted.platform,
          courier: req.user.id,
          source: "auto",
          status: "accepted",
          offeredAt: accepted.createdAt,
          respondedAt: now,
        });

        accepted.currentAssignment = assignment._id;

        await accepted.save();
      }

      const acceptedCourier =
        await Courier.findById(req.user.id);

      await recordEvent({
        order: accepted,
        event: "assignment.accepted",
        courier: acceptedCourier,
        assignment,
        actor: "courier",
      });

      for (const courierId of accepted.assignedCouriers) {
        if (courierId.toString() !== req.user.id) {
          emitToCourier(courierId, "order-accepted", accepted._id);
        }
      }

      res.status(200).json({
        message: "Order accepted",
        order: accepted,
      });
    } catch (error) {
      console.error("Accept order failed:", error);

      res.status(500).json({
        message: "Server Error",
      });
    }
  };

const creditCourier = async (order) => {
  const courier = await Courier.findById(order.courier);

  if (!courier) {
    return;
  }

  const reference = `EARNING-${order._id}`;

  if (await Transaction.exists({ reference })) {
    return;
  }

  const earning = Number(order.fee || 0);

  const platform = order.platform
    ? await Platform.findById(order.platform)
    : null;

  // A platform such as Hooks can pay its couriers itself, by bank
  // transfer from its own admin wallet. Those earnings still count in
  // the courier's history and totals, but never in the balance the
  // courier can withdraw here, so nobody is paid twice.
  const paidByPlatform = platform?.payoutBy === "platform";

  const after = await Courier.findOneAndUpdate(
    { _id: courier._id },
    {
      $inc: {
        [paidByPlatform ? "wallet.paidByPlatform" : "wallet.available"]: earning,
        "wallet.today": earning,
        "wallet.weekly": earning,
        "wallet.monthly": earning,
        "wallet.totalEarned": earning,
        completedOrders: 1,
      },
    },
    { returnDocument: "after" }
  );

  const balanceBefore = after.wallet.available - (paidByPlatform ? 0 : earning);

  courier.wallet = after.wallet;

  await Transaction.create({
    walletId: courier._id,
    courier: courier._id,
    type: "earning",
    amount: earning,
    balanceBefore,
    balanceAfter: courier.wallet.available,
    reference,
    orderId: order._id,
    status: "completed",
    paidBy: paidByPlatform ? "platform" : "courier",
    paidByName: paidByPlatform ? platform.name : "",
  });
};

const PICKUP_CHECK = ["arrived_pickup", "picked_up"];

const CODE_RULES = {
  delivery: {
    field: "deliveryCode",
    attempts: "deliveryCodeAttempts",
    lastWrong: "deliveryCodeLastWrong",
    lockedUntil: "deliveryCodeLockedUntil",
    keys: ["deliveryCode", "delivery_code"],
    required: () => settings.deliveryCodeRequired,
    name: "delivery",
    person: "customer",
  },
  pickup: {
    field: "pickupCode",
    attempts: "pickupCodeAttempts",
    lastWrong: "pickupCodeLastWrong",
    lockedUntil: "pickupCodeLockedUntil",
    keys: ["pickupCode", "pickup_code"],
    required: () => settings.pickupCodeRequired,
    name: "pickup",
    person: "vendor",
  },
};

const checkCode = async (order, body, rule) => {
  const code = String(rule.keys.map((key) => body?.[key]).find((value) => value !== undefined && value !== null) ?? "").trim();

  if ((order[rule.attempts] || 0) >= settings.deliveryCodeTries) {
    const waitMs = order[rule.lockedUntil] ? new Date(order[rule.lockedUntil]).getTime() - Date.now() : 0;

    if (waitMs > 0) {
      const minutes = Math.max(1, Math.ceil(waitMs / 60000));

      return {
        status: 429,
        body: {
          message: `Too many wrong ${rule.name} codes. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"} or call Hooks support.`,
          code: `${rule.name}_code_locked`,
        },
      };
    }

    await Order.updateOne({ _id: order._id }, { $set: { [rule.attempts]: 0, [rule.lastWrong]: "", [rule.lockedUntil]: null } });

    order[rule.attempts] = 0;
    order[rule.lastWrong] = "";
  }

  if (!code && rule.required()) {
    return {
      status: 400,
      body: {
        message: `Ask the ${rule.person} for the 4 digit ${rule.name} code.`,
        code: `${rule.name}_code_required`,
      },
    };
  }

  const wrong = {
    status: 400,
    body: {
      message: `The ${rule.name} code is wrong. Ask the ${rule.person} again.`,
      code: `${rule.name}_code_wrong`,
    },
  };

  if (!code) return null;

  if (code === order[rule.lastWrong]) return wrong;

  const lockUntil = new Date(Date.now() + settings.deliveryCodeLockSeconds * 1000);
  const nextTry = { $add: [{ $ifNull: [`$${rule.attempts}`, 0] }, 1] };

  const claimed = await Order.findOneAndUpdate(
    { _id: order._id, [rule.attempts]: { $not: { $gte: settings.deliveryCodeTries } } },
    [
      {
        $set: {
          [rule.attempts]: nextTry,
          [rule.lockedUntil]: { $cond: [{ $gte: [nextTry, settings.deliveryCodeTries] }, lockUntil, `$${rule.lockedUntil}`] },
        },
      },
    ],
    { returnDocument: "after", updatePipeline: true }
  ).select(`+${rule.field}`);

  if (!claimed) {
    return {
      status: 429,
      body: {
        message: `Too many wrong ${rule.name} codes. Try again in ${Math.max(1, Math.ceil(settings.deliveryCodeLockSeconds / 60))} minutes or call Hooks support.`,
        code: `${rule.name}_code_locked`,
      },
    };
  }

  if (code === claimed[rule.field]) {
    await Order.updateOne(
      { _id: order._id },
      { $inc: { [rule.attempts]: -1 }, ...(claimed[rule.attempts] >= settings.deliveryCodeTries ? { $set: { [rule.lockedUntil]: null } } : {}) }
    );
    return null;
  }

  await Order.updateOne({ _id: order._id }, { $set: { [rule.lastWrong]: code } });

  return wrong;
};

const DROPOFF_CHECK = ["arrived_delivery", "delivered"];

export const updateOrderStatus =
  async (req, res) => {
    let keepPhoto = false;

    res.on("finish", () => {
      if (req.file && !keepPhoto && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    });

    try {
      const requested =
        LEGACY_STATUS[req.body?.status] || req.body?.status;

      const order =
        await Order.findById(
          req.params.id
        ).select("+deliveryCode +deliveryCodeLastWrong +pickupCode +pickupCodeLastWrong");

      if (!order) {
        return res.status(404).json({
          message: "Order not found",
        });
      }

      const allowedStatuses = [
        ...Object.values(NEXT_STATUS),
        "failed",
      ];

      if (!allowedStatuses.includes(requested)) {
        return res.status(400).json({
          message: "Invalid status",
        });
      }

      if (
        !order.courier ||
        order.courier.toString() !== req.user.id
      ) {
        return res.status(403).json({
          message: "You are not assigned to this order",
        });
      }

      const courier = await Courier.findById(req.user.id);

      if (!courier) {
        return res.status(404).json({
          message: "Courier not found",
        });
      }

      if (requested !== "failed" && order.status === requested) {
        return res.status(200).json({
          message: "Order updated",
          order: await Order.findById(order._id),
        });
      }

      const reported = reportedPoint(req.body);

      if (reported) {
        await saveCourierLocation(req.user.id, reported.lat, reported.lng);
      }

      const courierPoint = reported ? { lat: reported.lat, lng: reported.lng } : pointOf(courier.location);

      let arrival = null;

      if (requested === "failed") {
        if (!ACTIVE_STATUSES.includes(order.status)) {
          return res.status(400).json({
            message: "Delivery is already closed",
          });
        }
      } else {
        if (NEXT_STATUS[order.status] !== requested) {
          return res.status(400).json({
            message: `You cannot change the delivery from "${order.status}" to "${requested}". You must complete the current delivery step first.`,
          });
        }

        const target = PICKUP_CHECK.includes(requested)
          ? pointOf(order.pickupLocation)
          : DROPOFF_CHECK.includes(requested)
            ? pointOf(order.dropoffLocation)
            : null;

        const arrivedBefore = !ARRIVAL_STEPS.includes(requested) && order.arrivals?.[ARRIVAL_KIND[requested]]?.at;

        if (!arrivedBefore && (target || PICKUP_CHECK.includes(requested) || DROPOFF_CHECK.includes(requested))) {
          if (!target) {
            return res.status(400).json({
              message: PICKUP_CHECK.includes(requested)
                ? "Pickup location is unavailable."
                : "Customer location is unavailable.",
            });
          }

          if (!courierPoint) {
            return res.status(400).json({
              message:
                "Your current location is unavailable. Please enable location services and try again.",
            });
          }

          const distance = distanceMeters(courierPoint, target);

          const allowed = settings.geofenceMeters + Math.min(reported?.accuracy || 0, 100);

          const place = PICKUP_CHECK.includes(requested) ? "pickup" : "customer address";

          if (PICKUP_CHECK.includes(requested) && distance > allowed && distance > settings.pickupPhotoMaxMeters) {
            const away = distance >= 1000 ? `${(distance / 1000).toFixed(1)} km` : `${Math.round(distance)} m`;

            return res.status(400).json({
              message: `Your GPS shows you about ${away} from the restaurant or shop. Go to the pickup address to confirm the pickup.`,
              code: "too_far_from_pickup",
              distance: Math.round(distance),
            });
          }

          const codeProves = PICKUP_CHECK.includes(requested) && settings.pickupCodeRequired && Boolean(order.pickupCode) && distance <= settings.pickupPhotoMaxMeters;

          if (distance <= allowed || codeProves) {
            if (ARRIVAL_STEPS.includes(requested)) {
              arrival = { method: "gps", lat: courierPoint.lat, lng: courierPoint.lng, accuracy: reported?.accuracy || 0, distance, at: new Date() };
            }
          } else if (ARRIVAL_STEPS.includes(requested) && isManual(req.body)) {
            if (!req.file) {
              return res.status(400).json({
                message: `Take a photo at the ${place} to confirm you have arrived.`,
                code: "photo_required",
                distance: Math.round(distance),
              });
            }

            arrival = { method: "manual", lat: courierPoint.lat, lng: courierPoint.lng, accuracy: reported?.accuracy || 0, distance, at: new Date(), photoFile: req.file.filename };
          } else {
            return res.status(400).json({
              message: ARRIVAL_STEPS.includes(requested)
                ? `Your GPS shows you about ${Math.round(distance)} m from the ${place}. If you are there, confirm your arrival with a photo.`
                : `You must be at the ${place} before continuing.`,
              code: ARRIVAL_STEPS.includes(requested) ? "far_from_location" : "not_at_location",
              distance: Math.round(distance),
            });
          }
        }
      }

      if (requested === "delivered" && cashRequired() && isCashOrder(order) && !order.cash?.collectedAt) {
        return res.status(400).json({
          message: "Collect the cash and take a photo before you mark the order delivered.",
          code: "cash_required",
        });
      }

      const codeRule = requested === "delivered" ? CODE_RULES.delivery : requested === "picked_up" ? CODE_RULES.pickup : null;

      if (codeRule && order[codeRule.field]) {
        const refusal = await checkCode(order, req.body, codeRule);

        if (refusal) {
          return res.status(refusal.status).json(refusal.body);
        }
      }

      const updated = await Order.findOneAndUpdate(
        {
          _id: order._id,
          courier: req.user.id,
          status: order.status,
        },
        {
          $set: {
            status: requested,
            statusChangedAt: new Date(),
            ...(arrival ? { [`arrivals.${ARRIVAL_KIND[requested]}`]: arrival } : {}),
            ...(requested === "failed"
              ? { cancelReason: String(req.body?.reason || "").slice(0, 300) }
              : {}),
          },
        },
        { returnDocument: "after" }
      );

      if (!updated) {
        return res.status(409).json({
          message: "The delivery was changed. Please refresh.",
        });
      }

      const assignment =
        ["delivered", "failed"].includes(requested) && updated.currentAssignment
          ? await Assignment.findByIdAndUpdate(
              updated.currentAssignment,
              { $set: { status: "completed", reason: requested } },
              { returnDocument: "after" }
            )
          : updated.currentAssignment
            ? await Assignment.findById(updated.currentAssignment)
            : null;

      await recordEvent({
        order: updated,
        event: `delivery.${requested}`,
        courier,
        assignment,
        actor: "courier",
        location: courierPoint,
        note: requested === "failed" ? updated.cancelReason : arrival ? arrivalNote(ARRIVAL_KIND[requested], arrival) : "",
      });

      keepPhoto = Boolean(arrival?.photoFile);

      if (requested === "delivered") {
        await creditCourier(updated);
        await countFirstDelivery(courier._id);
        emailDelivered(updated);
      }

      res.status(200).json({
        message:
          requested === "failed"
            ? "Delivery marked as failed"
            : "Order updated",
        order: updated,
      });
    } catch (error) {
      console.error("Update order status failed:", error);

      res.status(500).json({
        message: "Server Error",
      });
    }
  };

export const getActiveOrder =
  async (req, res) => {
    try {
      const order =
        await Order.findOne({
          courier: req.user.id,
          status: { $in: ACTIVE_STATUSES },
        });

      res.status(200).json(order || null);
    } catch (error) {
      res.status(500).json({
        message: "Server Error",
      });
    }
  };

  export const getOrderHistory =
  async (req, res) => {
    try {

      const orders =
        await Order.find({
          courier: req.user.id,
          status: "delivered",
        })
        .sort({
          updatedAt: -1,
        });

      res.status(200).json(
        orders
      );

    } catch (error) {

      res.status(500).json({
        message:
          "Failed to fetch history",
      });

    }
  };


const declineOrder = async (req, res, reason) => {
  const order =
    await Order.findById(
      req.params.id
    );

  if (!order) {
    return res.status(404).json({
      message: "Order not found",
    });
  }

  const now = new Date();

  const courier = await Courier.findById(req.user.id);

  if (order.status === "assigned") {
    const assignment = await Assignment.findOneAndUpdate(
      {
        _id: order.currentAssignment,
        courier: req.user.id,
        status: "offered",
      },
      {
        $set: {
          status: "rejected",
          respondedAt: now,
          reason,
        },
      },
      { returnDocument: "after" }
    );

    if (!assignment) {
      return res.status(403).json({
        message: "You are not assigned to this order",
      });
    }

    const released = await Order.findOneAndUpdate(
      {
        _id: order._id,
        currentAssignment: assignment._id,
        status: "assigned",
      },
      {
        $set: {
          status: "pending",
          currentAssignment: null,
          assignedCouriers: [],
          statusChangedAt: now,
        },
      },
      { returnDocument: "after" }
    );

    if (released) {
      await recordEvent({
        order: released,
        event: "assignment.rejected",
        courier,
        assignment,
        actor: "courier",
        note: reason,
      });

      await redispatchIfAuto(released, [req.user.id]);
    }

    return res.status(200).json({
      message: "Order rejected",
    });
  }

  if (
    order.courier &&
    order.courier.toString() === req.user.id
  ) {
    if (!BEFORE_PICKUP.includes(order.status)) {
      return res.status(400).json({
        message:
          "The order cannot be rejected after pickup",
      });
    }

    const released = await releaseCourier({
      order,
      courierId: req.user.id,
      assignmentStatus: "rejected",
      reason,
      event: "assignment.rejected",
      actor: "courier",
    });

    if (!released) {
      return res.status(409).json({
        message: "The delivery was changed. Please refresh.",
      });
    }

    await redispatchIfAuto(released, [req.user.id]);

    return res.status(200).json({
      message: "Order rejected",
    });
  }

  if (
    order.status === "pending" &&
    order.assignedCouriers.some(
      (id) => id.toString() === req.user.id
    )
  ) {
    const updated = await Order.findOneAndUpdate(
      { _id: order._id, status: "pending" },
      { $pull: { assignedCouriers: order.assignedCouriers.find((id) => id.toString() === req.user.id) } },
      { returnDocument: "after" }
    );

    if (updated) {
      const assignment = await Assignment.create({
        delivery: updated._id,
        platform: updated.platform,
        courier: req.user.id,
        source: "auto",
        status: "rejected",
        offeredAt: updated.createdAt,
        respondedAt: now,
        reason,
      });

      await recordEvent({
        order: updated,
        event: "assignment.rejected",
        courier,
        assignment,
        actor: "courier",
        note: reason,
      });
    }

    return res.status(200).json({
      message: "Order rejected",
    });
  }

  if (order.courier) {
    return res.status(403).json({
      message:
        "Another courier is assigned to this order",
    });
  }

  return res.status(403).json({
    message: "You are not assigned to this order",
  });
};

export const rejectOrder =
  async (req, res) => {
    try {
      return await declineOrder(
        req,
        res,
        String(req.body?.reason || "declined by courier").slice(0, 300)
      );
    } catch (error) {
      console.error("Reject order failed:", error);

      res.status(500).json({
        message: "Failed to reject order",
      });
    }
  };

  export const getCourierStats =
  async (req, res) => {

    try {

      const deliveredOrders =
        await Order.find({
          courier: req.user.id,
          status: "delivered",
        });

      const totalDeliveries =
        deliveredOrders.length;

      const totalEarnings =
        deliveredOrders.reduce(
          (sum, order) =>
            sum + (order.fee || 0),
          0
        );

      const averageFee =
        totalDeliveries
          ? (
              totalEarnings /
              totalDeliveries
            ).toFixed(2)
          : 0;

      res.json({
        totalDeliveries,
        totalEarnings,
        averageFee,
      });

    } catch (error) {

      res.status(500).json({
        message:
          "Failed to fetch stats",
      });

    }
  };



  



export const cancelOrder =
  async (req, res) => {
    try {
      const order =
        await Order.findById(
          req.params.id
        );

      if (!order) {
        return res.status(404).json({
          message: "Order not found",
        });
      }

      if (
        !order.courier ||
        order.courier.toString() !== req.user.id
      ) {
        return res.status(403).json({
          message: "You are not assigned to this order",
        });
      }

      if (!BEFORE_PICKUP.includes(order.status)) {
        return res.status(400).json({
          message:
            "After pickup the delivery cannot be dropped. Mark it as failed instead.",
        });
      }

      const released = await releaseCourier({
        order,
        courierId: req.user.id,
        assignmentStatus: "cancelled",
        reason: String(req.body?.reason || "dropped by courier").slice(0, 300),
        event: "assignment.cancelled",
        actor: "courier",
      });

      if (!released) {
        return res.status(409).json({
          message: "The delivery was changed. Please refresh.",
        });
      }

      await redispatchIfAuto(released, [req.user.id]);

      res.status(200).json({
        message: "You have been removed from this delivery",
        order: released,
      });
    } catch (error) {
      console.error("Cancel order failed:", error);

      res.status(500).json({
        message: "Failed to cancel order",
      });
    }
  };


  export const getEarningsAnalytics =
  async (req, res) => {

    try {

      const {
        start,
        end,
      } = req.query;

      const startDate =
        new Date(start);

      const endDate =
        new Date(end);

      endDate.setHours(
        23,
        59,
        59,
        999
      );

      const orders =
        await Order.find({
          courier: req.user.id,
          status: "delivered",
          updatedAt: {
            $gte: startDate,
            $lte: endDate,
          },
        });

      const totalOrders =
        orders.length;

      const totalEarnings =
        orders.reduce(
          (sum, order) =>
            sum + (order.fee || 0),
          0
        );

      const averageOrderValue =
        totalOrders > 0
          ? (
              totalEarnings /
              totalOrders
            ).toFixed(2)
          : 0;

      res.status(200).json({
        totalOrders,
        totalEarnings,
        averageOrderValue,
      });

    } catch (error) {

      res.status(500).json({
        message:
          "Failed to fetch analytics",
      });

    }
  };



  export const getWeeklyEarnings =
async (req, res) => {

  try {

    const weekData =
      await weekEarnings(req.user.id);

    res.json(weekData);

  } catch (error) {

    res.status(500).json({

      message:
        "Failed to fetch weekly earnings",

    });

  }

};
