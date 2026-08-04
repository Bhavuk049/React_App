import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { uploadsRoot } from "../middleware/upload.js";

const MAX_PRODUCT_IMAGES = 5;

const booleanString = z
  .enum(["true", "false"])
  .transform((v) => v === "true")
  .optional();

const productSchema = z.object({
  name: z.string().min(2),
  slug: z.string().min(2).regex(/^[a-z0-9-]+$/, "slug must be lowercase kebab-case"),
  description: z.string().min(1),
  price: z.coerce.number().positive(),
  purchasePrice: z.coerce.number().min(0).optional(),
  purchaseGstInclusive: booleanString,
  compareAtPrice: z.coerce.number().positive().optional(),
  stock: z.coerce.number().int().min(0).optional(),
  barcode: z.string().trim().max(64).optional(),
  gstRate: z.coerce.number().int().min(0).max(50).optional(),
  gstInclusive: booleanString,
  isActive: booleanString,
  isFeatured: booleanString,
  categoryId: z.string().uuid(),
});

// Empty barcode input should mean "no barcode" (null), not an empty string —
// several products with barcode="" would otherwise collide on the unique index.
function normalizeBarcode(data) {
  if ("barcode" in data) {
    data.barcode = data.barcode ? data.barcode : null;
  }
  return data;
}

function buildUploadedImageUrls(files) {
  return (files || []).map((file) => `/uploads/products/${file.filename}`);
}

async function deleteImageFiles(imageUrls) {
  await Promise.all(
    imageUrls
      .filter((url) => url.startsWith("/uploads/"))
      .map((url) => fs.unlink(path.join(uploadsRoot, url.replace("/uploads/", ""))).catch(() => {})),
  );
}

const SORT_ORDER_BY = {
  newest: { createdAt: "desc" },
  price_asc: { price: "asc" },
  price_desc: { price: "desc" },
};

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  category: z.string().optional(),
  search: z.string().optional(),
  featured: z.coerce.boolean().optional(),
  sort: z.enum(["newest", "price_asc", "price_desc"]).default("newest"),
});

// Admin list view additionally supports pageSize="all" (e.g. the bulk products grid,
// which needs the whole catalog in one shot) with a higher numeric ceiling too, plus
// column sorting — this has to happen in the DB query (sort-then-paginate), not on
// whatever page of rows happens to already be fetched client-side.
const adminListQuerySchema = listQuerySchema.extend({
  pageSize: z.union([z.coerce.number().int().min(1).max(2000), z.literal("all")]).default(10),
  sortKey: z.enum(["name", "category", "price", "stock", "status"]).default("name"),
  sortDirection: z.enum(["asc", "desc"]).default("asc"),
});

const ADMIN_SORT_ORDER_BY = {
  name: (dir) => ({ name: dir }),
  category: (dir) => ({ category: { name: dir } }),
  price: (dir) => ({ price: dir }),
  stock: (dir) => ({ stock: dir }),
  status: (dir) => ({ isActive: dir }),
};

export async function listProducts(req, res) {
  const { page, pageSize, category, search, featured, sort } = listQuerySchema.parse(req.query);

  const where = {
    isActive: true,
    isDeleted: false,
    category: {
      isActive: true,
      isDeleted: false,
      ...(category ? { slug: category } : {}),
    },
    ...(featured ? { isFeatured: true } : {}),
    ...(search
      ? { name: { contains: search, mode: "insensitive" } }
      : {}),
  };

  const [products, total] = await Promise.all([
    prisma.product.findMany({
      where,
      omit: { purchasePrice: true },
      include: { category: true },
      orderBy: SORT_ORDER_BY[sort],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.product.count({ where }),
  ]);

  res.json({
    products,
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  });
}

export async function getProduct(req, res) {
  const product = await prisma.product.findUnique({
    where: { slug: req.params.slug },
    omit: { purchasePrice: true },
    include: { category: true },
  });
  if (
    !product ||
    product.isDeleted ||
    !product.isActive ||
    product.category.isDeleted ||
    !product.category.isActive
  ) {
    return res.status(404).json({ error: "Product not found" });
  }
  res.json({ product });
}

export async function createProduct(req, res) {
  const data = normalizeBarcode(productSchema.parse(req.body));
  const images = buildUploadedImageUrls(req.files);

  if (images.length > MAX_PRODUCT_IMAGES) {
    return res.status(400).json({ error: `You can upload up to ${MAX_PRODUCT_IMAGES} images per product.` });
  }

  const product = await prisma.product.create({ data: { ...data, images } });
  res.status(201).json({ product });
}

export async function updateProduct(req, res) {
  const current = await prisma.product.findUnique({ where: { id: req.params.id } });
  if (!current) {
    return res.status(404).json({ error: "Product not found" });
  }

  const bodyKeys = Object.keys(req.body);
  const isPublishToggleOnly =
    bodyKeys.length === 1 && bodyKeys[0] === "isActive" && (!req.files || req.files.length === 0);

  if (current.isActive && !isPublishToggleOnly) {
    return res.status(409).json({
      error: "Unpublish this product before editing it, then publish it again once you're done.",
    });
  }

  const data = normalizeBarcode(productSchema.partial().parse(req.body));
  const newImages = buildUploadedImageUrls(req.files);

  let existingImages = [];
  if (req.body.existingImages) {
    try {
      existingImages = JSON.parse(req.body.existingImages);
    } catch {
      return res.status(400).json({ error: "Invalid existingImages value" });
    }
  }

  const images = [...existingImages, ...newImages];
  if (images.length > MAX_PRODUCT_IMAGES) {
    return res.status(400).json({ error: `You can upload up to ${MAX_PRODUCT_IMAGES} images per product.` });
  }

  const replacingImages = req.body.existingImages !== undefined || newImages.length > 0;

  const product = await prisma.product.update({
    where: { id: req.params.id },
    data: {
      ...data,
      ...(replacingImages ? { images } : {}),
    },
  });

  if (replacingImages) {
    const droppedImages = current.images.filter((url) => !images.includes(url));
    await deleteImageFiles(droppedImages);
  }

  res.json({ product });
}

// Soft delete only — the row (and its images) stay in place so the product can
// still be found via bulk-import revival or a future restore feature.
export async function deleteProduct(req, res) {
  await prisma.product.update({ where: { id: req.params.id }, data: { isDeleted: true } });
  res.status(204).send();
}

export async function adminGetProduct(req, res) {
  const product = await prisma.product.findUnique({
    where: { id: req.params.id },
    include: { category: true },
  });
  if (!product) {
    return res.status(404).json({ error: "Product not found" });
  }

  // Product logs merge two sources: order items (stock reduced at checkout) and
  // manual stock adjustments made from the admin "Update stock" modal.
  const [orderReductions, manualAdjustments] = await Promise.all([
    prisma.orderItem.findMany({
      where: { productId: req.params.id },
      select: {
        id: true,
        quantity: true,
        order: {
          select: {
            id: true,
            createdAt: true,
            status: true,
            channel: true,
            guestName: true,
            user: { select: { firstName: true, lastName: true, email: true } },
          },
        },
      },
    }),
    prisma.productStockLog.findMany({
      where: { productId: req.params.id },
      select: {
        id: true,
        delta: true,
        createdAt: true,
        admin: { select: { firstName: true, lastName: true, email: true } },
      },
    }),
  ]);

  const productLogs = [
    ...orderReductions.map((item) => ({
      type: "order",
      id: item.id,
      delta: -item.quantity,
      createdAt: item.order.createdAt,
      order: item.order,
    })),
    ...manualAdjustments.map((log) => ({
      type: "manual",
      id: log.id,
      delta: log.delta,
      createdAt: log.createdAt,
      admin: log.admin,
    })),
  ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  res.json({ product, productLogs });
}

const stockAdjustSchema = z.object({
  delta: z.coerce.number().int().refine((v) => v !== 0, "Enter a non-zero quantity"),
});

// Stock adjustments are independent of the publish lock — restocking or correcting
// inventory shouldn't require unpublishing a live product first.
export async function adminUpdateStock(req, res) {
  const { delta } = stockAdjustSchema.parse(req.body);

  const current = await prisma.product.findUnique({ where: { id: req.params.id } });
  if (!current) {
    return res.status(404).json({ error: "Product not found" });
  }
  if (current.stock + delta < 0) {
    return res.status(400).json({ error: `Cannot reduce stock below 0 (current stock: ${current.stock}).` });
  }

  const [product] = await prisma.$transaction([
    prisma.product.update({
      where: { id: req.params.id },
      data: { stock: { increment: delta } },
    }),
    prisma.productStockLog.create({
      data: { productId: req.params.id, delta, adminId: req.user.sub },
    }),
  ]);
  res.json({ product });
}

export async function adminListProducts(req, res) {
  const { page, pageSize, category, search, sortKey, sortDirection } = adminListQuerySchema.parse(req.query);
  const isAll = pageSize === "all";

  const where = {
    isDeleted: false,
    ...(category ? { category: { slug: category } } : {}),
    ...(search ? { name: { contains: search, mode: "insensitive" } } : {}),
  };

  const orderBy = sortKey ? ADMIN_SORT_ORDER_BY[sortKey](sortDirection) : { createdAt: "desc" };

  const [products, total] = await Promise.all([
    prisma.product.findMany({
      where,
      include: { category: true },
      orderBy,
      ...(isAll ? {} : { skip: (page - 1) * pageSize, take: pageSize }),
    }),
    prisma.product.count({ where }),
  ]);

  res.json({
    products,
    pagination: {
      page: isAll ? 1 : page,
      pageSize: isAll ? total : pageSize,
      total,
      totalPages: isAll ? 1 : Math.max(1, Math.ceil(total / pageSize)),
    },
  });
}
