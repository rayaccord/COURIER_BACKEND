import Terms from "../models/Terms.js";

export const termsRequired = () => String(process.env.TERMS_REQUIRED || "").toLowerCase() === "true";

export const TERMS_MESSAGE = "Please read and accept the Hooks courier terms and conditions first";

export const currentTerms = async () => (await Terms.findOne({ key: "courier" }).lean()) || { text: "", version: 0 };

export const termsAccepted = (courier, terms) => !terms.version || Number(courier.termsVersion || 0) >= terms.version;

export const termsDone = async (courier) => !termsRequired() || termsAccepted(courier, await currentTerms());

export const termsView = (terms, courier) => ({
  text: terms.text || "",
  version: terms.version || 0,
  updated_at: terms.updatedAt || null,
  accepted: termsAccepted(courier, terms),
});
