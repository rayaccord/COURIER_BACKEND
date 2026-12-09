const TEXT = ["email", "password", "fullName", "phone"];
const CODES = ["code"];

const textFields = (req, res, next) => {
  const body = req.body || {};
  const bad =
    TEXT.some((key) => body[key] !== undefined && body[key] !== null && typeof body[key] !== "string") ||
    CODES.some((key) => body[key] !== undefined && body[key] !== null && !["string", "number"].includes(typeof body[key]));

  if (bad) {
    return res.status(400).json({ message: "Please check the details and try again" });
  }

  next();
};

export default textFields;
