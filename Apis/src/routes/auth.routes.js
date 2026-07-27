import { Router } from "express";
import { adminLogin, logout, me, refresh, requestOtp, verifyOtpCode } from "../controllers/auth.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { adminLoginLimiter, otpRequestLimiter, otpVerifyLimiter } from "../middleware/rateLimit.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();

router.post("/otp/request", otpRequestLimiter, asyncHandler(requestOtp));
router.post("/otp/verify", otpVerifyLimiter, asyncHandler(verifyOtpCode));
router.post("/admin/login", adminLoginLimiter, asyncHandler(adminLogin));
router.post("/refresh", asyncHandler(refresh));
router.post("/logout", asyncHandler(logout));
router.get("/me", requireAuth, asyncHandler(me));

export default router;
