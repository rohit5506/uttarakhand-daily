"use client";

import { MapPin } from "lucide-react";

import { CATEGORIES, type CategoryFilter } from "@/lib/types";
import { getCategoryDotColor } from "./CategoryBadge";

interface CategoryPillsProps {
  activeCategory: CategoryFilter;
  onSelect: (category: CategoryFilter) => void;
  counts?: Partial<Record<CategoryFilter, number>>;
}

const ALL_FILTERS: CategoryFilter[] = ["All", "Haldwani Local", ...CATEGORIES];

export function CategoryPills({
  activeCategory,
  onSelect,
  counts,
}: CategoryPillsProps) {
  return (
    <nav
      aria-label="News categories"
      className="no-scrollbar flex items-center gap-1.5 overflow-x-auto py-1"
    >
      {ALL_FILTERS.map((category) => {
        const isActive = category === activeCategory;
        const count = counts?.[category];
        return (
          <button
            key={category}
            type="button"
            onClick={() => onSelect(category)}
            aria-pressed={isActive}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 dark:focus:ring-emerald-400/30 ${
              isActive
                ? "bg-stone-900 text-stone-50 shadow-sm dark:bg-zinc-100 dark:text-zinc-900"
                : "text-stone-600 hover:bg-stone-200/60 hover:text-stone-900 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100"
            }`}
          >
            {category === "Haldwani Local" && (
              <MapPin
                className={`h-3.5 w-3.5 ${
                  isActive
                    ? "text-emerald-400 dark:text-emerald-600"
                    : "text-emerald-600 dark:text-emerald-400"
                }`}
                aria-hidden="true"
              />
            )}
            {category !== "All" && category !== "Haldwani Local" && (
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isActive
                    ? "bg-emerald-400 dark:bg-emerald-600"
                    : getCategoryDotColor(category)
                }`}
                aria-hidden="true"
              />
            )}
            <span>{category}</span>
            {typeof count === "number" && (
              <span
                className={`text-[11px] tabular-nums ${
                  isActive
                    ? "text-stone-300 dark:text-zinc-600"
                    : "text-stone-400 dark:text-zinc-500"
                }`}
              >
                {count}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
