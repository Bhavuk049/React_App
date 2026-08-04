import { z } from "zod";
import { prisma } from "../lib/prisma.js";

const phoneField = z.string().regex(/^\d{10}$/, "Enter a 10-digit phone number");

const profileSchema = z.object({
  firstName: z.string().min(1, "First name is required"),
  lastName: z.string().optional(),
  phone: phoneField.optional(),
});

const addressSchema = z.object({
  label: z.string().optional(),
  line1: z.string().min(1, "Address line 1 is required"),
  line2: z.string().optional(),
  city: z.string().min(1, "City is required"),
  state: z.string().min(1, "State is required"),
  postalCode: z.string().regex(/^\d{6}$/, "PIN code must be 6 digits"),
  phone: phoneField,
  isDefault: z.boolean().optional(),
});

function toPublicUser(user) {
  const { passwordHash, ...publicUser } = user;
  return publicUser;
}

export async function updateProfile(req, res) {
  const data = profileSchema.partial().parse(req.body);

  const user = await prisma.user.update({
    where: { id: req.user.sub },
    data,
    include: { addresses: { where: { isDeleted: false } } },
  });

  res.json({ user: toPublicUser(user) });
}

export async function listAddresses(req, res) {
  const addresses = await prisma.address.findMany({
    where: { userId: req.user.sub, isDeleted: false },
    orderBy: { createdAt: "desc" },
  });
  res.json({ addresses });
}

export async function createAddress(req, res) {
  const data = addressSchema.parse(req.body);

  if (data.isDefault) {
    await prisma.address.updateMany({ where: { userId: req.user.sub }, data: { isDefault: false } });
  }

  const address = await prisma.address.create({
    data: { ...data, country: "India", userId: req.user.sub },
  });

  res.status(201).json({ address });
}

export async function updateAddress(req, res) {
  const existing = await prisma.address.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.userId !== req.user.sub || existing.isDeleted) {
    return res.status(404).json({ error: "Address not found" });
  }

  const data = addressSchema.partial().parse(req.body);

  if (data.isDefault) {
    await prisma.address.updateMany({ where: { userId: req.user.sub }, data: { isDefault: false } });
  }

  const address = await prisma.address.update({
    where: { id: req.params.id },
    data: { ...data, country: "India" },
  });

  res.json({ address });
}

export async function deleteAddress(req, res) {
  const existing = await prisma.address.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.userId !== req.user.sub || existing.isDeleted) {
    return res.status(404).json({ error: "Address not found" });
  }

  // Soft delete only — the row stays in place (past orders keep a valid addressId).
  await prisma.address.update({ where: { id: req.params.id }, data: { isDeleted: true } });
  res.status(204).send();
}

const adminListUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.union([z.coerce.number().int().min(1).max(500), z.literal("all")]).default(10),
  sortKey: z.enum(["name", "email", "phone", "role", "verified", "joined"]).default("name"),
  sortDirection: z.enum(["asc", "desc"]).default("asc"),
});

// "Addresses" isn't sortable for the same reason as Category's product count — the
// displayed number filters out soft-deleted rows, but Prisma's relation-count ordering
// can't apply that same filter, so sort order and the displayed count would disagree.
const USER_SORT_ORDER_BY = {
  name: (dir) => [{ firstName: dir }, { lastName: dir }],
  email: (dir) => ({ email: dir }),
  phone: (dir) => ({ phone: dir }),
  role: (dir) => ({ role: dir }),
  verified: (dir) => ({ emailVerifiedAt: dir }),
  joined: (dir) => ({ createdAt: dir }),
};

export async function adminListUsers(req, res) {
  const { page, pageSize, sortKey, sortDirection } = adminListUsersQuerySchema.parse(req.query);
  const isAll = pageSize === "all";
  const orderBy = USER_SORT_ORDER_BY[sortKey](sortDirection);

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      orderBy,
      include: { _count: { select: { orders: true, addresses: { where: { isDeleted: false } } } } },
      ...(isAll ? {} : { skip: (page - 1) * pageSize, take: pageSize }),
    }),
    prisma.user.count(),
  ]);

  res.json({
    users: users.map(toPublicUser),
    pagination: {
      page: isAll ? 1 : page,
      pageSize: isAll ? total : pageSize,
      total,
      totalPages: isAll ? 1 : Math.max(1, Math.ceil(total / pageSize)),
    },
  });
}

export async function adminGetUser(req, res) {
  const user = await prisma.user.findUnique({
    where: { id: req.params.id },
    include: { addresses: { where: { isDeleted: false } } },
  });
  if (!user) {
    return res.status(404).json({ error: "User not found" });
  }

  const orders = await prisma.order.findMany({
    where: { userId: req.params.id },
    include: { address: true, items: true },
    orderBy: { createdAt: "desc" },
  });

  res.json({ user: toPublicUser(user), orders });
}
