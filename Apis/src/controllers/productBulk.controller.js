import ExcelJS from "exceljs";
import { prisma } from "../lib/prisma.js";

const EXPORT_HEADERS = [
  "Item Name*",
  "Description",
  "Category",
  "Item code",
  "HSN Code",
  "GST Tax Rate (%)",
  "Sales Price",
  "Sales Tax inclusive",
  "Purchase Price",
  "Purchase Tax inclusive",
  "MRP",
  "Current stock",
  "Low stock alert quantity",
  "Visible on Online Store?",
  "Discount",
];

// Header text in a real-world uploaded file may differ slightly from our own export
// (wrapping, punctuation, casing) — match by normalized keyword rather than exact text
// or column position, so the importer isn't brittle to those differences.
function normalizeHeader(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9%\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const HEADER_MATCHERS = [
  ["name", (h) => h.includes("item name")],
  ["barcode", (h) => h.includes("item code")],
  ["hsnCode", (h) => h.includes("hsn")],
  ["gstRate", (h) => h.includes("gst") && (h.includes("rate") || h.includes("%"))],
  ["gstInclusive", (h) => h.includes("sales tax")],
  ["price", (h) => h.includes("sales price")],
  ["purchaseGstInclusive", (h) => h.includes("purchase tax")],
  ["purchasePrice", (h) => h.includes("purchase price")],
  ["compareAtPrice", (h) => h.includes("mrp")],
  ["lowStockAlertQty", (h) => h.includes("low stock")],
  ["stock", (h) => h.includes("current stock") || h === "stock"],
  ["isActive", (h) => h.includes("visible")],
  ["discountPercent", (h) => h.includes("discount")],
  ["category", (h) => h.includes("category")],
  ["description", (h) => h.includes("description")],
];

function buildHeaderMap(headerRow) {
  const map = {};
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const normalized = normalizeHeader(cell.value);
    const match = HEADER_MATCHERS.find(([, test]) => test(normalized));
    if (match) map[colNumber] = match[0];
  });
  return map;
}

// exceljs returns rich objects for formulas/hyperlinks instead of plain values.
function cellToPrimitive(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "object" && !(value instanceof Date)) {
    if ("result" in value) return value.result ?? "";
    if ("text" in value) return value.text ?? "";
    return "";
  }
  return value;
}

function toNumberOrNull(value) {
  if (value === undefined || value === null || value === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).trim());
  return Number.isFinite(n) ? n : null;
}

function toNumberOrDefault(value, fallback) {
  const n = toNumberOrNull(value);
  return n === null ? fallback : n;
}

// A "0" or blank MRP/purchase price in the sheet means "not provided", not a real ₹0 value.
function toPositiveOrNull(value) {
  const n = toNumberOrNull(value);
  return n && n > 0 ? n : null;
}

function parseInclusive(value) {
  return String(value ?? "").trim().toLowerCase() !== "exclusive";
}

function parseYesNo(value) {
  return String(value ?? "").trim().toLowerCase() === "yes";
}

function slugify(text) {
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function uniqueSlug(model, text) {
  const base = slugify(text) || "item";
  let candidate = base;
  let suffix = 2;
  // eslint-disable-next-line no-await-in-loop
  while (await prisma[model].findUnique({ where: { slug: candidate } })) {
    candidate = `${base}-${suffix++}`;
  }
  return candidate;
}

const DEFAULT_CATEGORY_NAME = "Uncategorized";

// Cached per-import so the same category name typed on multiple rows only hits the DB once.
// Matches soft-deleted categories too (not just active ones) so a name that was deleted
// and later reappears in an uploaded sheet gets revived instead of creating a duplicate.
async function findOrCreateCategory(name, cache, { isActiveIfCreated = false } = {}) {
  const key = name.toLowerCase();
  if (cache.has(key)) return cache.get(key);

  let category = await prisma.category.findFirst({
    where: { name: { equals: name, mode: "insensitive" } },
  });

  if (!category) {
    const slug = await uniqueSlug("category", name);
    category = await prisma.category.create({ data: { name, slug, isActive: isActiveIfCreated } });
  } else if (category.isDeleted) {
    category = await prisma.category.update({ where: { id: category.id }, data: { isDeleted: false } });
  }

  cache.set(key, category);
  return category;
}

// Rows with no Category cell fall back here instead of being skipped, so nothing in the
// uploaded sheet is silently dropped for lack of a category. Unlike other auto-created
// categories (which start unpublished), this one starts visible so the fallback products
// are actually findable somewhere rather than stuck invisible under a hidden category.
function getDefaultCategory(cache) {
  return findOrCreateCategory(DEFAULT_CATEGORY_NAME, cache, { isActiveIfCreated: true });
}

async function findExistingProduct(barcode, name) {
  if (barcode) {
    const byBarcode = await prisma.product.findUnique({ where: { barcode } });
    if (byBarcode) return byBarcode;
  }
  return prisma.product.findFirst({ where: { name: { equals: name, mode: "insensitive" } } });
}

export async function exportProducts(req, res) {
  const products = await prisma.product.findMany({
    where: { isDeleted: false },
    include: { category: true },
    orderBy: { name: "asc" },
  });

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Products");
  sheet.addRow(EXPORT_HEADERS);
  sheet.getRow(1).font = { bold: true };
  sheet.columns.forEach((column) => {
    column.width = 20;
  });

  for (const p of products) {
    sheet.addRow([
      p.name,
      p.description ?? "",
      p.category?.name ?? "",
      p.barcode ?? "",
      p.hsnCode ?? "",
      Number(p.gstRate),
      Number(p.price),
      p.gstInclusive ? "Inclusive" : "Exclusive",
      p.purchasePrice !== null ? Number(p.purchasePrice) : "",
      p.purchaseGstInclusive ? "Inclusive" : "Exclusive",
      p.compareAtPrice !== null ? Number(p.compareAtPrice) : "",
      p.stock,
      p.lowStockAlertQty ?? "",
      p.isActive ? "Yes" : "No",
      p.discountPercent !== null ? Number(p.discountPercent) : 0,
    ]);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  res.setHeader("Content-Disposition", 'attachment; filename="products-export.xlsx"');
  res.send(Buffer.from(buffer));
}

async function importRow(rawRow, rowNumber, categoryCache, results) {
  const name = String(rawRow.name ?? "").trim();
  if (!name) {
    const hasAnyData = Object.values(rawRow).some((v) => String(v ?? "").trim() !== "");
    if (hasAnyData) {
      results.errors.push({ row: rowNumber, name: "", message: "Missing item name — row skipped" });
    }
    results.skippedCount++;
    return;
  }

  try {
    const price = toNumberOrNull(rawRow.price);
    if (price === null || price <= 0) {
      results.errors.push({ row: rowNumber, name, message: "Missing or invalid Sales Price — row skipped" });
      return;
    }

    const categoryName = String(rawRow.category ?? "").trim();
    const category = categoryName
      ? await findOrCreateCategory(categoryName, categoryCache)
      : await getDefaultCategory(categoryCache);

    if (!categoryName) {
      results.errors.push({
        row: rowNumber,
        name,
        message: `No category specified — assigned to "${DEFAULT_CATEGORY_NAME}"`,
      });
    }

    let stock = Math.trunc(toNumberOrDefault(rawRow.stock, 0));
    if (stock < 0) {
      results.errors.push({ row: rowNumber, name, message: `Negative stock (${stock}) was clamped to 0` });
      stock = 0;
    }

    const barcode = String(rawRow.barcode ?? "").trim() || null;
    const lowStockAlertQty = toNumberOrNull(rawRow.lowStockAlertQty);

    const data = {
      name,
      description: String(rawRow.description ?? "").trim(),
      categoryId: category.id,
      barcode,
      hsnCode: String(rawRow.hsnCode ?? "").trim() || null,
      gstRate: toNumberOrDefault(rawRow.gstRate, 0),
      gstInclusive: parseInclusive(rawRow.gstInclusive),
      price,
      purchasePrice: toPositiveOrNull(rawRow.purchasePrice),
      purchaseGstInclusive: parseInclusive(rawRow.purchaseGstInclusive),
      compareAtPrice: toPositiveOrNull(rawRow.compareAtPrice),
      stock,
      lowStockAlertQty: lowStockAlertQty !== null ? Math.trunc(lowStockAlertQty) : null,
      isActive: parseYesNo(rawRow.isActive),
      discountPercent: toNumberOrDefault(rawRow.discountPercent, 0),
      // Anything present in an uploaded sheet is, by definition, not deleted — this also
      // revives a product that was previously soft-deleted and has since reappeared.
      isDeleted: false,
    };

    // Matches soft-deleted products too, on purpose — see isDeleted note above.
    const existing = await findExistingProduct(barcode, name);

    if (existing) {
      await prisma.product.update({ where: { id: existing.id }, data });
      results.updatedCount++;
    } else {
      const slug = await uniqueSlug("product", name);
      await prisma.product.create({ data: { ...data, slug, images: [] } });
      results.createdCount++;
    }
  } catch (err) {
    results.errors.push({ row: rowNumber, name, message: err.message || "Failed to save this row" });
  }
}

export async function bulkImportProducts(req, res) {
  if (!req.file) {
    return res.status(400).json({ error: "No file uploaded" });
  }

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(req.file.buffer);
  } catch {
    return res.status(400).json({ error: "Could not read this file — make sure it's a valid .xlsx spreadsheet." });
  }

  const worksheet = workbook.worksheets[0];
  if (!worksheet) {
    return res.status(400).json({ error: "The uploaded file has no sheets." });
  }

  const headerMap = buildHeaderMap(worksheet.getRow(1));
  if (!Object.values(headerMap).includes("name")) {
    return res.status(400).json({ error: "Couldn't find an 'Item Name' column in the uploaded file." });
  }

  const results = { createdCount: 0, updatedCount: 0, skippedCount: 0, errors: [] };
  const categoryCache = new Map();

  // Sequential on purpose: rows may create a brand-new category, and running rows
  // concurrently risks two rows racing to create the same category. This also keeps
  // failures isolated per row instead of one giant all-or-nothing transaction.
  for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber++) {
    const row = worksheet.getRow(rowNumber);
    if (row.cellCount === 0) continue;

    const rawRow = {};
    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const key = headerMap[colNumber];
      if (key) rawRow[key] = cellToPrimitive(cell.value);
    });

    // eslint-disable-next-line no-await-in-loop
    await importRow(rawRow, rowNumber, categoryCache, results);
  }

  res.json(results);
}

// Used by the editable products grid's "Save changes" — bypasses the publish-gate that
// blocks single-product edits (product.controller.js updateProduct) since bulk-editing a
// catalog shouldn't require unpublishing every row first.
export async function bulkUpdateProducts(req, res) {
  const updates = Array.isArray(req.body.updates) ? req.body.updates : [];
  if (updates.length === 0) {
    return res.status(400).json({ error: "No updates provided" });
  }

  const results = { updatedCount: 0, errors: [] };
  const categoryCache = new Map();

  for (const update of updates) {
    const { id, ...fields } = update ?? {};
    if (!id) {
      results.errors.push({ id: null, message: "Missing product id" });
      continue;
    }

    try {
      const data = {};

      if ("name" in fields) data.name = String(fields.name ?? "").trim();
      if ("description" in fields) data.description = String(fields.description ?? "").trim();
      if ("barcode" in fields) data.barcode = String(fields.barcode ?? "").trim() || null;
      if ("hsnCode" in fields) data.hsnCode = String(fields.hsnCode ?? "").trim() || null;
      if ("gstRate" in fields) data.gstRate = toNumberOrDefault(fields.gstRate, 0);
      if ("gstInclusive" in fields) data.gstInclusive = Boolean(fields.gstInclusive);
      if ("purchaseGstInclusive" in fields) data.purchaseGstInclusive = Boolean(fields.purchaseGstInclusive);
      if ("isActive" in fields) data.isActive = Boolean(fields.isActive);
      if ("discountPercent" in fields) data.discountPercent = toNumberOrDefault(fields.discountPercent, 0);

      if ("price" in fields) {
        const n = toNumberOrNull(fields.price);
        if (n === null || n <= 0) throw new Error("Sales price must be a positive number");
        data.price = n;
      }
      if ("purchasePrice" in fields) data.purchasePrice = toPositiveOrNull(fields.purchasePrice);
      if ("compareAtPrice" in fields) data.compareAtPrice = toPositiveOrNull(fields.compareAtPrice);

      if ("stock" in fields) {
        const stock = Math.trunc(toNumberOrDefault(fields.stock, 0));
        data.stock = Math.max(stock, 0);
      }
      if ("lowStockAlertQty" in fields) {
        const n = toNumberOrNull(fields.lowStockAlertQty);
        data.lowStockAlertQty = n !== null ? Math.trunc(n) : null;
      }
      if ("category" in fields) {
        const categoryName = String(fields.category ?? "").trim();
        if (!categoryName) throw new Error("Category cannot be empty");
        const category = await findOrCreateCategory(categoryName, categoryCache);
        data.categoryId = category.id;
      }

      if (Object.keys(data).length === 0) continue;

      await prisma.product.update({ where: { id }, data });
      results.updatedCount++;
    } catch (err) {
      results.errors.push({ id, message: err.message || "Failed to update this product" });
    }
  }

  res.json(results);
}
