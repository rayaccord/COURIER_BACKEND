import Courier from "../models/Courier.js";
import Terms from "../models/Terms.js";
import { currentDocuments, currentTerms, documentOf, documentView, termsView } from "../services/terms.js";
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

const saveDocument = async (kind, rawText) => {
  const doc = documentOf(kind);
  const text = String(rawText || "").trim();

  if (!doc) return { status: 404, body: { message: "Unknown document" } };
  if (!text) return { status: 400, body: { message: `Write the ${doc.title.toLowerCase()}` } };
  if (text.length > 50000) return { status: 400, body: { message: "The text is too long" } };

  const saved = await Terms.findOneAndUpdate(
    { key: doc.key },
    { $set: { text }, $inc: { version: 1 } },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
  );

  const notified = await pushAllCouriers(
    `Courier ${doc.title.toLowerCase()} updated`,
    `Hooks changed the courier ${doc.title.toLowerCase()}. Open the app to read and accept it.`,
    { screen: "terms", document: doc.kind }
  );

  return { status: 200, body: { kind: doc.kind, title: doc.title, text: saved.text, version: saved.version, updated_at: saved.updatedAt, notified } };
};

export const saveTerms = async (req, res) => {
  const result = await saveDocument("terms", req.body?.text);
  if (result.status === 400) return res.status(400).json({ message: "Write the terms and conditions" });
  res.status(result.status).json(result.body);
};

export const listDocuments = async (req, res) => {
  res.json((await currentDocuments()).map((doc) => documentView(doc)));
};

export const putDocument = async (req, res) => {
  const result = await saveDocument(req.params.kind, req.body?.text);
  res.status(result.status).json(result.body);
};

export const myDocuments = async (req, res) => {
  const courier = await Courier.findById(req.user.id).lean();

  if (!courier) {
    return res.status(404).json({ message: "Courier not found" });
  }

  res.json((await currentDocuments()).filter((doc) => doc.text).map((doc) => documentView(doc, courier)));
};

export const acceptDocument = async (req, res) => {
  const doc = (await currentDocuments()).find((d) => d.kind === req.params.kind);

  if (!doc || !doc.version) {
    return res.status(404).json({ message: "Unknown document" });
  }

  if (Number(req.body?.version) !== doc.version) {
    return res.status(409).json({ message: `The ${doc.title.toLowerCase()} changed. Please read it again`, version: doc.version });
  }

  const courier = await Courier.findByIdAndUpdate(
    req.user.id,
    { $set: { [doc.field]: doc.version, [doc.at]: new Date() } },
    { returnDocument: "after" }
  ).lean();

  if (!courier) {
    return res.status(404).json({ message: "Courier not found" });
  }

  res.json(documentView(doc, courier));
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
