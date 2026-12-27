import settings from "../config/settings.js";
import Assignment from "../models/Assignment.js";
import Courier from "../models/Courier.js";
import CourierEmail from "../models/CourierEmail.js";
import Order from "../models/Order.js";
import Transaction from "../models/Transaction.js";
import Withdrawal from "../models/Withdrawal.js";
import { renderCourierEmail } from "./courierEmailTemplates.js";

const MINUTE = 60 * 1000;

const KEEP_TRYING_MS = 12 * 60 * MINUTE;

const TOO_LATE_MS = 30 * MINUTE;

const LOCK_MS = 2 * MINUTE;

const SEND_TIMEOUT_MS = 20 * 1000;

const PER_RUN = 50;

const PAYOUT_STATES = {
  payout_sent: "successful",
  payout_refused: "rejected",
  payout_failed: "failed",
};

let indexes = null;

const prepare = () => {
  indexes ??= CourierEmail.createIndexes().catch((error) => {
    indexes = null;
    throw error;
  });

  return indexes;
};

const queue = (kind, key, courier, values = {}) => {
  if (!settings.courierEmails) return;

  prepare()
    .then(() =>
      CourierEmail.create({
        key: `${kind}:${key}`,
        kind,
        courier,
        expiresAt: new Date(Date.now() + KEEP_TRYING_MS),
        ...values,
      })
    )
    .catch((error) => {
      if (error.code !== 11000) console.error("Courier email was not queued:", kind, error.message);
    });
};

export const emailApproval = (courier, before) => {
  if (before.approval === courier.approval || !["approved", "rejected", "paused"].includes(courier.approval)) return;

  queue(courier.approval, `${courier._id}:${before.at ? new Date(before.at).getTime() : 0}`, courier._id);
};

export const emailOffer = (order, courier, assignment) => {
  if (!settings.courierEmails) return;

  const left = assignment.expiresAt.getTime() - Date.now();

  queue("offer", `${order._id}:${courier._id}`, courier._id, {
    order: order._id,
    assignment: assignment._id,
    expiresAt: assignment.expiresAt,
    nextTryAt: new Date(Date.now() + Math.min(settings.courierEmailOfferWaitMs, left / 4)),
  });
};

export const emailDelivered = (order) => queue("delivered", String(order._id), order.courier, { order: order._id });

export const emailPayout = (withdrawal) => {
  const kind = Object.keys(PAYOUT_STATES).find((name) => PAYOUT_STATES[name] === withdrawal.status);

  if (kind) queue(kind, String(withdrawal._id), withdrawal.courier, { withdrawal: withdrawal._id });
};

const skip = (reason) => ({ skip: reason });

const shopOf = (order) => (order.restaurantName === "Pickup" ? "" : order.restaurantName);

const clock = (date) => {
  const local = new Date(date.getTime() + settings.earningsUtcOffsetHours * 60 * MINUTE);

  return local.toISOString().slice(11, 16);
};

const offerValues = async (row, courier) => {
  const now = new Date();

  const offer = await Assignment.findOne({ _id: row.assignment, courier: courier._id, status: "offered", expiresAt: { $gt: now } });

  if (!offer) return skip("The offer is answered or over");

  if (!courier.online || courier.approval !== "approved") return skip("The courier is offline");

  const sent = await CourierEmail.countDocuments({ courier: courier._id, kind: "offer", sentAt: { $gte: new Date(now - 60 * MINUTE) } });

  if (sent >= settings.courierEmailOffersPerHour) return skip("Enough offer emails in this hour");

  const order = await Order.findById(row.order).select("restaurantName fee");

  return order ? { shop: shopOf(order), amount: order.fee, until: clock(offer.expiresAt) } : skip("The delivery was removed");
};

const deliveredValues = async (row) => {
  const [order, earning] = await Promise.all([
    Order.findById(row.order).select("restaurantName externalReference orderNumber"),
    Transaction.findOne({ reference: `EARNING-${row.order}`, type: "earning" }).select("amount paidByName"),
  ]);

  if (!order) return skip("The delivery was removed");

  if (!earning) throw new Error("The earning is not saved yet");

  return { shop: shopOf(order), reference: order.externalReference || order.orderNumber, amount: earning.amount, paidBy: earning.paidByName };
};

const payoutValues = async (row) => {
  const withdrawal = await Withdrawal.findById(row.withdrawal).select("amount status rejectionReason failureReason");

  if (!withdrawal || withdrawal.status !== PAYOUT_STATES[row.kind]) return skip("The payout changed again");

  return { amount: withdrawal.amount, reason: withdrawal.rejectionReason || withdrawal.failureReason };
};

const contentOf = async (row) => {
  const courier = await Courier.findById(row.courier).select("fullName email approval approvalNote online deletedAt");

  if (!courier || courier.deletedAt) return skip("The account is closed");

  let values = {};

  if (row.kind === "offer") values = await offerValues(row, courier);
  else if (row.kind === "delivered") values = await deliveredValues(row);
  else if (PAYOUT_STATES[row.kind]) values = await payoutValues(row);
  else if (courier.approval !== row.kind) values = skip("The account changed again");
  else values = { reason: courier.approvalNote };

  return values.skip ? values : { to: courier.email, ...renderCourierEmail(row.kind, courier.fullName, values) };
};

const safeError = (error) =>
  String(error?.message || error)
    .replace(/[^\s@<>"']+@[^\s@<>"']+/g, "[address]")
    .replace(/\bre_\w+/g, "[key]")
    .replace(/\d(?:[\s-]?\d){6,}/g, "[number]")
    .slice(0, 200);

const finish = (row, values) =>
  CourierEmail.updateOne({ _id: row._id, status: "sending", tries: row.tries }, { $set: { lockedUntil: null, ...values } });

const claim = () => {
  const now = new Date();

  return CourierEmail.findOneAndUpdate(
    {
      $or: [
        { status: "queued", nextTryAt: { $lte: now } },
        { status: "sending", lockedUntil: { $lte: now } },
      ],
    },
    {
      $set: { status: "sending", lockedUntil: new Date(now.getTime() + LOCK_MS) },
      $inc: { tries: 1 },
    },
    { sort: { nextTryAt: 1 }, returnDocument: "after" }
  );
};

const deliver = async (row, mail) => {
  const { sendCourierEmail } = await import("../utils/sendEmail.js");

  let timer;

  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("The email service did not answer")), SEND_TIMEOUT_MS);
  });

  try {
    await Promise.race([sendCourierEmail(mail, `courier-${row._id}`), late]);
  } finally {
    clearTimeout(timer);
  }
};

const sendOne = async (row) => {
  const now = Date.now();

  if (now - row.nextTryAt.getTime() > TOO_LATE_MS) {
    await finish(row, { status: "skipped", lastError: "Too late, the emails were off or the service was down" });
    return false;
  }

  if (now > row.expiresAt.getTime()) {
    await finish(row, row.kind === "offer" ? { status: "skipped", lastError: "The offer is answered or over" } : { status: "failed" });
    return false;
  }

  try {
    const mail = await contentOf(row);

    if (mail.skip) {
      await finish(row, { status: "skipped", lastError: mail.skip });
      return false;
    }

    await deliver(row, mail);
  } catch (error) {
    if (error.code !== "invalid_idempotent_request") {
      const wait = settings.courierEmailRetryMs[row.tries - 1];

      const again = wait !== undefined && Date.now() + wait < row.expiresAt.getTime();

      await finish(row, {
        status: again ? "queued" : "failed",
        lastError: safeError(error),
        ...(again ? { nextTryAt: new Date(Date.now() + wait) } : {}),
      });

      console.error(`Courier email ${row.kind} failed, try ${row.tries}:`, safeError(error));

      return true;
    }
  }

  await finish(row, { status: "sent", sentAt: new Date(), lastError: "" });

  return true;
};

let running = false;

export const sendCourierEmails = async () => {
  if (running) return;

  running = true;

  try {
    await prepare();

    for (let i = 0; i < PER_RUN; i += 1) {
      const row = await claim();

      if (!row) return;

      if (await sendOne(row)) {
        await new Promise((resolve) => setTimeout(resolve, settings.courierEmailGapMs));
      }
    }
  } finally {
    running = false;
  }
};

export const startCourierEmailWorker = () => {
  if (!settings.courierEmails) return null;

  return setInterval(() => {
    sendCourierEmails().catch((error) => console.error("Courier email worker error:", error.message));
  }, settings.workerIntervalMs);
};
