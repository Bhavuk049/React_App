import { Router } from "express";
import {
  adminGetProduct,
  adminListProducts,
  adminUpdateStock,
  createProduct,
  deleteProduct,
  getProduct,
  listProducts,
  updateProduct,
} from "../controllers/product.controller.js";
import {
  bulkImportProducts,
  bulkUpdateProducts,
  exportProducts,
} from "../controllers/productBulk.controller.js";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { processProductImages, uploadProductImages, uploadProductSheet } from "../middleware/upload.js";

const router = Router();

router.get("/", asyncHandler(listProducts));
router.get("/admin", requireAuth, requireAdmin, asyncHandler(adminListProducts));
router.get("/admin/:id", requireAuth, requireAdmin, asyncHandler(adminGetProduct));
// Static paths below must stay ahead of the "/:slug" and "/:id" param routes,
// otherwise Express would match e.g. "export"/"bulk" as a slug or id value.
router.get("/export", requireAuth, requireAdmin, asyncHandler(exportProducts));
router.get("/:slug", asyncHandler(getProduct));
router.post(
  "/",
  requireAuth,
  requireAdmin,
  uploadProductImages,
  processProductImages,
  asyncHandler(createProduct),
);
router.post(
  "/bulk-import",
  requireAuth,
  requireAdmin,
  uploadProductSheet,
  asyncHandler(bulkImportProducts),
);
router.patch("/bulk", requireAuth, requireAdmin, asyncHandler(bulkUpdateProducts));
router.patch(
  "/:id",
  requireAuth,
  requireAdmin,
  uploadProductImages,
  processProductImages,
  asyncHandler(updateProduct),
);
router.patch("/:id/stock", requireAuth, requireAdmin, asyncHandler(adminUpdateStock));
router.delete("/:id", requireAuth, requireAdmin, asyncHandler(deleteProduct));

export default router;
