"use client";

import { JOB_UPDATE_TYPES, type JobFilter, type JobUpdateType } from "@/lib/types";

const DOT_STYLES: Record<JobUpdateType, string> = {
  Vacancy: "bg-emerald-600 dark:bg-emerald-400",
  "Admit Card": "bg-sky-600 dark:bg-sky-400",
  Result: "bg-indigo-600 dark:bg-indigo-400",
  "Answer Key": "bg-violet-600 dark:bg-violet-400",
  "Syllabus / Notice": "bg-amber-600 dark:bg-amber-400",
};

interface JobFilterPillsProps {
  activeType: JobFilter;
  onSelect: (type: JobFilter) => void;
  counts?: Partial<Record<JobFilter, number>>;
}

const ALL_FILTERS: JobFilter[] = ["All", ...JOB_UPDATE_TYPES];

export function JobFilterPills({
  activeType,
  onSelect,
  counts,
}: JobFilterPillsProps) {
  return (
    <nav
      aria-label="Job update types"
      className="no-scrollbar flex items-center gap-1.5 overflow-x-auto py-1"
    >
      {ALL_FILTERS.map((type) => {
        const isActive = type === activeType;
        const count = counts?.[type];
        return (
          <button
            key={type}
            type="button"
            onClick={() => onSelect(type)}
            aria-pressed={isActive}
            className={`inline-flex shrink-0 items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-medium transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 dark:focus:ring-emerald-400/30 ${
              isActive
                ? "bg-stone-900 text-stone-50 shadow-sm dark:bg-zinc-100 dark:text-zinc-900"
                : "text-stone-600 hover:bg-stone-200/60 hover:text-stone-900 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100"
            }`}
          >
            {type !== "All" && (
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isActive
                    ? "bg-emerald-400 dark:bg-emerald-600"
                    : DOT_STYLES[type]
                }`}
                aria-hidden="true"
              />
            )}
            <span>{type}</span>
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
