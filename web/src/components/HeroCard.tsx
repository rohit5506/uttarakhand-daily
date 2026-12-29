"use client";

import { ArrowUpRight } from "lucide-react";
import { useState } from "react";

import { formatRelativeTime, type Article, type Lang } from "@/lib/types";
import {
  CategoryEyebrow,
  getCategoryFallbackBg,
  ImportanceBadge,
} from "./CategoryBadge";

interface HeroCardProps {
  article: Article;
  onSelect: (article: Article) => void;
  lang?: Lang;
}

export function HeroCard({ article, onSelect, lang = "en" }: HeroCardProps) {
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
      className="group grid w-full cursor-pointer overflow-hidden rounded-2xl border border-stone-200/80 bg-white text-left transition-all duration-200 hover:border-stone-300 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40 dark:border-zinc-800/80 dark:bg-zinc-900/90 dark:hover:border-zinc-700 dark:focus-visible:ring-emerald-400/40 lg:grid-cols-12"
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-stone-100 dark:bg-zinc-800 lg:col-span-7 lg:aspect-auto lg:min-h-[360px]">
        {showImage ? (
          <img
            src={article.image_url ?? undefined}
            alt={article.headline}
            onError={() => setImageError(true)}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
          />
        ) : (
          <div
            className={`relative flex h-full w-full flex-col items-center justify-center bg-gradient-to-br p-8 ${getCategoryFallbackBg(article.category)}`}
          >
            <svg
              viewBox="0 0 240 120"
              fill="none"
              aria-hidden="true"
              className="mb-3 h-20 w-40 text-stone-400/50 dark:text-zinc-600/60"
            >
              <path
                d="M10 100L65 32L108 78L150 22L230 100"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M40 100L88 52L130 92L178 46L220 100"
                stroke="currentColor"
                strokeWidth="1.25"
                strokeOpacity="0.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-stone-500 dark:text-zinc-400">
              {article.district}
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-5 lg:p-10">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CategoryEyebrow
              category={article.category}
              district={article.district}
            />
            <ImportanceBadge tier={article.importance_tier} />
          </div>

          <h2 className="font-serif text-2xl font-bold leading-[1.2] tracking-tight text-stone-900 transition-colors group-hover:text-emerald-800 dark:text-zinc-50 dark:group-hover:text-emerald-400 sm:text-[1.95rem]">
            {displayHeadline}
          </h2>

          <p className="line-clamp-4 text-[15px] leading-relaxed text-stone-600 dark:text-zinc-300">
            {displaySummary}
          </p>
        </div>

        <div className="mt-8 flex items-center justify-between border-t border-stone-100 pt-4 text-xs text-stone-500 dark:border-zinc-800/80 dark:text-zinc-400">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-semibold text-stone-800 dark:text-zinc-200">
              {article.source_name}
            </span>
            <span aria-hidden="true">·</span>
            <span className="shrink-0">
              {formatRelativeTime(article.published_at)}
            </span>
            {article.original_language === "hi" && (
              <>
                <span aria-hidden="true">·</span>
                <span className="shrink-0 text-stone-400 dark:text-zinc-500">
                  Translated
                </span>
              </>
            )}
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 font-medium text-stone-700 transition-colors group-hover:text-emerald-700 dark:text-zinc-300 dark:group-hover:text-emerald-400">
            Read
            <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </button>
  );
}
