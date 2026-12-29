"use client";

import { ArrowUpRight } from "lucide-react";
import { useState } from "react";

import { formatRelativeTime, type Article, type Lang } from "@/lib/types";
import {
  CategoryEyebrow,
  getCategoryFallbackBg,
  ImportanceBadge,
} from "./CategoryBadge";

interface ArticleCardProps {
  article: Article;
  onSelect: (article: Article) => void;
  lang?: Lang;
}

export function ArticleCard({ article, onSelect, lang = "en" }: ArticleCardProps) {
  const [imageError, setImageError] = useState(false);
  const showImage = Boolean(article.image_url) && !imageError;
  const displayHeadline =
    lang === "hi" && article.headline_hi ? article.headline_hi : article.headline;
  const displaySummary =
    lang === "hi" && article.summary_hi ? article.summary_hi : article.summary;

  return (
    <button
      type="button"
      onClick={() => onSelect(article)}
      className="group flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-xl border border-stone-200/80 bg-white text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-stone-300 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40 dark:border-zinc-800/80 dark:bg-zinc-900/90 dark:hover:border-zinc-700 dark:focus-visible:ring-emerald-400/40"
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-stone-100 dark:bg-zinc-800">
        {showImage ? (
          <img
            src={article.image_url ?? undefined}
            alt={article.headline}
            loading="lazy"
            onError={() => setImageError(true)}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div
            className={`flex h-full w-full flex-col items-center justify-center bg-gradient-to-br p-6 ${getCategoryFallbackBg(article.category)}`}
          >
            <svg
              viewBox="0 0 180 80"
              fill="none"
              aria-hidden="true"
              className="h-12 w-28 text-stone-400/50 dark:text-zinc-600/60"
            >
              <path
                d="M10 68L52 20L86 54L120 14L170 68"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-stone-500 dark:text-zinc-400">
              {article.district}
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col p-5">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <CategoryEyebrow
            category={article.category}
            district={article.district}
          />
          <ImportanceBadge tier={article.importance_tier} />
        </div>

        <h3 className="mb-2 line-clamp-2 font-serif text-[1.1rem] font-bold leading-snug text-stone-900 transition-colors group-hover:text-emerald-800 dark:text-zinc-50 dark:group-hover:text-emerald-400">
          {displayHeadline}
        </h3>

        <p className="mb-5 line-clamp-2 flex-1 text-sm leading-relaxed text-stone-600 dark:text-zinc-400">
          {displaySummary}
        </p>

        <div className="mt-auto flex items-center justify-between border-t border-stone-100 pt-3 text-xs text-stone-500 dark:border-zinc-800/80 dark:text-zinc-500">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-medium text-stone-700 dark:text-zinc-300">
              {article.source_name}
            </span>
            <span aria-hidden="true">·</span>
            <span className="shrink-0">
              {formatRelativeTime(article.published_at)}
            </span>
          </div>
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-stone-400 transition-all group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-emerald-700 dark:text-zinc-600 dark:group-hover:text-emerald-400" />
        </div>
      </div>
    </button>
  );
}
