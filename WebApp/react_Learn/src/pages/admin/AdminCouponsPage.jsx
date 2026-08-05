import { useState } from "react";
import { Link } from "react-router-dom";
import {
  useAdminListCouponsQuery,
  useAdminGetCouponQuery,
  useCreateCouponMutation,
  useUpdateCouponMutation,
  useDeleteCouponMutation,
} from "../../store/api/couponsApi.js";
import { ConfirmModal } from "../../components/ConfirmModal.jsx";
import { PaginationControls } from "../../components/PaginationControls.jsx";
import { SortableHeader } from "../../components/SortableHeader.jsx";
import { Icon, SectionHeading } from "../../components/Icon.jsx";
import { ICON_PATHS } from "../../utils/iconPaths.js";

const EMPTY_COUPONS = [];
const DEFAULT_PAGINATION = { page: 1, pageSize: 10, total: 0, totalPages: 1 };

const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const dateFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

const emptyForm = {
  code: "",
  description: "",
  discountType: "PERCENTAGE",
  discountValue: "",
  minOrderAmount: "",
  maxRedemptions: "",
  perUserLimit: "1",
  expiresAt: "",
};

const fieldClass =
  "mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-400";
const labelClass = "block text-sm font-medium text-neutral-700";

function toFormValues(coupon) {
  return {
    code: coupon.code,
    description: coupon.description ?? "",
    discountType: coupon.discountType,
    discountValue: String(coupon.discountValue),
    minOrderAmount: coupon.minOrderAmount != null ? String(coupon.minOrderAmount) : "",
    maxRedemptions: coupon.maxRedemptions != null ? String(coupon.maxRedemptions) : "",
    perUserLimit: String(coupon.perUserLimit),
    expiresAt: coupon.expiresAt ? coupon.expiresAt.slice(0, 10) : "",
  };
}

function toPayload(form) {
  return {
    code: form.code,
    description: form.description || undefined,
    discountType: form.discountType,
    discountValue: form.discountValue,
    minOrderAmount: form.minOrderAmount || "",
    maxRedemptions: form.maxRedemptions || "",
    perUserLimit: form.perUserLimit,
    expiresAt: form.expiresAt || "",
  };
}

function discountLabel(coupon) {
  return coupon.discountType === "PERCENTAGE"
    ? `${Number(coupon.discountValue)}% off`
    : `${currency.format(coupon.discountValue)} off`;
}

function isExpired(coupon) {
  return coupon.expiresAt && new Date(coupon.expiresAt) < new Date();
}

export function AdminCouponsPage() {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [sortKey, setSortKey] = useState("code");
  const [sortDirection, setSortDirection] = useState("asc");
  const { data: couponsData } = useAdminListCouponsQuery({ page, pageSize, sortKey, sortDirection });
  const coupons = couponsData?.coupons ?? EMPTY_COUPONS;
  const pagination = couponsData?.pagination ?? DEFAULT_PAGINATION;
  const [createCoupon] = useCreateCouponMutation();
  const [updateCoupon] = useUpdateCouponMutation();
  const [deleteCoupon] = useDeleteCouponMutation();

  function handlePageSizeChange(value) {
    setPageSize(value);
    setPage(1);
  }

  function toggleSort(key) {
    if (sortKey === key) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDirection("asc");
    }
    setPage(1);
  }

  const [form, setForm] = useState(emptyForm);
  const [editForm, setEditForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [viewingId, setViewingId] = useState(null);
  const [error, setError] = useState("");
  const [editError, setEditError] = useState("");
  const [pendingDelete, setPendingDelete] = useState(null);
  const [pendingToggle, setPendingToggle] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    try {
      await createCoupon(toPayload(form)).unwrap();
      setForm(emptyForm);
    } catch (err) {
      setError(err.data?.error ?? "Failed to create coupon.");
    }
  }

  function startEdit(coupon) {
    setEditForm(toFormValues(coupon));
    setEditingId(coupon.id);
    setEditError("");
  }

  async function handleEditSubmit(e) {
    e.preventDefault();
    setEditError("");
    try {
      await updateCoupon({ id: editingId, payload: toPayload(editForm) }).unwrap();
      setEditingId(null);
    } catch (err) {
      setEditError(err.data?.error ?? "Failed to update coupon.");
    }
  }

  async function confirmDelete() {
    const coupon = pendingDelete;
    setPendingDelete(null);
    setError("");
    try {
      await deleteCoupon(coupon.id).unwrap();
    } catch (err) {
      setError(err.data?.error ?? "Failed to delete coupon.");
    }
  }

  async function confirmToggleActive() {
    const coupon = pendingToggle;
    setPendingToggle(null);
    setError("");
    try {
      await updateCoupon({ id: coupon.id, payload: { isActive: !coupon.isActive } }).unwrap();
    } catch (err) {
      setError(err.data?.error ?? "Failed to update coupon.");
    }
  }

  return (
    <div>
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-600 text-white">
          <Icon path={ICON_PATHS.tag} className="h-5 w-5" />
        </span>
        <h1 className="text-xl font-semibold text-neutral-900">Coupons</h1>
      </div>

      <div className="mt-6 rounded-lg border border-neutral-200 bg-white p-6">
        <SectionHeading icon={ICON_PATHS.plus}>Add coupon</SectionHeading>
        <form onSubmit={handleSubmit} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className={labelClass}>Code</label>
            <input
              required
              placeholder="SAVE20"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div>
            <label className={labelClass}>Discount type</label>
            <select
              value={form.discountType}
              onChange={(e) => setForm({ ...form, discountType: e.target.value })}
              className={fieldClass}
            >
              <option value="PERCENTAGE">Percentage off</option>
              <option value="FIXED">Flat amount off</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>{form.discountType === "PERCENTAGE" ? "Percentage (%)" : "Amount (₹)"}</label>
            <input
              required
              type="number"
              min="0"
              step="0.01"
              value={form.discountValue}
              onChange={(e) => setForm({ ...form, discountValue: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div>
            <label className={labelClass}>Minimum cart value (₹, optional)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.minOrderAmount}
              onChange={(e) => setForm({ ...form, minOrderAmount: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div>
            <label className={labelClass}>Per-user limit</label>
            <input
              required
              type="number"
              min="1"
              step="1"
              value={form.perUserLimit}
              onChange={(e) => setForm({ ...form, perUserLimit: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div>
            <label className={labelClass}>Total usage limit (optional)</label>
            <input
              type="number"
              min="1"
              step="1"
              placeholder="Unlimited"
              value={form.maxRedemptions}
              onChange={(e) => setForm({ ...form, maxRedemptions: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div>
            <label className={labelClass}>Expires on (optional)</label>
            <input
              type="date"
              value={form.expiresAt}
              onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
            <label className={labelClass}>Description (optional)</label>
            <input
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div>
            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              <Icon path={ICON_PATHS.plus} className="h-4 w-4" />
              Add coupon
            </button>
          </div>
        </form>
      </div>

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      <div className="mt-6 overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="min-w-full divide-y divide-neutral-200 text-sm">
          <thead className="bg-neutral-50 text-left text-neutral-500">
            <tr>
              <SortableHeader label="Code" sortKeyName="code" activeSortKey={sortKey} sortDirection={sortDirection} onSort={toggleSort} />
              <SortableHeader label="Discount" sortKeyName="discount" activeSortKey={sortKey} sortDirection={sortDirection} onSort={toggleSort} />
              <SortableHeader label="Min cart" sortKeyName="minCart" activeSortKey={sortKey} sortDirection={sortDirection} onSort={toggleSort} />
              <SortableHeader label="Per user" sortKeyName="perUser" activeSortKey={sortKey} sortDirection={sortDirection} onSort={toggleSort} />
              <SortableHeader label="Used / limit" sortKeyName="usage" activeSortKey={sortKey} sortDirection={sortDirection} onSort={toggleSort} />
              <SortableHeader label="Expires" sortKeyName="expires" activeSortKey={sortKey} sortDirection={sortDirection} onSort={toggleSort} />
              <SortableHeader label="Status" sortKeyName="status" activeSortKey={sortKey} sortDirection={sortDirection} onSort={toggleSort} />
              <th className="px-4 py-3 font-medium"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {coupons.map((c) => (
              <tr key={c.id} className="hover:bg-neutral-50/60">
                <td className="px-4 py-3 font-medium text-neutral-900">{c.code}</td>
                <td className="px-4 py-3 text-neutral-700">{discountLabel(c)}</td>
                <td className="px-4 py-3 text-neutral-500">
                  {c.minOrderAmount ? currency.format(c.minOrderAmount) : <span className="text-neutral-300">—</span>}
                </td>
                <td className="px-4 py-3 text-neutral-500">{c.perUserLimit}</td>
                <td className="px-4 py-3">
                  <button
                    onClick={() => setViewingId(c.id)}
                    className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                  >
                    <Icon path={ICON_PATHS.receipt} className="h-3.5 w-3.5" />
                    {c._count.redemptions} / {c.maxRedemptions ?? "∞"}
                  </button>
                </td>
                <td className="px-4 py-3 text-neutral-500">
                  {c.expiresAt ? (
                    <span className={isExpired(c) ? "text-red-600" : ""}>{dateFormat.format(new Date(c.expiresAt))}</span>
                  ) : (
                    <span className="text-neutral-300">Never</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <button
                    onClick={() => setPendingToggle(c)}
                    className={`rounded-full px-3 py-1 text-xs font-medium ${
                      c.isActive ? "bg-green-100 text-green-700" : "bg-neutral-100 text-neutral-500"
                    }`}
                  >
                    {c.isActive ? "Active" : "Inactive"}
                  </button>
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    onClick={() => startEdit(c)}
                    title="Edit"
                    aria-label="Edit"
                    className="mr-3 inline-flex rounded p-1.5 text-neutral-500 hover:bg-indigo-50 hover:text-indigo-700"
                  >
                    <Icon path={ICON_PATHS.edit} className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setPendingDelete(c)}
                    disabled={c._count.redemptions > 0}
                    title={c._count.redemptions > 0 ? "Deactivate instead of deleting a used coupon" : "Delete"}
                    aria-label="Delete"
                    className="inline-flex rounded p-1.5 text-red-500 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:text-neutral-300 disabled:hover:bg-transparent"
                  >
                    <Icon path={ICON_PATHS.trash} className="h-4 w-4" />
                  </button>
                </td>
              </tr>
            ))}
            {coupons.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-neutral-400">
                  No coupons yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <PaginationControls
          pageSize={pageSize}
          pagination={pagination}
          onPageChange={setPage}
          onPageSizeChange={handlePageSizeChange}
        />
      </div>

      {editingId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 py-8">
          <div className="max-h-full w-full max-w-lg overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
                  <Icon path={ICON_PATHS.edit} className="h-4 w-4" />
                </span>
                <h2 className="text-lg font-semibold text-neutral-900">Edit coupon</h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingId(null)}
                aria-label="Close"
                className="rounded p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <Icon path={ICON_PATHS.close} className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleEditSubmit} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Code</label>
                <input
                  required
                  value={editForm.code}
                  onChange={(e) => setEditForm({ ...editForm, code: e.target.value })}
                  className={fieldClass}
                />
              </div>
              <div>
                <label className={labelClass}>Discount type</label>
                <select
                  value={editForm.discountType}
                  onChange={(e) => setEditForm({ ...editForm, discountType: e.target.value })}
                  className={fieldClass}
                >
                  <option value="PERCENTAGE">Percentage off</option>
                  <option value="FIXED">Flat amount off</option>
                </select>
              </div>
              <div>
                <label className={labelClass}>
                  {editForm.discountType === "PERCENTAGE" ? "Percentage (%)" : "Amount (₹)"}
                </label>
                <input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  value={editForm.discountValue}
                  onChange={(e) => setEditForm({ ...editForm, discountValue: e.target.value })}
                  className={fieldClass}
                />
              </div>
              <div>
                <label className={labelClass}>Minimum cart value (₹, optional)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={editForm.minOrderAmount}
                  onChange={(e) => setEditForm({ ...editForm, minOrderAmount: e.target.value })}
                  className={fieldClass}
                />
              </div>
              <div>
                <label className={labelClass}>Per-user limit</label>
                <input
                  required
                  type="number"
                  min="1"
                  step="1"
                  value={editForm.perUserLimit}
                  onChange={(e) => setEditForm({ ...editForm, perUserLimit: e.target.value })}
                  className={fieldClass}
                />
              </div>
              <div>
                <label className={labelClass}>Total usage limit (optional)</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  placeholder="Unlimited"
                  value={editForm.maxRedemptions}
                  onChange={(e) => setEditForm({ ...editForm, maxRedemptions: e.target.value })}
                  className={fieldClass}
                />
              </div>
              <div>
                <label className={labelClass}>Expires on (optional)</label>
                <input
                  type="date"
                  value={editForm.expiresAt}
                  onChange={(e) => setEditForm({ ...editForm, expiresAt: e.target.value })}
                  className={fieldClass}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>Description (optional)</label>
                <input
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  className={fieldClass}
                />
              </div>

              {editError && <p className="sm:col-span-2 text-sm text-red-600">{editError}</p>}

              <div className="flex gap-3 sm:col-span-2">
                <button
                  type="submit"
                  className="flex items-center gap-1.5 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
                >
                  <Icon path={ICON_PATHS.check} className="h-4 w-4" />
                  Save changes
                </button>
                <button
                  type="button"
                  onClick={() => setEditingId(null)}
                  className="rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-600 hover:bg-neutral-50"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {viewingId && <CouponUsageModal couponId={viewingId} onClose={() => setViewingId(null)} />}

      <ConfirmModal
        open={pendingDelete !== null}
        title="Delete this coupon?"
        message="This can't be undone. Deactivate it instead if you might need it again."
        confirmLabel="Delete"
        danger
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      <ConfirmModal
        open={pendingToggle !== null}
        title={pendingToggle?.isActive ? "Deactivate this coupon?" : "Activate this coupon?"}
        message={
          pendingToggle?.isActive
            ? "Customers won't be able to apply this coupon at checkout until you activate it again."
            : "Customers will be able to apply this coupon at checkout again."
        }
        confirmLabel={pendingToggle?.isActive ? "Deactivate" : "Activate"}
        onConfirm={confirmToggleActive}
        onCancel={() => setPendingToggle(null)}
      />
    </div>
  );
}

function CouponUsageModal({ couponId, onClose }) {
  const { data: coupon, isLoading } = useAdminGetCouponQuery(couponId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div className="w-full max-w-2xl rounded-lg bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Icon path={ICON_PATHS.receipt} className="h-4 w-4" />
            </span>
            <h2 className="text-lg font-semibold text-neutral-900">
              Usage log{coupon ? ` — ${coupon.code}` : ""}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
          >
            <Icon path={ICON_PATHS.close} className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 max-h-96 overflow-y-auto">
          {isLoading ? (
            <p className="text-sm text-neutral-500">Loading...</p>
          ) : !coupon?.redemptions.length ? (
            <p className="text-sm text-neutral-400">This coupon hasn't been used yet.</p>
          ) : (
            <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-neutral-200 text-sm">
              <thead className="bg-neutral-50 text-left text-neutral-500">
                <tr>
                  <th className="px-3 py-2 font-medium">User</th>
                  <th className="px-3 py-2 font-medium">Order</th>
                  <th className="px-3 py-2 font-medium">Discount</th>
                  <th className="px-3 py-2 font-medium">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {coupon.redemptions.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2 text-neutral-700">
                      {[r.user.firstName, r.user.lastName].filter(Boolean).join(" ") || r.user.email}
                      <div className="text-xs text-neutral-400">{r.user.email}</div>
                    </td>
                    <td className="px-3 py-2">
                      <Link
                        to={`/admin/orders/${r.order.id}`}
                        onClick={onClose}
                        className="font-medium text-indigo-600 underline hover:text-indigo-700"
                      >
                        #{r.order.id.slice(0, 8).toUpperCase()}
                      </Link>
                    </td>
                    <td className="px-3 py-2 text-neutral-700">-{currency.format(r.discountAmount)}</td>
                    <td className="px-3 py-2 text-neutral-500">{dateFormat.format(new Date(r.createdAt))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
