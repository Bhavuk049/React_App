import crypto from "node:crypto";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { razorpay } from "../lib/razorpay.js";
import { resolveCoupon } from "./coupon.controller.js";

function withCheckoutRefinements(schema) {
  return schema
    .refine((data) => data.deliveryMethod !== "HOME_DELIVERY" || !!data.addressId, {
      message: "Select a delivery address",
      path: ["addressId"],
    })
    .refine((data) => data.deliveryMethod !== "PICKUP" || !!data.contactPhone, {
      message: "Enter a 10-digit phone number",
      path: ["contactPhone"],
    });
}

const checkoutItemsBase = z.object({
  deliveryMethod: z.enum(["HOME_DELIVERY", "PICKUP"]).default("HOME_DELIVERY"),
  addressId: z.string().uuid().optional(),
  contactPhone: z.string().regex(/^\d{10}$/, "Enter a 10-digit phone number").optional(),
  couponCode: z.string().trim().min(1).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.coerce.number().int().min(1),
      }),
    )
    .min(1),
});

// COD has nothing to verify, so it's created immediately. ONLINE (Razorpay) orders go
// through createRazorpayCheckoutOrder + confirmRazorpayOrder below instead — no Order row
// (and no stock decrement) exists until the payment signature is verified, so a cancelled
// or failed payment simply leaves nothing behind.
const codCheckoutSchema = withCheckoutRefinements(checkoutItemsBase);
const razorpayCheckoutSchema = withCheckoutRefinements(checkoutItemsBase);
const razorpayConfirmSchema = withCheckoutRefinements(
  checkoutItemsBase.extend({
    razorpay_order_id: z.string().min(1),
    razorpay_payment_id: z.string().min(1),
    razorpay_signature: z.string().min(1),
  }),
);

const USER_SELECT = { id: true, email: true, firstName: true, lastName: true, phone: true };
const ORDER_INCLUDE = { items: true, address: true, couponRedemption: { include: { coupon: true } } };
// Razorpay identifiers are admin-only (see AdminOrderDetailPage) — customer-facing order
// responses omit them rather than just hiding them in the customer-facing UI.
const RAZORPAY_FIELDS_OMIT = { razorpayOrderId: true, razorpayPaymentId: true, razorpaySignature: true };

async function assertAddressOwnership(userId, deliveryMethod, addressId) {
  if (deliveryMethod !== "HOME_DELIVERY") return;
  const address = await prisma.address.findUnique({ where: { id: addressId } });
  if (!address || address.userId !== userId || address.isDeleted) {
    throw Object.assign(new Error("Address not found"), { status: 404 });
  }
}

async function assertItemsAvailable(items) {
  const products = await prisma.product.findMany({
    where: { id: { in: items.map((item) => item.productId) }, isDeleted: false },
  });
  const productById = new Map(products.map((p) => [p.id, p]));

  for (const item of items) {
    const product = productById.get(item.productId);
    if (!product || !product.isActive) {
      throw Object.assign(new Error("One of the items in your cart is no longer available."), { status: 400 });
    }
    if (product.stock < item.quantity) {
      throw Object.assign(new Error(`${product.name} only has ${product.stock} left in stock.`), { status: 409 });
    }
  }

  const subtotal = items.reduce((sum, item) => sum + Number(productById.get(item.productId).price) * item.quantity, 0);
  return { productById, subtotal };
}

export async function createOrder(req, res) {
  const { deliveryMethod, addressId, contactPhone, couponCode, items } = codCheckoutSchema.parse(req.body);

  await assertAddressOwnership(req.user.sub, deliveryMethod, addressId);
  const { productById, subtotal } = await assertItemsAvailable(items);
  const shippingFee = 0;

  const order = await prisma.$transaction(async (tx) => {
    let discountAmount = 0;
    let appliedCoupon = null;
    if (couponCode) {
      const result = await resolveCoupon(tx, { code: couponCode, userId: req.user.sub, subtotal });
      if (!result.ok) {
        throw Object.assign(new Error(result.error), { status: 400 });
      }
      discountAmount = result.discountAmount;
      appliedCoupon = result.coupon;
    }
    const total = Math.round((subtotal - discountAmount + shippingFee) * 100) / 100;

    const created = await tx.order.create({
      data: {
        userId: req.user.sub,
        deliveryMethod,
        addressId: deliveryMethod === "HOME_DELIVERY" ? addressId : null,
        contactPhone: deliveryMethod === "PICKUP" ? contactPhone : null,
        paymentMethod: "COD",
        isPaid: false,
        subtotal,
        discountType: appliedCoupon?.discountType ?? null,
        discountValue: appliedCoupon?.discountValue ?? null,
        discountAmount,
        shippingFee,
        total,
        items: {
          create: items.map((item) => {
            const product = productById.get(item.productId);
            return {
              productId: product.id,
              name: product.name,
              price: product.price,
              quantity: item.quantity,
              gstRate: product.gstRate,
              gstInclusive: product.gstInclusive,
            };
          }),
        },
        ...(appliedCoupon
          ? {
              couponRedemption: {
                create: { couponId: appliedCoupon.id, userId: req.user.sub, discountAmount },
              },
            }
          : {}),
      },
      omit: RAZORPAY_FIELDS_OMIT,
      include: ORDER_INCLUDE,
    });

    for (const item of items) {
      await tx.product.update({
        where: { id: item.productId },
        data: { stock: { decrement: item.quantity } },
      });
    }

    return created;
  });

  res.status(201).json({ order });
}

// Phase 1 of the online-payment flow: validate the cart/address/coupon and open a
// Razorpay order for the computed total. Nothing is written to our own DB yet — no Order
// row, no stock decrement — so if the customer cancels or the payment fails, there is
// simply nothing to clean up.
export async function createRazorpayCheckoutOrder(req, res) {
  const { deliveryMethod, addressId, couponCode, items } = razorpayCheckoutSchema.parse(req.body);

  await assertAddressOwnership(req.user.sub, deliveryMethod, addressId);
  const { subtotal } = await assertItemsAvailable(items);

  let discountAmount = 0;
  if (couponCode) {
    const result = await resolveCoupon(prisma, { code: couponCode, userId: req.user.sub, subtotal });
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    discountAmount = result.discountAmount;
  }
  const total = Math.round((subtotal - discountAmount) * 100) / 100;

  let razorpayOrder;
  try {
    razorpayOrder = await razorpay.orders.create({ amount: Math.round(total * 100), currency: "INR" });
  } catch (err) {
    return res.status(502).json({ error: "Could not start the payment. Please try again." });
  }

  res.json({
    razorpayKeyId: process.env.RAZORPAY_KEY_ID,
    razorpayOrder: { id: razorpayOrder.id, amount: razorpayOrder.amount, currency: razorpayOrder.currency },
  });
}

// Phase 2: only reached once Razorpay has actually returned a payment + signature. The
// signature is the cryptographic proof the payment succeeded (see Razorpay's docs) — only
// after it checks out do we create the Order, already paid and confirmed, and decrement stock.
export async function confirmRazorpayOrder(req, res) {
  const {
    deliveryMethod,
    addressId,
    contactPhone,
    couponCode,
    items,
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
  } = razorpayConfirmSchema.parse(req.body);

  const expectedSignature = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest("hex");

  if (expectedSignature !== razorpay_signature) {
    return res.status(400).json({ error: "Payment verification failed." });
  }

  const alreadyUsed = await prisma.order.findUnique({ where: { razorpayOrderId: razorpay_order_id } });
  if (alreadyUsed) {
    return res.status(409).json({ error: "This payment has already been used to place an order." });
  }

  await assertAddressOwnership(req.user.sub, deliveryMethod, addressId);
  let productById;
  let subtotal;
  try {
    ({ productById, subtotal } = await assertItemsAvailable(items));
  } catch (err) {
    // The payment already succeeded on Razorpay's side but we can no longer fulfill the
    // cart (e.g. stock ran out while the customer was paying) — this needs a manual refund,
    // so log the payment id clearly rather than silently losing track of it.
    console.error(
      `Razorpay payment ${razorpay_payment_id} (order ${razorpay_order_id}) succeeded but the order could not be created: ${err.message}. This needs a manual refund from the Razorpay dashboard.`,
    );
    return res.status(err.status ?? 500).json({
      error: `${err.message} Your payment was received — contact support with payment ID ${razorpay_payment_id} for a refund.`,
    });
  }

  const shippingFee = 0;

  const order = await prisma.$transaction(async (tx) => {
    let discountAmount = 0;
    let appliedCoupon = null;
    if (couponCode) {
      const result = await resolveCoupon(tx, { code: couponCode, userId: req.user.sub, subtotal });
      if (!result.ok) {
        throw Object.assign(new Error(result.error), { status: 400 });
      }
      discountAmount = result.discountAmount;
      appliedCoupon = result.coupon;
    }
    const total = Math.round((subtotal - discountAmount + shippingFee) * 100) / 100;

    const created = await tx.order.create({
      data: {
        userId: req.user.sub,
        deliveryMethod,
        addressId: deliveryMethod === "HOME_DELIVERY" ? addressId : null,
        contactPhone: deliveryMethod === "PICKUP" ? contactPhone : null,
        paymentMethod: "ONLINE",
        isPaid: true,
        status: "CONFIRMED",
        razorpayOrderId: razorpay_order_id,
        razorpayPaymentId: razorpay_payment_id,
        razorpaySignature: razorpay_signature,
        subtotal,
        discountType: appliedCoupon?.discountType ?? null,
        discountValue: appliedCoupon?.discountValue ?? null,
        discountAmount,
        shippingFee,
        total,
        items: {
          create: items.map((item) => {
            const product = productById.get(item.productId);
            return {
              productId: product.id,
              name: product.name,
              price: product.price,
              quantity: item.quantity,
              gstRate: product.gstRate,
              gstInclusive: product.gstInclusive,
            };
          }),
        },
        ...(appliedCoupon
          ? {
              couponRedemption: {
                create: { couponId: appliedCoupon.id, userId: req.user.sub, discountAmount },
              },
            }
          : {}),
      },
      omit: RAZORPAY_FIELDS_OMIT,
      include: ORDER_INCLUDE,
    });

    for (const item of items) {
      await tx.product.update({
        where: { id: item.productId },
        data: { stock: { decrement: item.quantity } },
      });
    }

    return created;
  });

  res.status(201).json({ order });
}

const posSaleSchema = z
  .object({
    items: z
      .array(
        z.object({
          productId: z.string().uuid(),
          quantity: z.coerce.number().int().min(1),
        }),
      )
      .min(1),
    charges: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(100),
          amount: z.coerce.number().min(0),
          gstRate: z.coerce.number().min(0).max(100).default(0),
        }),
      )
      .optional(),
    paymentMethod: z.enum(["CASH", "UPI", "UPI_PERSONAL", "CARD", "SPLIT"]),
    splitPayments: z
      .array(
        z.object({
          method: z.enum(["CASH", "UPI", "UPI_PERSONAL", "CARD"]),
          amount: z.coerce.number().positive(),
        }),
      )
      .min(2)
      .max(4)
      .optional(),
    customerId: z.string().uuid().optional(),
    guestName: z.string().trim().max(100).optional(),
    guestPhone: z.string().regex(/^\d{10}$/, "Enter a 10-digit phone number").optional().or(z.literal("")),
    discountType: z.enum(["FIXED", "PERCENTAGE"]).optional(),
    discountValue: z.coerce.number().min(0).optional(),
    roundOffAmount: z.coerce.number().optional(),
  })
  .refine((data) => !data.discountType || data.discountType !== "PERCENTAGE" || (data.discountValue ?? 0) <= 100, {
    message: "Percentage discount can't exceed 100%",
    path: ["discountValue"],
  })
  .refine((data) => data.paymentMethod !== "SPLIT" || (data.splitPayments?.length ?? 0) >= 2, {
    message: "Add at least two payment methods to split the payment",
    path: ["splitPayments"],
  })
  .refine(
    (data) =>
      data.paymentMethod !== "SPLIT" ||
      new Set(data.splitPayments?.map((s) => s.method)).size === data.splitPayments?.length,
    { message: "Each split payment must use a different method", path: ["splitPayments"] },
  );

export async function createPosSale(req, res) {
  const data = posSaleSchema.parse(req.body);

  if (data.customerId) {
    const customer = await prisma.user.findUnique({ where: { id: data.customerId } });
    if (!customer) {
      return res.status(404).json({ error: "Customer not found" });
    }
  }

  const products = await prisma.product.findMany({
    where: { id: { in: data.items.map((item) => item.productId) }, isDeleted: false },
  });
  const productById = new Map(products.map((p) => [p.id, p]));

  for (const item of data.items) {
    const product = productById.get(item.productId);
    if (!product) {
      return res.status(400).json({ error: "One of the selected products no longer exists." });
    }
    if (product.stock < item.quantity) {
      return res.status(409).json({ error: `${product.name} only has ${product.stock} left in stock.` });
    }
  }

  const productsSubtotal = data.items.reduce(
    (sum, item) => sum + Number(productById.get(item.productId).price) * item.quantity,
    0,
  );
  const charges = data.charges ?? [];
  const chargesSubtotal = charges.reduce((sum, charge) => sum + charge.amount, 0);
  const subtotal = productsSubtotal + chargesSubtotal;

  let discountAmount = 0;
  if (data.discountType && data.discountValue) {
    discountAmount =
      data.discountType === "PERCENTAGE" ? (subtotal * data.discountValue) / 100 : data.discountValue;
    discountAmount = Math.round(Math.min(discountAmount, subtotal) * 100) / 100;
  }
  const roundOffAmount = Math.round((data.roundOffAmount ?? 0) * 100) / 100;
  const total = Math.round((subtotal - discountAmount + roundOffAmount) * 100) / 100;

  if (data.paymentMethod === "SPLIT") {
    const splitTotal = Math.round(data.splitPayments.reduce((sum, s) => sum + s.amount, 0) * 100) / 100;
    if (Math.abs(splitTotal - total) > 0.01) {
      return res.status(400).json({ error: "Split payment amounts must add up to the order total." });
    }
  }

  const order = await prisma.$transaction(async (tx) => {
    const created = await tx.order.create({
      data: {
        userId: data.customerId ?? null,
        channel: "POS",
        guestName: data.customerId ? null : data.guestName || null,
        guestPhone: data.customerId ? null : data.guestPhone || null,
        paymentMethod: data.paymentMethod,
        splitPayments: data.paymentMethod === "SPLIT" ? data.splitPayments : undefined,
        isPaid: true,
        status: "DELIVERED",
        subtotal,
        discountType: discountAmount > 0 ? data.discountType : null,
        discountValue: discountAmount > 0 ? data.discountValue : null,
        discountAmount,
        roundOffAmount,
        shippingFee: 0,
        total,
        items: {
          create: [
            ...data.items.map((item) => {
              const product = productById.get(item.productId);
              return {
                productId: product.id,
                name: product.name,
                price: product.price,
                quantity: item.quantity,
                gstRate: product.gstRate,
                gstInclusive: product.gstInclusive,
              };
            }),
            ...charges.map((charge) => ({
              productId: null,
              name: charge.name,
              price: charge.amount,
              quantity: 1,
              gstRate: charge.gstRate,
              gstInclusive: true,
            })),
          ],
        },
      },
      include: { user: { select: USER_SELECT }, address: true, items: true },
    });

    for (const item of data.items) {
      await tx.product.update({
        where: { id: item.productId },
        data: { stock: { decrement: item.quantity } },
      });
    }

    return created;
  });

  res.status(201).json({ order });
}

export async function listMyOrders(req, res) {
  const orders = await prisma.order.findMany({
    where: { userId: req.user.sub },
    omit: RAZORPAY_FIELDS_OMIT,
    include: { address: true, items: true },
    orderBy: { createdAt: "desc" },
  });

  res.json({ orders });
}

export async function getMyOrder(req, res) {
  const order = await prisma.order.findUnique({
    where: { id: req.params.id },
    omit: RAZORPAY_FIELDS_OMIT,
    include: {
      address: true,
      items: { include: { product: { select: { images: true } } } },
      couponRedemption: { include: { coupon: { select: { code: true } } } },
    },
  });

  if (!order || order.userId !== req.user.sub) {
    return res.status(404).json({ error: "Order not found" });
  }

  res.json({ order });
}

export async function adminGetOrder(req, res) {
  const order = await prisma.order.findUnique({
    where: { id: req.params.id },
    include: {
      user: { select: USER_SELECT },
      address: true,
      items: { include: { product: { select: { images: true } } } },
      couponRedemption: { include: { coupon: { select: { code: true } } } },
    },
  });

  if (!order) {
    return res.status(404).json({ error: "Order not found" });
  }

  res.json({ order });
}

const ORDER_STATUSES = ["PENDING", "CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"];
const updateOrderStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES),
});

const updatePaymentStatusSchema = z.object({
  isPaid: z.boolean(),
});

export async function adminUpdateOrderPaymentStatus(req, res) {
  const { isPaid } = updatePaymentStatusSchema.parse(req.body);

  const existing = await prisma.order.findUnique({ where: { id: req.params.id } });
  if (!existing) {
    return res.status(404).json({ error: "Order not found" });
  }

  const order = await prisma.order.update({
    where: { id: req.params.id },
    data: { isPaid },
    include: { user: { select: USER_SELECT }, address: true, items: true },
  });

  res.json({ order });
}

const updateTrackingSchema = z.object({
  trackingCompany: z.string().trim().max(100).optional().or(z.literal("")),
  trackingId: z.string().trim().max(100).optional().or(z.literal("")),
});

export async function adminUpdateOrderTracking(req, res) {
  const data = updateTrackingSchema.parse(req.body);

  const existing = await prisma.order.findUnique({ where: { id: req.params.id } });
  if (!existing) {
    return res.status(404).json({ error: "Order not found" });
  }

  const order = await prisma.order.update({
    where: { id: req.params.id },
    data: {
      trackingCompany: data.trackingCompany ? data.trackingCompany : null,
      trackingId: data.trackingId ? data.trackingId : null,
    },
    include: { user: { select: USER_SELECT }, address: true, items: true },
  });

  res.json({ order });
}

export async function adminUpdateOrderStatus(req, res) {
  const { status } = updateOrderStatusSchema.parse(req.body);

  const current = await prisma.order.findUnique({
    where: { id: req.params.id },
    include: { items: true },
  });
  if (!current) {
    return res.status(404).json({ error: "Order not found" });
  }

  const wasCancelled = current.status === "CANCELLED";
  const willBeCancelled = status === "CANCELLED";

  if (wasCancelled && !willBeCancelled) {
    // Re-activating a cancelled order: the stock was returned when it was cancelled,
    // so it needs to be taken back out — but only if there's enough left.
    const products = await prisma.product.findMany({
      where: { id: { in: current.items.map((item) => item.productId) } },
    });
    const productById = new Map(products.map((p) => [p.id, p]));

    for (const item of current.items) {
      const product = productById.get(item.productId);
      if (!product || product.stock < item.quantity) {
        return res.status(409).json({
          error: `Can't restore this order — ${product?.name ?? "a product"} no longer has enough stock.`,
        });
      }
    }
  }

  const order = await prisma.$transaction(async (tx) => {
    if (willBeCancelled && !wasCancelled) {
      for (const item of current.items) {
        await tx.product.update({ where: { id: item.productId }, data: { stock: { increment: item.quantity } } });
      }
    } else if (wasCancelled && !willBeCancelled) {
      for (const item of current.items) {
        await tx.product.update({ where: { id: item.productId }, data: { stock: { decrement: item.quantity } } });
      }
    }

    return tx.order.update({
      where: { id: req.params.id },
      data: { status },
      include: { user: { select: USER_SELECT }, address: true, items: true },
    });
  });

  res.json({ order });
}

// These derive calendar-day/month boundaries from the server process's local timezone
// (getFullYear/getMonth/getDate), which is why the TZ env var must be set to Asia/Kolkata
// in production — the business only operates in India, and without it a container
// defaulting to UTC would bucket "today"/"this month" 5:30 hours off from IST.
function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function startOfWeek(date) {
  const d = startOfDay(date);
  const day = d.getDay(); // 0 = Sunday
  const diff = (day === 0 ? -6 : 1) - day; // shift back to Monday
  return addDays(d, diff);
}

function startOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addMonths(date, months) {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

function daysInMonth(date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
}

function toDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const dashboardStatsQuerySchema = z.object({
  monthOffset: z.coerce.number().int().min(-120).max(0).default(0),
});

export async function adminDashboardStats(req, res) {
  const { monthOffset } = dashboardStatsQuerySchema.parse(req.query);

  const now = new Date();
  const todayStart = startOfDay(now);
  const todayEnd = addDays(todayStart, 1);
  const currentWeekStart = startOfWeek(now);
  const currentWeekEnd = addDays(currentWeekStart, 7);
  const chartMonthStart = addMonths(startOfMonth(now), monthOffset);
  const chartMonthEnd = addMonths(chartMonthStart, 1);
  const totalDaysInMonth = daysInMonth(chartMonthStart);

  const [todayAgg, weekAgg, chartOrders, products] = await Promise.all([
    prisma.order.aggregate({
      where: { createdAt: { gte: todayStart, lt: todayEnd } },
      _sum: { total: true },
    }),
    prisma.order.aggregate({
      where: { createdAt: { gte: currentWeekStart, lt: currentWeekEnd } },
      _sum: { total: true },
    }),
    prisma.order.findMany({
      where: { createdAt: { gte: chartMonthStart, lt: chartMonthEnd } },
      select: { total: true, createdAt: true },
    }),
    prisma.product.findMany({
      where: { isDeleted: false },
      select: { stock: true, price: true, purchasePrice: true },
    }),
  ]);

  const totalStockValue = products.reduce((sum, product) => sum + product.stock * Number(product.price), 0);
  // Products without a purchase price on file contribute 0 here rather than falling
  // back to sale price — an unknown cost shouldn't be invented as if it were known.
  const totalStockPurchaseValue = products.reduce(
    (sum, product) => sum + (product.purchasePrice !== null ? product.stock * Number(product.purchasePrice) : 0),
    0,
  );

  const dailyTotals = new Map();
  for (let i = 0; i < totalDaysInMonth; i += 1) {
    dailyTotals.set(toDateString(addDays(chartMonthStart, i)), 0);
  }
  for (const order of chartOrders) {
    const key = toDateString(order.createdAt);
    if (dailyTotals.has(key)) {
      dailyTotals.set(key, dailyTotals.get(key) + Number(order.total));
    }
  }

  res.json({
    todayTotal: todayAgg._sum.total ?? 0,
    weekTotal: weekAgg._sum.total ?? 0,
    totalStockValue,
    totalStockPurchaseValue,
    chart: {
      monthOffset,
      startDate: toDateString(chartMonthStart),
      endDate: toDateString(addDays(chartMonthStart, totalDaysInMonth - 1)),
      isCurrentMonth: monthOffset === 0,
      days: Array.from(dailyTotals.entries()).map(([date, total]) => ({ date, total })),
    },
  });
}

const adminListOrdersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.union([z.coerce.number().int().min(1).max(500), z.literal("all")]).default(20),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  channel: z.enum(["ONLINE", "POS"]).optional(),
  status: z.enum(["PENDING", "CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"]).optional(),
});

export async function adminListOrders(req, res) {
  const { page, pageSize, startDate, endDate, channel, status } = adminListOrdersQuerySchema.parse(req.query);

  const where = {
    ...(channel ? { channel } : {}),
    ...(status ? { status } : {}),
    // startDate/endDate are IST calendar days (from the admin's browser) — anchor them with
    // the IST offset, not UTC, or the day boundary drifts by 5:30 and misfiles orders placed
    // near midnight IST into the adjacent day.
    ...(startDate || endDate
      ? {
          createdAt: {
            ...(startDate ? { gte: new Date(`${startDate}T00:00:00.000+05:30`) } : {}),
            ...(endDate ? { lte: new Date(`${endDate}T23:59:59.999+05:30`) } : {}),
          },
        }
      : {}),
  };

  const isAll = pageSize === "all";

  const [orders, total, amountAgg] = await Promise.all([
    prisma.order.findMany({
      where,
      include: { user: { select: USER_SELECT }, address: true, items: true },
      orderBy: { createdAt: "desc" },
      ...(isAll ? {} : { skip: (page - 1) * pageSize, take: pageSize }),
    }),
    prisma.order.count({ where }),
    prisma.order.aggregate({ where, _sum: { total: true } }),
  ]);

  res.json({
    orders,
    pagination: {
      page: isAll ? 1 : page,
      pageSize: isAll ? total : pageSize,
      total,
      totalPages: isAll ? 1 : Math.max(1, Math.ceil(total / pageSize)),
    },
    totalAmount: amountAgg._sum.total ?? 0,
  });
}
