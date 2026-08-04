import { useEffect, useRef } from "react";
import { Icon } from "./Icon.jsx";
import { ICON_PATHS } from "../utils/iconPaths.js";

function pillClass(isActive) {
  return `shrink-0 snap-start rounded-full border px-4 py-1.5 text-sm font-medium transition-colors ${
    isActive
      ? "border-rose-500 bg-rose-500 text-white shadow-sm shadow-rose-500/30"
      : "border-neutral-200 bg-white text-neutral-600 hover:border-rose-300 hover:text-rose-600"
  }`;
}

// A single-row, horizontally scrollable strip instead of wrapping pills — keeps its
// shape whether there are 5 categories or 50, with scroll-nudge buttons and edge fades
// as a hint that there's more to see (desktop only; touch scrolling covers mobile).
export function CategoryPills({ categories, selected, onSelect }) {
  const scrollRef = useRef(null);
  const selectedRef = useRef(null);
  const showScrollHints = categories.length > 6;

  useEffect(() => {
    selectedRef.current?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [selected]);

  function scrollByAmount(amount) {
    scrollRef.current?.scrollBy({ left: amount, behavior: "smooth" });
  }

  return (
    <div className="relative">
      {showScrollHints && (
        <button
          type="button"
          onClick={() => scrollByAmount(-240)}
          aria-label="Scroll categories left"
          className="absolute left-0 top-1/2 z-10 hidden -translate-y-1/2 items-center justify-center rounded-full bg-white p-1.5 text-neutral-500 shadow-md ring-1 ring-neutral-200 hover:text-rose-600 sm:flex"
        >
          <Icon path={ICON_PATHS.chevronLeft} className="h-4 w-4" />
        </button>
      )}

      <div
        ref={scrollRef}
        className="flex snap-x snap-mandatory gap-2 overflow-x-auto scroll-smooth px-1 py-1 sm:px-8 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <button
          type="button"
          ref={!selected ? selectedRef : null}
          onClick={() => onSelect("")}
          className={pillClass(!selected)}
        >
          ✨ All
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            ref={selected === c.slug ? selectedRef : null}
            onClick={() => onSelect(c.slug)}
            className={pillClass(selected === c.slug)}
          >
            {c.name}
          </button>
        ))}
      </div>

      {showScrollHints && (
        <>
          <button
            type="button"
            onClick={() => scrollByAmount(240)}
            aria-label="Scroll categories right"
            className="absolute right-0 top-1/2 z-10 hidden -translate-y-1/2 items-center justify-center rounded-full bg-white p-1.5 text-neutral-500 shadow-md ring-1 ring-neutral-200 hover:text-rose-600 sm:flex"
          >
            <Icon path={ICON_PATHS.chevronRight} className="h-4 w-4" />
          </button>
          <div className="pointer-events-none absolute inset-y-0 left-0 hidden w-8 bg-gradient-to-r from-cream to-transparent sm:block" />
          <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-8 bg-gradient-to-l from-cream to-transparent sm:block" />
        </>
      )}
    </div>
  );
}
