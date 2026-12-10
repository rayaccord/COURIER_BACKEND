import Terms from "../models/Terms.js";

export const termsRequired = () => String(process.env.TERMS_REQUIRED || "").toLowerCase() === "true";

export const TERMS_MESSAGE = "Please read and accept the Hooks courier terms, privacy policy and agreement first";

export const DOCUMENTS = [
  { kind: "terms", key: "courier", title: "Terms and conditions", field: "termsVersion", at: "termsAcceptedAt" },
  { kind: "privacy", key: "courier_privacy", title: "Privacy policy", field: "privacyVersion", at: "privacyAcceptedAt" },
  { kind: "agreement", key: "courier_agreement", title: "Courier agreement", field: "agreementTextVersion", at: "agreementTextAcceptedAt" },
];

export const documentOf = (kind) => DOCUMENTS.find((d) => d.kind === kind);

export const currentTerms = async () => (await Terms.findOne({ key: "courier" }).lean()) || { text: "", version: 0 };

export const currentDocuments = async () => {
  const rows = await Terms.find({ key: { $in: DOCUMENTS.map((d) => d.key) } }).lean();

  return DOCUMENTS.map((doc) => {
    const row = rows.find((r) => r.key === doc.key) || {};

    return { ...doc, text: row.text || "", version: row.version || 0, updatedAt: row.updatedAt || null };
  });
};

export const termsAccepted = (courier, terms) => !terms.version || Number(courier.termsVersion || 0) >= terms.version;

export const documentAccepted = (courier, doc) => !doc.version || Number(courier?.[doc.field] || 0) >= doc.version;

export const termsDone = async (courier) =>
  !termsRequired() || (await currentDocuments()).every((doc) => documentAccepted(courier, doc));

export const termsView = (terms, courier) => ({
  text: terms.text || "",
  version: terms.version || 0,
  updated_at: terms.updatedAt || null,
  accepted: termsAccepted(courier, terms),
});

export const documentView = (doc, courier) => ({
  kind: doc.kind,
  title: doc.title,
  text: doc.text,
  version: doc.version,
  updated_at: doc.updatedAt,
  ...(courier ? { accepted: documentAccepted(courier, doc) } : {}),
});
