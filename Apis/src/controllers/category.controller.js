import { z } from "zod";
import { prisma } from "../lib/prisma.js";

const categorySchema = z.object({
  name: z.string().min(2),
  slug: z.string().min(2).regex(/^[a-z0-9-]+$/, "slug must be lowercase kebab-case"),
  description: z.string().optional(),
  imageUrl: z.string().url().optional(),
  isActive: z.boolean().optional(),
});

const adminListCategoriesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.union([z.coerce.number().int().min(1).max(500), z.literal("all")]).default(10),
  sortKey: z.enum(["name", "status"]).default("name"),
  sortDirection: z.enum(["asc", "desc"]).default("asc"),
});

// "Products" isn't sortable: the displayed count filters out soft-deleted products
// (see the _count.select below), but Prisma can only order by a relation's *unfiltered*
// count, so the sort order would silently disagree with what's shown in the column.
const CATEGORY_SORT_ORDER_BY = {
  name: (dir) => ({ name: dir }),
  status: (dir) => ({ isActive: dir }),
};

export async function listCategories(req, res) {
  const categories = await prisma.category.findMany({
    where: { isActive: true, isDeleted: false },
    orderBy: { name: "asc" },
  });
  res.json({ categories });
}

export async function adminListCategories(req, res) {
  const { page, pageSize, sortKey, sortDirection } = adminListCategoriesQuerySchema.parse(req.query);
  const isAll = pageSize === "all";
  const where = { isDeleted: false };
  const orderBy = CATEGORY_SORT_ORDER_BY[sortKey](sortDirection);

  const [categories, total] = await Promise.all([
    prisma.category.findMany({
      where,
      orderBy,
      include: { _count: { select: { products: { where: { isDeleted: false } } } } },
      ...(isAll ? {} : { skip: (page - 1) * pageSize, take: pageSize }),
    }),
    prisma.category.count({ where }),
  ]);

  res.json({
    categories,
    pagination: {
      page: isAll ? 1 : page,
      pageSize: isAll ? total : pageSize,
      total,
      totalPages: isAll ? 1 : Math.max(1, Math.ceil(total / pageSize)),
    },
  });
}

export async function getCategory(req, res) {
  const category = await prisma.category.findUnique({ where: { slug: req.params.slug } });
  if (!category || category.isDeleted) {
    return res.status(404).json({ error: "Category not found" });
  }
  res.json({ category });
}

export async function createCategory(req, res) {
  const data = categorySchema.parse(req.body);
  const category = await prisma.category.create({ data });
  res.status(201).json({ category });
}

export async function updateCategory(req, res) {
  const data = categorySchema.partial().parse(req.body);
  const category = await prisma.category.update({
    where: { id: req.params.id },
    data,
  });
  res.json({ category });
}

export async function deleteCategory(req, res) {
  const productCount = await prisma.product.count({
    where: { categoryId: req.params.id, isDeleted: false },
  });

  if (productCount > 0) {
    return res.status(409).json({
      error: `This category has ${productCount} product${productCount === 1 ? "" : "s"}. Move or delete ${
        productCount === 1 ? "it" : "them"
      } before deleting the category.`,
    });
  }

  // Soft delete only — the row stays in place so a bulk-import re-upload of the same
  // category name can revive it (see findOrCreateCategory in productBulk.controller.js).
  await prisma.category.update({ where: { id: req.params.id }, data: { isDeleted: true } });
  res.status(204).send();
}
