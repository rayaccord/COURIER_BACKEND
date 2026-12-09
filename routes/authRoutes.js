import express from "express";
import upload from "../middleware/upload.js";
import rateLimit from "../middleware/rateLimit.js";

import {
  registerCourier,
  verifyCourier,
  resendVerificationCode,
  loginCourier,
  forgotPassword,
  verifyResetCode,
  resetPassword,
} from "../controllers/authController.js";
import { googleComplete, googleLogin } from "../controllers/googleAuthController.js";
import authMiddleware from "../middleware/authMiddleware.js";
import cleanUploads from "../middleware/cleanUploads.js";
import textFields from "../middleware/textFields.js";
import generateToken from "../utils/generateToken.js";

const router = express.Router();

router.use(textFields);

const codeLimit = rateLimit({ max: 10, windowMs: 15 * 60 * 1000 });
const emailLimit = rateLimit({ max: 5, windowMs: 15 * 60 * 1000 });

/* REGISTER */
router.post(
  "/register",
  emailLimit,
  cleanUploads,
  upload.fields([
    {
      name: "governmentIdFront",
      maxCount: 1,
    },
    {
      name: "governmentIdBack",
      maxCount: 1,
    },
    {
      name: "vehiclePhoto",
      maxCount: 1,
    },
  ]),
  registerCourier
);

router.post("/google", googleLogin);

router.post(
  "/google/complete",
  emailLimit,
  cleanUploads,
  upload.fields([
    { name: "governmentIdFront", maxCount: 1 },
    { name: "governmentIdBack", maxCount: 1 },
    { name: "vehiclePhoto", maxCount: 1 },
  ]),
  googleComplete
);

/* VERIFY ACCOUNT */
router.post("/verify", codeLimit, verifyCourier);

router.post(
  "/resend-verification",
  emailLimit,
  resendVerificationCode
);

/* LOGIN */
router.post("/login", rateLimit({ max: 20, windowMs: 15 * 60 * 1000 }), loginCourier);

/* FORGOT PASSWORD */
router.post(
  "/forgot-password",
  emailLimit,
  forgotPassword
);

/* VERIFY RESET CODE */
router.post(
  "/verify-reset-code",
  codeLimit,
  verifyResetCode
);

/* RESET PASSWORD */
router.post(
  "/reset-password",
  codeLimit,
  resetPassword
);

router.post("/refresh", authMiddleware, (req, res) => {
  res.json({ token: generateToken(req.user.id, req.user.tokenVersion) });
});

export default router;