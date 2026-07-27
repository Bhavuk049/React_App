import { useSearchParams } from "react-router-dom";
import { useListProductsQuery } from "../store/api/productsApi.js";
import { useListCategoriesQuery } from "../store/api/categoriesApi.js";
import { ProductCard } from "../components/ProductCard.jsx";

const SORT_OPTIONS = [
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
];

export function ProductsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const category = searchParams.get("category") ?? "";
  const search = searchParams.get("search") ?? "";
  const sort = searchParams.get("sort") ?? "newest";

  const { data: categories = [] } = useListCategoriesQuery();
  const { data: productsData, isLoading: loading } = useListProductsQuery({
    category: category || undefined,
    search: search || undefined,
    sort,
    pageSize: 24,
  });
  const products = productsData?.products ?? [];

  function selectCategory(slug) {
    const next = new URLSearchParams(searchParams);
    if (slug) {
      next.set("category", slug);
    } else {
      next.delete("category");
    }
    setSearchParams(next);
  }

  function selectSort(value) {
    const next = new URLSearchParams(searchParams);
    next.set("sort", value);
    setSearchParams(next);
  }

  function clearSearch() {
    const next = new URLSearchParams(searchParams);
    next.delete("search");
    setSearchParams(next);
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold text-neutral-900">
          {search ? (
            <>
              Results for <span className="text-rose-600">&ldquo;{search}&rdquo;</span>
            </>
          ) : (
            "Shop"
          )}
        </h1>
        {search && (
          <button onClick={clearSearch} className="text-sm font-medium text-neutral-500 underline hover:text-neutral-900">
            Clear search
          </button>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => selectCategory("")}
            className={`rounded-full border px-4 py-1.5 text-sm font-medium ${
              !category
                ? "border-neutral-900 bg-neutral-900 text-white"
                : "border-neutral-200 text-neutral-600 hover:border-neutral-400"
            }`}
          >
            All
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              onClick={() => selectCategory(c.slug)}
              className={`rounded-full border px-4 py-1.5 text-sm font-medium ${
                category === c.slug
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-neutral-200 text-neutral-600 hover:border-neutral-400"
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2 text-sm text-neutral-600">
          Sort by
          <select
            value={sort}
            onChange={(e) => selectSort(e.target.value)}
            className="rounded-md border border-neutral-200 px-2 py-1.5 text-sm focus:border-neutral-400 focus:outline-none"
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {loading ? (
        <p className="mt-10 text-sm text-neutral-500">Loading...</p>
      ) : products.length === 0 ? (
        <p className="mt-10 text-sm text-neutral-500">No products found.</p>
      ) : (
        <div className="mt-10 grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-4">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  );
}
