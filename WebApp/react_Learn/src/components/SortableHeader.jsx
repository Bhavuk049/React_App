export function SortableHeader({ label, sortKeyName, activeSortKey, sortDirection, onSort }) {
  const isActive = activeSortKey === sortKeyName;
  return (
    <th className="px-4 py-3 font-medium">
      <button onClick={() => onSort(sortKeyName)} className="inline-flex items-center gap-1 hover:text-indigo-700">
        {label}
        <span className={`w-3 shrink-0 text-center text-[10px] ${isActive ? "text-indigo-600" : "invisible"}`}>
          {sortDirection === "asc" ? "▲" : "▼"}
        </span>
      </button>
    </th>
  );
}
