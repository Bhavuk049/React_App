import { Router } from "express";
import { addToCart, clearCart, getCart, removeCartItem, updateCartItem } from "../controllers/cart.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();

router.use(requireAuth);

router.get("/", asyncHandler(getCart));
router.post("/", asyncHandler(addToCart));
router.patch("/:productId", asyncHandler(updateCartItem));
router.delete("/:productId", asyncHandler(removeCartItem));
router.delete("/", asyncHandler(clearCart));

export default router;
