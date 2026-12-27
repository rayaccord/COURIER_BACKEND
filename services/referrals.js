import Courier from "../models/Courier.js";

const CODE = /^[A-Z0-9-]{4,20}$/;

export const cleanReferralCode = (value) => {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";

  return CODE.test(code) ? code : "";
};

const phoneKey = (value) => String(value || "").replace(/\D/g, "").slice(-10);

const samePerson = (a, b) =>
  String(a._id) === String(b._id) ||
  String(a.email || "").trim().toLowerCase() === String(b.email || "").trim().toLowerCase() ||
  (phoneKey(a.phone).length >= 7 && phoneKey(a.phone) === phoneKey(b.phone));

export const saveInviter = async (courier, value) => {
  try {
    const code = cleanReferralCode(value);

    if (!code) return null;

    const inviter = await Courier.findOne({ referralCode: code, deletedAt: null }).select("email phone fullName");

    if (!inviter || samePerson(inviter, courier)) return null;

    const saved = await Courier.updateOne(
      { _id: courier._id, referredBy: null },
      { $set: { referredBy: inviter._id, referredByCode: code } }
    );

    if (!saved.modifiedCount) return null;

    await Courier.updateOne({ _id: inviter._id }, { $inc: { pendingReferrals: 1 } });

    return inviter._id;
  } catch (error) {
    console.error("Saving the inviter failed:", error.message);

    return null;
  }
};

export const countFirstDelivery = async (courierId) => {
  try {
    const courier = await Courier.findOneAndUpdate(
      { _id: courierId, referredBy: { $ne: null }, referralCountedAt: null },
      { $set: { referralCountedAt: new Date() } }
    ).select("referredBy");

    if (!courier) return false;

    await Courier.updateOne({ _id: courier.referredBy }, { $inc: { successfulReferrals: 1, pendingReferrals: -1 } });

    return true;
  } catch (error) {
    console.error("Counting the invited courier failed:", error.message);

    return false;
  }
};

export const referralView = async (couriers) => {
  const inviterIds = [...new Set(couriers.map((c) => c.referredBy && String(c.referredBy)).filter(Boolean))];

  const inviters = inviterIds.length ? await Courier.find({ _id: { $in: inviterIds } }).select("fullName") : [];

  const names = new Map(inviters.map((c) => [String(c._id), c.fullName]));

  return new Map(
    couriers.map((c) => [
      String(c._id),
      {
        referral_code: c.referralCode || "",
        invited_by: c.referredBy ? { id: String(c.referredBy), name: names.get(String(c.referredBy)) || "" } : null,
        invited_pending: Math.max(0, c.pendingReferrals || 0),
        invited_successful: c.successfulReferrals || 0,
      },
    ])
  );
};
