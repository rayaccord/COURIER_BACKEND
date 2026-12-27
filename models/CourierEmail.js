import mongoose from "mongoose";

export const EMAIL_KINDS = [
  "approved",
  "rejected",
  "paused",
  "offer",
  "delivered",
  "payout_sent",
  "payout_refused",
  "payout_failed",
];

export const EMAIL_STATUSES = ["queued", "sending", "sent", "failed", "skipped"];

const courierEmailSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
    },

    kind: {
      type: String,
      enum: EMAIL_KINDS,
      required: true,
    },

    courier: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Courier",
      required: true,
    },

    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      default: null,
    },

    assignment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Assignment",
      default: null,
    },

    withdrawal: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Withdrawal",
      default: null,
    },

    status: {
      type: String,
      enum: EMAIL_STATUSES,
      default: "queued",
    },

    tries: {
      type: Number,
      default: 0,
    },

    nextTryAt: {
      type: Date,
      default: Date.now,
    },

    lockedUntil: {
      type: Date,
      default: null,
    },

    expiresAt: {
      type: Date,
      required: true,
    },

    lastError: {
      type: String,
      default: "",
    },

    sentAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    autoIndex: false,
    autoCreate: false,
  }
);

courierEmailSchema.index({ key: 1 }, { unique: true });

courierEmailSchema.index({ status: 1, nextTryAt: 1 });

courierEmailSchema.index({ courier: 1, kind: 1, sentAt: 1 });

courierEmailSchema.index({ createdAt: -1 });

const CourierEmail = mongoose.model("CourierEmail", courierEmailSchema);

export default CourierEmail;
