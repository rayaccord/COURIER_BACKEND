import mongoose from "mongoose";

import settings from "../config/settings.js";
import CourierEmail, { EMAIL_KINDS, EMAIL_STATUSES } from "../models/CourierEmail.js";

const PAGE = 50;

const view = (row) => ({
  id: String(row._id),
  kind: row.kind,
  status: row.status,
  tries: row.tries,
  error: row.lastError,
  courier: row.courier ? { id: String(row.courier._id), name: row.courier.fullName, email: row.courier.email } : null,
  delivery_id: row.order ? String(row.order) : null,
  withdrawal_id: row.withdrawal ? String(row.withdrawal) : null,
  created_at: row.createdAt,
  sent_at: row.sentAt,
  next_try_at: row.status === "queued" ? row.nextTryAt : null,
});

export const listCourierEmails = async (req, res) => {
  try {
    const { status, kind, courier } = req.query;

    const filter = {
      ...(EMAIL_STATUSES.includes(status) ? { status } : {}),
      ...(EMAIL_KINDS.includes(kind) ? { kind } : {}),
      ...(typeof courier === "string" && mongoose.isValidObjectId(courier) ? { courier } : {}),
    };

    const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);

    const [total, failed, rows] = await Promise.all([
      CourierEmail.countDocuments(filter),
      CourierEmail.countDocuments({ status: "failed" }),
      CourierEmail.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * PAGE)
        .limit(PAGE)
        .populate("courier", "fullName email"),
    ]);

    return res.json({
      enabled: settings.courierEmails,
      total,
      failed,
      page,
      pages: Math.max(1, Math.ceil(total / PAGE)),
      emails: rows.map(view),
    });
  } catch (error) {
    console.error("Courier email list failed:", error.message);

    return res.status(500).json({ message: "Could not load the emails" });
  }
};
