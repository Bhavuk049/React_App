import { Link, useNavigate, useParams } from "react-router-dom";
import { useAdminGetProductQuery } from "../../store/api/productsApi.js";
import { resolveImageUrl, handleImageError, DEFAULT_PRODUCT_IMAGE } from "../../utils/images.js";
import { Icon, SectionHeading } from "../../components/Icon.jsx";
import { ICON_PATHS } from "../../utils/iconPaths.js";

const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

function StatTile({ icon, iconClassName, label, value, valueClassName = "text-neutral-900" }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-neutral-200 bg-white p-4">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${iconClassName}`}>
        <Icon path={icon} className="h-5 w-5" />
      </span>
      <div>
        <p className="text-xs text-neutral-500">{label}</p>
        <p className={`text-base font-semibold ${valueClassName}`}>{value}</p>
      </div>
    </div>
  );
}

export function AdminProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data } = useAdminGetProductQuery(id);

  if (!data) {
    return <p className="text-sm text-neutral-500">Loading...</p>;
  }

  const { product, productLogs } = data;
  const netChange = productLogs.reduce((sum, entry) => sum + entry.delta, 0);
  const isOnSale = product.compareAtPrice && Number(product.compareAtPrice) > Number(product.price);

  return (
    <div>
      <button
        onClick={() => navigate(-1)}
        className="flex items-center gap-1.5 text-sm font-medium text-neutral-600 hover:text-indigo-700"
      >
        <Icon path={ICON_PATHS.arrowLeft} className="h-4 w-4" />
        Back
      </button>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Icon path={ICON_PATHS.products} className="h-5 w-5" />
          </span>
          <h1 className="text-xl font-semibold text-neutral-900">{product.name}</h1>
          {product.isFeatured && (
            <span className="flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-600">
              <Icon path={ICON_PATHS.star} className="h-3.5 w-3.5" />
              Featured
            </span>
          )}
          {isOnSale && (
            <span className="flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-600">
              <Icon path={ICON_PATHS.tag} className="h-3.5 w-3.5" />
              On sale
            </span>
          )}
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-medium ${
            product.isActive ? "bg-green-100 text-green-700" : "bg-neutral-100 text-neutral-500"
          }`}
        >
          {product.isActive ? "Published" : "Unpublished"}
        </span>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatTile
          icon={ICON_PATHS.cash}
          iconClassName="bg-emerald-50 text-emerald-600"
          label="Sale price"
          value={
            isOnSale ? (
              <span className="flex items-center gap-2">
                {currency.format(product.price)}
                <span className="text-sm font-normal text-neutral-400 line-through">
                  {currency.format(product.compareAtPrice)}
                </span>
              </span>
            ) : (
              currency.format(product.price)
            )
          }
        />
        <StatTile
          icon={ICON_PATHS.bag}
          iconClassName={product.stock === 0 ? "bg-red-50 text-red-600" : "bg-sky-50 text-sky-600"}
          label="Current stock"
          value={product.stock}
          valueClassName={product.stock === 0 ? "text-red-600" : "text-neutral-900"}
        />
        <StatTile
          icon={ICON_PATHS.receipt}
          iconClassName="bg-indigo-50 text-indigo-600"
          label="GST"
          value={`${Number(product.gstRate)}%`}
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2">
        <section className="rounded-lg border border-neutral-200 bg-white p-4 sm:p-6">
          <SectionHeading icon={ICON_PATHS.info}>Details</SectionHeading>
          <dl className="mt-3 space-y-1 text-sm">
            <div className="flex gap-2">
              <dt className="font-medium text-neutral-700">Slug:</dt>
              <dd className="text-neutral-600">{product.slug}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="font-medium text-neutral-700">Category:</dt>
              <dd className="text-neutral-600">{product.category?.name}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="font-medium text-neutral-700">Purchase price:</dt>
              <dd className="text-neutral-600">
                {product.purchasePrice
                  ? `${currency.format(product.purchasePrice)} (GST ${
                      product.purchaseGstInclusive ? "included" : "added on top"
                    })`
                  : "—"}
              </dd>
            </div>
            <div className="flex gap-2">
              <dt className="font-medium text-neutral-700">Compare-at price:</dt>
              <dd className="text-neutral-600">
                {product.compareAtPrice ? currency.format(product.compareAtPrice) : "—"}
              </dd>
            </div>
            <div className="flex gap-2">
              <dt className="font-medium text-neutral-700">On sale:</dt>
              <dd className={isOnSale ? "font-medium text-rose-600" : "text-neutral-600"}>
                {isOnSale ? "Yes" : "No"}
              </dd>
            </div>
            <div className="flex gap-2">
              <dt className="font-medium text-neutral-700">Featured:</dt>
              <dd className="text-neutral-600">{product.isFeatured ? "Yes" : "No"}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="font-medium text-neutral-700">Barcode:</dt>
              <dd className="text-neutral-600">{product.barcode ?? "—"}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="font-medium text-neutral-700">GST:</dt>
              <dd className="text-neutral-600">
                {Number(product.gstRate)}% ({product.gstInclusive ? "included in price" : "added on top"})
              </dd>
            </div>
          </dl>
        </section>

        <section className="rounded-lg border border-neutral-200 bg-white p-4 sm:p-6">
          <SectionHeading icon={ICON_PATHS.photo} iconClassName="bg-sky-50 text-sky-600">
            Images
          </SectionHeading>
          {product.images.length === 0 ? (
            <div className="mt-3 flex flex-wrap gap-3">
              <img
                src={DEFAULT_PRODUCT_IMAGE}
                alt="No image available"
                className="h-20 w-20 rounded-md border border-neutral-200 object-cover"
              />
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap gap-3">
              {product.images.map((image) => (
                <img
                  key={image}
                  src={resolveImageUrl(image)}
                  onError={handleImageError}
                  alt=""
                  className="h-20 w-20 rounded-md border border-neutral-200 object-cover"
                />
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="mt-6 rounded-lg border border-neutral-200 bg-white">
        <div className="border-b border-neutral-200 p-4 pb-4 sm:p-6 sm:pb-4">
          <SectionHeading icon={ICON_PATHS.clock} iconClassName="bg-violet-50 text-violet-600">
            Product logs
          </SectionHeading>
          <p className="mt-2 text-sm text-neutral-500">
            Net change of {netChange >= 0 ? "+" : ""}
            {netChange} unit{Math.abs(netChange) === 1 ? "" : "s"} across {productLogs.length} entr
            {productLogs.length === 1 ? "y" : "ies"}.
          </p>
        </div>
        <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-neutral-200 text-sm">
          <thead className="bg-neutral-50 text-left text-neutral-500">
            <tr>
              <th className="px-4 py-3 font-medium">Date</th>
              <th className="px-4 py-3 font-medium">Source</th>
              <th className="px-4 py-3 font-medium">Details</th>
              <th className="px-4 py-3 text-right font-medium">Change</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {productLogs.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-neutral-500">
                  No stock activity yet.
                </td>
              </tr>
            ) : (
              productLogs.map((entry) => (
                <tr key={`${entry.type}-${entry.id}`}>
                  <td className="px-4 py-3 text-neutral-500">
                    {new Date(entry.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-medium ${
                        entry.type === "order" ? "bg-sky-100 text-sky-700" : "bg-violet-100 text-violet-700"
                      }`}
                    >
                      {entry.type === "order" ? "Order" : "Manual"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-neutral-500">
                    {entry.type === "order" ? (
                      <>
                        <Link
                          to={`/admin/orders/${entry.order.id}`}
                          className="font-medium text-neutral-900 hover:text-indigo-700 hover:underline"
                        >
                          #{entry.order.id.slice(0, 8).toUpperCase()}
                        </Link>{" "}
                        —{" "}
                        {entry.order.user
                          ? [entry.order.user.firstName, entry.order.user.lastName].filter(Boolean).join(" ") ||
                            entry.order.user.email
                          : `${entry.order.guestName || "Walk-in customer"} (POS)`}
                      </>
                    ) : (
                      <>
                        Manual adjustment
                        {entry.admin && (
                          <>
                            {" "}
                            by{" "}
                            {[entry.admin.firstName, entry.admin.lastName].filter(Boolean).join(" ") ||
                              entry.admin.email}
                          </>
                        )}
                      </>
                    )}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-medium ${
                      entry.delta < 0 ? "text-red-600" : "text-green-600"
                    }`}
                  >
                    {entry.delta > 0 ? "+" : ""}
                    {entry.delta}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        </div>
      </section>
    </div>
  );
}
