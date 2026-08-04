function itemClass(isActive) {
  return `flex w-full items-center rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
    isActive
      ? "bg-rose-500 text-white shadow-sm shadow-rose-500/30"
      : "text-neutral-600 hover:bg-rose-50 hover:text-rose-600"
  }`;
}

// Desktop companion to CategoryPills — a sticky vertical list so 50+ categories stay
// a quick scan/scroll away instead of taking over the top of the page.
export function CategorySidebar({ categories, selected, onSelect }) {
  return (
    <nav className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto rounded-2xl border border-rose-100 bg-white p-3">
      <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-neutral-400">Categories</p>
      <ul className="space-y-0.5">
        <li>
          <button type="button" onClick={() => onSelect("")} className={itemClass(!selected)}>
            ✨ All
          </button>
        </li>
        {categories.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => onSelect(c.slug)} className={itemClass(selected === c.slug)}>
              {c.name}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
