import type { ArticleCategory, ImportanceTier } from "@/lib/types";

const CATEGORY_DOT_STYLES: Record<ArticleCategory, string> = {
  Government: "bg-slate-600 dark:bg-slate-400",
  "Good News": "bg-emerald-600 dark:bg-emerald-400",
  Alerts: "bg-amber-600 dark:bg-amber-400",
  Development: "bg-sky-600 dark:bg-sky-400",
  Local: "bg-stone-500 dark:bg-zinc-400",
};

const CATEGORY_TEXT_STYLES: Record<ArticleCategory, string> = {
  Government: "text-slate-700 dark:text-slate-300",
  "Good News": "text-emerald-700 dark:text-emerald-400",
  Alerts: "text-amber-700 dark:text-amber-400",
  Development: "text-sky-700 dark:text-sky-400",
  Local: "text-stone-600 dark:text-zinc-400",
};

const CATEGORY_BADGE_STYLES: Record<ArticleCategory, string> = {
  Government:
    "bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-800/80 dark:text-slate-200 dark:border-slate-700",
  "Good News":
    "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800",
  Alerts:
    "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800",
  Development:
    "bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-800",
  Local:
    "bg-stone-100 text-stone-700 border-stone-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700",
};

const CATEGORY_FALLBACK_BG: Record<ArticleCategory, string> = {
  Government:
    "from-slate-100 via-stone-100 to-slate-200/70 dark:from-slate-900 dark:via-zinc-900 dark:to-slate-950",
  "Good News":
    "from-emerald-50 via-stone-100 to-emerald-100/70 dark:from-emerald-950/60 dark:via-zinc-900 dark:to-zinc-950",
  Alerts:
    "from-amber-50 via-stone-100 to-amber-100/70 dark:from-amber-950/50 dark:via-zinc-900 dark:to-zinc-950",
  Development:
    "from-sky-50 via-stone-100 to-sky-100/70 dark:from-sky-950/50 dark:via-zinc-900 dark:to-zinc-950",
  Local:
    "from-stone-100 via-stone-50 to-stone-200/70 dark:from-zinc-800/80 dark:via-zinc-900 dark:to-zinc-950",
};

export function getCategoryFallbackBg(category: ArticleCategory): string {
  return CATEGORY_FALLBACK_BG[category];
}

export function getCategoryDotColor(category: ArticleCategory): string {
  return CATEGORY_DOT_STYLES[category];
}

interface CategoryEyebrowProps {
  category: ArticleCategory;
  district: string;
}

export function CategoryEyebrow({ category, district }: CategoryEyebrowProps) {
  return (
    <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em]">
      <span className="inline-flex items-center gap-1.5">
        <span
          className={`h-1.5 w-1.5 rounded-full ${CATEGORY_DOT_STYLES[category]}`}
          aria-hidden="true"
        />
        <span className={CATEGORY_TEXT_STYLES[category]}>{category}</span>
      </span>
      <span className="text-stone-300 dark:text-zinc-700" aria-hidden="true">
        /
      </span>
      <span className="truncate font-medium text-stone-500 dark:text-zinc-400">
        {district}
      </span>
    </div>
  );
}

interface CategoryBadgeProps {
  category: ArticleCategory;
}

export function CategoryBadge({ category }: CategoryBadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-wide ${CATEGORY_BADGE_STYLES[category]}`}
    >
      {category}
    </span>
  );
}

interface ImportanceBadgeProps {
  tier?: ImportanceTier;
}

export function ImportanceBadge({ tier }: ImportanceBadgeProps) {
  if (tier === "developing") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-300">
        <span
          className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-600 dark:bg-rose-400"
          aria-hidden="true"
        />
        Developing
      </span>
    );
  }

  if (tier === "major") {
    return (
      <span className="inline-flex shrink-0 items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-300">
        Major
      </span>
    );
  }

  return null;
}
