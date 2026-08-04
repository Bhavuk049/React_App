import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { DataGrid } from "react-data-grid";
import "react-data-grid/lib/styles.css";
import { api } from "../../api/client.js";
import {
  useAdminListProductsQuery,
  useBulkImportProductsMutation,
  useBulkUpdateProductsMutation,
} from "../../store/api/productsApi.js";
import { Icon } from "../../components/Icon.jsx";
import { ICON_PATHS } from "../../utils/iconPaths.js";

// Row/column keys mirror the bulk-upload spreadsheet's 15 columns 1:1, so the grid,
// the .xlsx import, and the .xlsx export all describe a product the same way.
const FIELD_CONVERTERS = {
  name: (v) => v.trim(),
  description: (v) => v.trim(),
  category: (v) => v.trim(),
  barcode: (v) => v.trim(),
  hsnCode: (v) => v.trim(),
  gstRate: (v) => Number(v) || 0,
  price: (v) => Number(v),
  gstInclusive: (v) => v === "Inclusive",
  purchasePrice: (v) => (v.trim() === "" ? "" : Number(v)),
  purchaseGstInclusive: (v) => v === "Inclusive",
  compareAtPrice: (v) => (v.trim() === "" ? "" : Number(v)),
  stock: (v) => Number(v) || 0,
  lowStockAlertQty: (v) => (v.trim() === "" ? "" : Number(v)),
  isActive: (v) => v === "Yes",
  discountPercent: (v) => Number(v) || 0,
};

function decimalToString(value) {
  return value === null || value === undefined || value === "" ? "" : String(value);
}

function productToRow(p) {
  return {
    id: p.id,
    name: p.name,
    description: p.description ?? "",
    category: p.category?.name ?? "",
    barcode: p.barcode ?? "",
    hsnCode: p.hsnCode ?? "",
    gstRate: decimalToString(p.gstRate) || "0",
    price: decimalToString(p.price),
    gstInclusive: p.gstInclusive ? "Inclusive" : "Exclusive",
    purchasePrice: decimalToString(p.purchasePrice),
    purchaseGstInclusive: p.purchaseGstInclusive ? "Inclusive" : "Exclusive",
    compareAtPrice: decimalToString(p.compareAtPrice),
    stock: decimalToString(p.stock) || "0",
    lowStockAlertQty: decimalToString(p.lowStockAlertQty),
    isActive: p.isActive ? "Yes" : "No",
    discountPercent: decimalToString(p.discountPercent) || "0",
  };
}

function buildUpdatePayload(row, originalRow) {
  const fields = {};
  for (const key of Object.keys(FIELD_CONVERTERS)) {
    if (row[key] !== originalRow[key]) {
      fields[key] = FIELD_CONVERTERS[key](row[key] ?? "");
    }
  }
  return fields;
}

function TextEditor({ row, column, onRowChange, onClose }) {
  return (
    <input
      autoFocus
      className="w-full h-full border-0 px-2 text-sm focus:outline-none"
      value={row[column.key] ?? ""}
      onChange={(e) => onRowChange({ ...row, [column.key]: e.target.value })}
      onBlur={() => onClose(true)}
    />
  );
}

function NumberEditor({ row, column, onRowChange, onClose }) {
  return (
    <input
      autoFocus
      type="number"
      className="w-full h-full border-0 px-2 text-sm focus:outline-none"
      value={row[column.key] ?? ""}
      onChange={(e) => onRowChange({ ...row, [column.key]: e.target.value })}
      onBlur={() => onClose(true)}
    />
  );
}

function makeSelectEditor(options) {
  return function SelectEditor({ row, column, onRowChange, onClose }) {
    return (
      <select
        autoFocus
        className="w-full h-full border-0 px-2 text-sm focus:outline-none"
        value={row[column.key]}
        onChange={(e) => {
          onRowChange({ ...row, [column.key]: e.target.value }, true);
          onClose(true);
        }}
        onBlur={() => onClose(true)}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  };
}

const InclusiveEditor = makeSelectEditor(["Inclusive", "Exclusive"]);
const YesNoEditor = makeSelectEditor(["Yes", "No"]);

const COLUMNS = [
  { key: "name", name: "Item Name*", width: 220, renderEditCell: TextEditor },
  { key: "category", name: "Category", width: 150, renderEditCell: TextEditor },
  { key: "barcode", name: "Item code", width: 130, renderEditCell: TextEditor },
  { key: "hsnCode", name: "HSN Code", width: 100, renderEditCell: TextEditor },
  { key: "gstRate", name: "GST Tax Rate (%)", width: 110, renderEditCell: NumberEditor },
  { key: "price", name: "Sales Price", width: 100, renderEditCell: NumberEditor },
  { key: "gstInclusive", name: "Sales Tax", width: 110, renderEditCell: InclusiveEditor },
  { key: "purchasePrice", name: "Purchase Price", width: 120, renderEditCell: NumberEditor },
  { key: "purchaseGstInclusive", name: "Purchase Tax", width: 120, renderEditCell: InclusiveEditor },
  { key: "compareAtPrice", name: "MRP", width: 100, renderEditCell: NumberEditor },
  { key: "stock", name: "Current stock", width: 110, renderEditCell: NumberEditor },
  { key: "lowStockAlertQty", name: "Low stock alert qty", width: 140, renderEditCell: NumberEditor },
  { key: "isActive", name: "Visible on Store?", width: 130, renderEditCell: YesNoEditor },
  { key: "discountPercent", name: "Discount", width: 100, renderEditCell: NumberEditor },
  { key: "description", name: "Description", width: 220, renderEditCell: TextEditor },
].map((column) => ({ ...column, editable: true, resizable: true }));

function rowKeyGetter(row) {
  return row.id;
}

export function AdminProductBulkPage() {
  const { data: productsData, isFetching } = useAdminListProductsQuery({ pageSize: "all" });
  const [bulkImportProducts, { isLoading: isImporting }] = useBulkImportProductsMutation();
  const [bulkUpdateProducts, { isLoading: isSaving }] = useBulkUpdateProductsMutation();

  const fileInputRef = useRef(null);
  const [rows, setRows] = useState([]);
  const [originalRowsById, setOriginalRowsById] = useState(new Map());
  const [importResult, setImportResult] = useState(null);
  const [saveErrors, setSaveErrors] = useState([]);

  useEffect(() => {
    if (!productsData) return;
    const nextRows = productsData.products.map(productToRow);
    setRows(nextRows);
    setOriginalRowsById(new Map(nextRows.map((row) => [row.id, row])));
    setSaveErrors([]);
  }, [productsData]);

  const dirtyRowIds = useMemo(() => {
    const ids = new Set();
    for (const row of rows) {
      const original = originalRowsById.get(row.id);
      if (original && Object.keys(buildUpdatePayload(row, original)).length > 0) {
        ids.add(row.id);
      }
    }
    return ids;
  }, [rows, originalRowsById]);

  function handleDiscard() {
    setRows(Array.from(originalRowsById.values()));
    setSaveErrors([]);
  }

  async function handleSave() {
    const updates = [];
    for (const row of rows) {
      const original = originalRowsById.get(row.id);
      if (!original) continue;
      const fields = buildUpdatePayload(row, original);
      if (Object.keys(fields).length > 0) {
        updates.push({ id: row.id, ...fields });
      }
    }
    if (updates.length === 0) return;

    try {
      const result = await bulkUpdateProducts(updates).unwrap();
      setSaveErrors(result.errors ?? []);
      if (result.updatedCount > 0) {
        toast.success(`Updated ${result.updatedCount} product${result.updatedCount === 1 ? "" : "s"}.`);
      }
      if (result.errors?.length) {
        toast.error(`${result.errors.length} row${result.errors.length === 1 ? "" : "s"} failed to save.`);
      }
    } catch (err) {
      toast.error(err.data?.error ?? "Failed to save changes.");
    }
  }

  async function handleDownload() {
    try {
      const response = await api.get("/products/export", { responseType: "blob" });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = "products-export.xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Failed to download products.");
    }
  }

  function triggerFilePicker() {
    fileInputRef.current?.click();
  }

  async function handleFileSelected(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);
    setImportResult(null);

    try {
      const result = await bulkImportProducts(formData).unwrap();
      setImportResult(result);
      toast.success(`Created ${result.createdCount}, updated ${result.updatedCount} product(s).`);
    } catch (err) {
      toast.error(err.data?.error ?? "Failed to import file.");
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Icon path={ICON_PATHS.products} className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-semibold text-neutral-900">Bulk product tools</h1>
            <Link to="/admin/products" className="text-sm text-indigo-600 hover:underline">
              &larr; Back to products
            </Link>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleDownload}
            className="flex items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
          >
            <Icon path={ICON_PATHS.download} className="h-4 w-4" />
            Download all products (.xlsx)
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx"
            onChange={handleFileSelected}
            className="hidden"
          />
          <button
            onClick={triggerFilePicker}
            disabled={isImporting}
            className="flex items-center gap-1.5 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Icon path={ICON_PATHS.upload} className="h-4 w-4" />
            {isImporting ? "Uploading..." : "Upload .xlsx file"}
          </button>
        </div>
      </div>

      {importResult && (
        <div className="mt-4 rounded-lg border border-neutral-200 bg-white p-4 text-sm">
          <p className="font-medium text-neutral-900">
            Import finished — {importResult.createdCount} created, {importResult.updatedCount} updated,{" "}
            {importResult.skippedCount} skipped.
          </p>
          {importResult.errors?.length > 0 && (
            <div className="mt-2 max-h-40 overflow-y-auto rounded border border-amber-200 bg-amber-50 p-2">
              {importResult.errors.map((e, i) => (
                <p key={i} className="text-amber-800">
                  Row {e.row}
                  {e.name ? ` (${e.name})` : ""}: {e.message}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="mt-6 flex items-center justify-between">
        <p className="text-sm text-neutral-500">
          {isFetching ? "Loading products..." : `${rows.length} products`}
          {dirtyRowIds.size > 0 && ` — ${dirtyRowIds.size} unsaved`}
        </p>
        <div className="flex gap-2">
          <button
            onClick={handleDiscard}
            disabled={dirtyRowIds.size === 0}
            className="rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-600 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Discard changes
          </button>
          <button
            onClick={handleSave}
            disabled={dirtyRowIds.size === 0 || isSaving}
            className="flex items-center gap-1.5 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Icon path={ICON_PATHS.check} className="h-4 w-4" />
            {isSaving ? "Saving..." : "Save changes"}
          </button>
        </div>
      </div>

      {saveErrors.length > 0 && (
        <div className="mt-3 max-h-40 overflow-y-auto rounded border border-red-200 bg-red-50 p-2 text-sm">
          {saveErrors.map((e, i) => (
            <p key={i} className="text-red-700">
              Product {e.id}: {e.message}
            </p>
          ))}
        </div>
      )}

      <div className="mt-3 overflow-hidden rounded-lg border border-neutral-200">
        <DataGrid
          columns={COLUMNS}
          rows={rows}
          onRowsChange={setRows}
          rowKeyGetter={rowKeyGetter}
          rowClass={(row) => (dirtyRowIds.has(row.id) ? "bg-amber-50" : undefined)}
          className="rdg-light"
          style={{ height: "70vh" }}
        />
      </div>
    </div>
  );
}
