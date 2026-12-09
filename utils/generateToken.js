import jwt from "jsonwebtoken";

const generateToken = (id, version = 0) => {
  return jwt.sign(
    { id, tv: Number(version || 0) },
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRES_IN || "7d",
    }
  );
};

export default generateToken;