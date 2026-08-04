import { Router } from "express";
import {
  adminGetCoupon,
  adminListCoupons,
  createCoupon,
  deleteCoupon,
  updateCoupon,
  validateCoupon,
} from "../controllers/coupon.controller.js";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();

router.post("/validate", requireAuth, asyncHandler(validateCoupon));
router.get("/admin", requireAuth, requireAdmin, asyncHandler(adminListCoupons));
router.get("/admin/:id", requireAuth, requireAdmin, asyncHandler(adminGetCoupon));
router.post("/", requireAuth, requireAdmin, asyncHandler(createCoupon));
router.patch("/:id", requireAuth, requireAdmin, asyncHandler(updateCoupon));
router.delete("/:id", requireAuth, requireAdmin, asyncHandler(deleteCoupon));

export default router;
