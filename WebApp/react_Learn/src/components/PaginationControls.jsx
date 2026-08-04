import { Icon } from "./Icon.jsx";
import { ICON_PATHS } from "../utils/iconPaths.js";

const PAGE_SIZE_OPTIONS = [10, 20, 50, "all"];

const buttonClass =
  "rounded-md border border-neutral-300 p-1.5 text-neutral-500 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-40";

// `pageSize` is the value the caller requested (may be "all"), kept in the parent's own
// state — not derived from `pagination.pageSize`, since the server echoes back the actual
// row count for "all" and a coincidentally-equal number would be indistinguishable from it.
export function PaginationControls({ pageSize, pagination, onPageChange, onPageSizeChange }) {
  const { page, total, totalPages } = pagination;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 bg-neutral-50 px-4 py-3 text-sm text-neutral-600">
      <label className="flex items-center gap-2">
        Rows per page
        <select
          value={pageSize}
          onChange={(e) => onPageSizeChange(e.target.value === "all" ? "all" : Number(e.target.value))}
          className="rounded-md border border-neutral-300 px-2 py-1 text-sm focus:border-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-400"
        >
          {PAGE_SIZE_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option === "all" ? "All" : option}
            </option>
          ))}
        </select>
      </label>

      <div className="flex items-center gap-3">
        <span>{total === 0 ? "No results" : `Page ${page} of ${totalPages} — ${total} total`}</span>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
            aria-label="Previous page"
            className={buttonClass}
          >
            <Icon path={ICON_PATHS.chevronLeft} className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= totalPages}
            aria-label="Next page"
            className={buttonClass}
          >
            <Icon path={ICON_PATHS.chevronRight} className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
