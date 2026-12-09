import Courier from "../models/Courier.js";
import Terms from "../models/Terms.js";
import { currentTerms, termsView } from "../services/terms.js";
import { pushAllCouriers } from "../services/courierPush.js";

export const myTerms = async (req, res) => {
  try {
    const courier = await Courier.findById(req.user.id).select("termsVersion");

    if (!courier) {
      return res.status(404).json({ message: "Courier not found" });
    }

    res.json(termsView(await currentTerms(), courier));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const acceptTerms = async (req, res) => {
  try {
    const terms = await currentTerms();

    if (!terms.version || Number(req.body?.version) !== terms.version) {
      return res.status(409).json({ message: "These terms were changed. Please read the new terms", version: terms.version });
    }

    const courier = await Courier.findByIdAndUpdate(
      req.user.id,
      { $set: { termsVersion: terms.version, termsAcceptedAt: new Date() } },
      { returnDocument: "after" }
    );

    if (!courier) {
      return res.status(404).json({ message: "Courier not found" });
    }

    res.json(termsView(terms, courier));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const termsInfo = async (req, res) => {
  const terms = await currentTerms();

  res.json({ text: terms.text || "", version: terms.version || 0, updated_at: terms.updatedAt || null });
};

export const saveTerms = async (req, res) => {
  const text = String(req.body?.text || "").trim();

  if (!text) {
    return res.status(400).json({ message: "Write the terms and conditions" });
  }

  if (text.length > 50000) {
    return res.status(400).json({ message: "The terms are too long" });
  }

  const terms = await Terms.findOneAndUpdate(
    { key: "courier" },
    { $set: { text }, $inc: { version: 1 } },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
  );

  const notified = await pushAllCouriers(
    "Courier terms and conditions updated",
    "Hooks changed the courier terms and conditions. Open the app to read and accept them.",
    { screen: "terms" }
  );

  res.json({ text: terms.text, version: terms.version, updated_at: terms.updatedAt, notified });
};

export const notifyCouriers = async (req, res) => {
  const title = String(req.body?.title || "").trim().slice(0, 100);
  const body = String(req.body?.body || "").trim().slice(0, 300);
  const data = req.body?.data && typeof req.body.data === "object" && !Array.isArray(req.body.data) ? req.body.data : {};

  if (!title || !body) {
    return res.status(400).json({ message: "Write a title and a message" });
  }

  res.json({ notified: await pushAllCouriers(title, body, data) });
};
