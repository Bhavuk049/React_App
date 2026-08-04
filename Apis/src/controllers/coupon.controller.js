import { z } from "zod";
import { prisma } from "../lib/prisma.js";

const USER_SELECT = { id: true, email: true, firstName: true, lastName: true, phone: true };

const emptyToNull = (v) => (v === "" || v === undefined ? null : v);

const couponBaseSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3)
    .max(30)
    .regex(/^[A-Za-z0-9_-]+$/, "Use letters, numbers, - or _ only")
    .transform((v) => v.toUpperCase()),
  description: z.string().trim().max(255).optional().or(z.literal("")),
  discountType: z.enum(["FIXED", "PERCENTAGE"]),
  discountValue: z.coerce.number().positive(),
  maxRedemptions: z.preprocess(emptyToNull, z.coerce.number().int().positive().nullable().optional()),
  perUserLimit: z.coerce.number().int().positive().default(1),
  minOrderAmount: z.preprocess(emptyToNull, z.coerce.number().min(0).nullable().optional()),
  expiresAt: z.preprocess(emptyToNull, z.coerce.date().nullable().optional()),
  isActive: z.boolean().optional(),
});

function withPercentageCheck(schema) {
  return schema.refine((data) => data.discountType !== "PERCENTAGE" || !data.discountValue || data.discountValue <= 100, {
    message: "Percentage discount can't exceed 100%",
    path: ["discountValue"],
  });
}

const createCouponSchema = withPercentageCheck(couponBaseSchema);
const updateCouponSchema = withPercentageCheck(couponBaseSchema.partial());

const adminListCouponsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.union([z.coerce.number().int().min(1).max(500), z.literal("all")]).default(10),
  sortKey: z.enum(["code", "discount", "minCart", "perUser", "usage", "expires", "status"]).default("code"),
  sortDirection: z.enum(["asc", "desc"]).default("asc"),
});

// Unlike Category/User's relation counts, redemptions has no soft-delete filter to worry
// about, so ordering by its unfiltered relation count is safe and matches what's displayed.
const COUPON_SORT_ORDER_BY = {
  code: (dir) => ({ code: dir }),
  discount: (dir) => ({ discountValue: dir }),
  minCart: (dir) => ({ minOrderAmount: dir }),
  perUser: (dir) => ({ perUserLimit: dir }),
  usage: (dir) => ({ redemptions: { _count: dir } }),
  expires: (dir) => ({ expiresAt: dir }),
  status: (dir) => ({ isActive: dir }),
};

export async function adminListCoupons(req, res) {
  const { page, pageSize, sortKey, sortDirection } = adminListCouponsQuerySchema.parse(req.query);
  const isAll = pageSize === "all";
  const where = { isDeleted: false };
  const orderBy = COUPON_SORT_ORDER_BY[sortKey](sortDirection);

  const [coupons, total] = await Promise.all([
    prisma.coupon.findMany({
      where,
      orderBy,
      include: { _count: { select: { redemptions: true } } },
      ...(isAll ? {} : { skip: (page - 1) * pageSize, take: pageSize }),
    }),
    prisma.coupon.count({ where }),
  ]);

  res.json({
    coupons,
    pagination: {
      page: isAll ? 1 : page,
      pageSize: isAll ? total : pageSize,
      total,
      totalPages: isAll ? 1 : Math.max(1, Math.ceil(total / pageSize)),
    },
  });
}

export async function adminGetCoupon(req, res) {
  const coupon = await prisma.coupon.findUnique({
    where: { id: req.params.id },
    include: {
      _count: { select: { redemptions: true } },
      redemptions: {
        orderBy: { createdAt: "desc" },
        include: {
          user: { select: USER_SELECT },
          order: { select: { id: true, total: true, status: true, createdAt: true } },
        },
      },
    },
  });

  if (!coupon) {
    return res.status(404).json({ error: "Coupon not found" });
  }

  res.json({ coupon });
}

export async function createCoupon(req, res) {
  const data = createCouponSchema.parse(req.body);

  const existing = await prisma.coupon.findUnique({ where: { code: data.code } });
  if (existing) {
    return res.status(409).json({ error: "A coupon with this code already exists." });
  }

  const coupon = await prisma.coupon.create({ data });
  res.status(201).json({ coupon });
}

export async function updateCoupon(req, res) {
  const data = updateCouponSchema.parse(req.body);

  if (data.code) {
    const existing = await prisma.coupon.findUnique({ where: { code: data.code } });
    if (existing && existing.id !== req.params.id) {
      return res.status(409).json({ error: "A coupon with this code already exists." });
    }
  }

  const coupon = await prisma.coupon.update({ where: { id: req.params.id }, data });
  res.json({ coupon });
}

export async function deleteCoupon(req, res) {
  const usageCount = await prisma.couponRedemption.count({ where: { couponId: req.params.id } });

  if (usageCount > 0) {
    return res.status(409).json({
      error: `This coupon has been used ${usageCount} time${usageCount === 1 ? "" : "s"}. Deactivate it instead of deleting.`,
    });
  }

  // Soft delete only — keeps the row (and its code) around instead of removing it.
  await prisma.coupon.update({ where: { id: req.params.id }, data: { isDeleted: true } });
  res.status(204).send();
}

// Shared by the checkout "apply coupon" preview and actual order placement — checks
// expiry, minimum cart value, and both the total and per-user redemption caps.
export async function resolveCoupon(tx, { code, userId, subtotal }) {
  const coupon = await tx.coupon.findUnique({ where: { code: code.trim().toUpperCase() } });

  if (!coupon || coupon.isDeleted || !coupon.isActive) {
    return { ok: false, error: "Invalid or inactive coupon code." };
  }
  if (coupon.expiresAt && coupon.expiresAt < new Date()) {
    return { ok: false, error: "This coupon has expired." };
  }
  if (coupon.minOrderAmount && subtotal < Number(coupon.minOrderAmount)) {
    return { ok: false, error: `This coupon requires a minimum cart value of ₹${Number(coupon.minOrderAmount)}.` };
  }
  if (coupon.maxRedemptions != null) {
    const totalUses = await tx.couponRedemption.count({ where: { couponId: coupon.id } });
    if (totalUses >= coupon.maxRedemptions) {
      return { ok: false, error: "This coupon has reached its usage limit." };
    }
  }

  const userUses = await tx.couponRedemption.count({ where: { couponId: coupon.id, userId } });
  if (userUses >= coupon.perUserLimit) {
    return { ok: false, error: "You've already used this coupon the maximum number of times." };
  }

  const discountAmount =
    coupon.discountType === "PERCENTAGE"
      ? Math.round(((subtotal * Number(coupon.discountValue)) / 100) * 100) / 100
      : Math.round(Math.min(Number(coupon.discountValue), subtotal) * 100) / 100;

  return { ok: true, coupon, discountAmount };
}

const validateCouponSchema = z.object({
  code: z.string().trim().min(1),
  subtotal: z.coerce.number().min(0),
});

export async function validateCoupon(req, res) {
  const { code, subtotal } = validateCouponSchema.parse(req.body);

  const result = await resolveCoupon(prisma, { code, userId: req.user.sub, subtotal });
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }

  res.json({
    coupon: {
      id: result.coupon.id,
      code: result.coupon.code,
      discountType: result.coupon.discountType,
      discountValue: result.coupon.discountValue,
    },
    discountAmount: result.discountAmount,
  });
}
