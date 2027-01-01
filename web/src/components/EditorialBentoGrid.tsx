"use client";

import { ChevronDown, ChevronUp, Clock, ExternalLink, Layers } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { captureEvent } from "@/lib/analytics";
import {
  estimateReadMinutes,
  getArticleHref,
  safeExternalUrl,
  type ClusteredArticle,
} from "@/lib/news-utils";
import { formatRelativeTime } from "@/lib/types";
import { CategoryEyebrow, ImportanceBadge } from "./CategoryBadge";

export type ReadingLangMode = "en" | "hi" | "both";
export type FontScale = "sm" | "base" | "lg";

const SUMMARY_SIZE_CLASS: Record<FontScale, string> = {
  sm: "text-xs",
  base: "text-sm",
  lg: "text-[15.5px]",
};

function EditorialFallback({ district }: { district: string }) {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-zinc-900 via-zinc-800 to-zinc-900 p-6 text-amber-400">
      <svg
        viewBox="0 0 180 80"
        fill="none"
        aria-hidden="true"
        className="h-12 w-28 opacity-75"
      >
        <path
          d="M10 68L52 20L86 54L120 14L170 68"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-amber-300/90">
        {district}
      </span>
    </div>
  );
}

function MultiSourceBadge({
  article,
  expanded,
  onToggle,
}: {
  article: ClusteredArticle;
  expanded: boolean;
  onToggle: () => void;
}) {
  if (article.relatedSources.length <= 1) return null;

  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!expanded) {
          captureEvent("news_cluster_expanded", {
            source_count: article.relatedSources.length,
          });
        }
        onToggle();
      }}
      className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 transition-colors hover:bg-amber-100 dark:border-amber-700/80 dark:bg-amber-950/60 dark:text-amber-300"
    >
      <Layers className="h-3 w-3" />
      Covered by {article.relatedSources.length} sources
      {expanded ? (
        <ChevronUp className="h-3 w-3" />
      ) : (
        <ChevronDown className="h-3 w-3" />
      )}
    </button>
  );
}

function ExpandedSourcesDrawer({ article }: { article: ClusteredArticle }) {
  return (
    <ul className="mt-3 space-y-1.5 border-t border-stone-100 pt-3 dark:border-zinc-800">
      {article.relatedSources.map((src) => (
        <li
          key={src.id}
          className="flex items-start justify-between gap-2 text-xs"
        >
          <a
            href={safeExternalUrl(src.original_url)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="line-clamp-1 font-medium text-stone-700 hover:text-amber-700 hover:underline dark:text-zinc-300 dark:hover:text-amber-400"
          >
            <strong className="text-stone-900 dark:text-zinc-100">
              {src.source_name}:
            </strong>{" "}
            {src.headline}
          </a>
          <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 text-stone-400 dark:text-zinc-500" />
        </li>
      ))}
    </ul>
  );
}

function HeadlineAndSummary({
  article,
  readingMode,
  fontScale,
  hero = false,
}: {
  article: ClusteredArticle;
  readingMode: ReadingLangMode;
  fontScale: FontScale;
  hero?: boolean;
}) {
  const showEn = readingMode === "en" || readingMode === "both";
  const showHi =
    (readingMode === "hi" || readingMode === "both") &&
    Boolean(article.headline_hi || article.summary_hi);

  const fallbackEn = readingMode === "hi" && !showHi;

  return (
    <div className="space-y-2">
      {(showEn || fallbackEn) && (
        <h3
          className={`font-serif font-bold leading-snug text-stone-900 transition-colors group-hover:text-amber-700 dark:text-zinc-50 dark:group-hover:text-amber-400 ${
            hero ? "text-xl sm:text-2xl lg:text-[1.75rem]" : "line-clamp-2 text-[1.05rem]"
          }`}
        >
          {article.headline}
        </h3>
      )}
      {showHi && article.headline_hi && (
        <h3
          className={`font-bold leading-relaxed text-stone-900 transition-colors group-hover:text-amber-700 dark:text-zinc-50 dark:group-hover:text-amber-400 ${
            readingMode === "both"
              ? "text-sm text-stone-700 dark:text-zinc-300"
              : hero
                ? "text-xl sm:text-2xl"
                : "line-clamp-2 text-base"
          }`}
        >
          {article.headline_hi}
        </h3>
      )}

      {(showEn || fallbackEn) && (
        <p
          className={`leading-relaxed text-stone-600 dark:text-zinc-400 ${SUMMARY_SIZE_CLASS[fontScale]} ${
            hero ? "line-clamp-3" : "line-clamp-2"
          }`}
        >
          {article.summary}
        </p>
      )}
      {showHi && article.summary_hi && (
        <p
          className={`leading-relaxed text-stone-600 dark:text-zinc-400 ${SUMMARY_SIZE_CLASS[fontScale]} ${
            hero ? "line-clamp-3" : "line-clamp-2"
          }`}
        >
          {article.summary_hi}
        </p>
      )}
    </div>
  );
}

function BentoCardImage({
  article,
  aspectClass,
}: {
  article: ClusteredArticle;
  aspectClass: string;
}) {
  const [failed, setFailed] = useState(false);
  const showImg = Boolean(article.image_url) && !failed;

  return (
    <div
      className={`relative w-full overflow-hidden bg-stone-100 dark:bg-zinc-800 ${aspectClass}`}
    >
      {showImg ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={article.image_url ?? undefined}
          alt={article.headline}
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
      ) : (
        <EditorialFallback district={article.district} />
      )}
    </div>
  );
}

interface EditorialBentoGridProps {
  articles: ClusteredArticle[];
  readingMode: ReadingLangMode;
  fontScale: FontScale;
}

export function EditorialBentoGrid({
  articles,
  readingMode,
  fontScale,
}: EditorialBentoGridProps) {
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());

  if (articles.length === 0) return null;

  const toggleExpanded = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const hero = articles[0];
  const rail = articles.slice(1, 3);
  const grid = articles.slice(3);

  const renderCardLink = (
    article: ClusteredArticle,
    children: React.ReactNode,
    className: string
  ) => {
    const href = getArticleHref(article);
    const isInternal = href.startsWith("/");
    return isInternal ? (
      <Link href={href} className={className}>
        {children}
      </Link>
    ) : (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
      >
        {children}
      </a>
    );
  };

  return (
    <div className="space-y-8">
      {/* Top Bento Row: Hero 2/3 + Stacked Rail 1/3 */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Hero Slot */}
        <article className="group flex flex-col overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-sm transition-shadow hover:shadow-md dark:border-zinc-800/80 dark:bg-zinc-900 lg:col-span-2">
          {renderCardLink(
            hero,
            <>
              <BentoCardImage article={hero} aspectClass="aspect-[16/9]" />
              <div className="flex flex-1 flex-col p-5 sm:p-6">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <CategoryEyebrow
                    category={hero.category}
                    district={hero.district}
                  />
                  <div className="flex items-center gap-2">
                    <ImportanceBadge tier={hero.importance_tier} />
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 dark:text-zinc-400">
                      <Clock className="h-3 w-3" />
                      {estimateReadMinutes(`${hero.headline} ${hero.summary}`)}
                    </span>
                  </div>
                </div>

                <HeadlineAndSummary
                  article={hero}
                  readingMode={readingMode}
                  fontScale={fontScale}
                  hero
                />
              </div>
            </>,
            "flex flex-1 flex-col"
          )}

          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 px-5 py-3 text-xs text-stone-500 dark:border-zinc-800 dark:text-zinc-400 sm:px-6">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-stone-800 dark:text-zinc-200">
                {hero.source_name}
              </span>
              <span>·</span>
              <span>{formatRelativeTime(hero.published_at)}</span>
            </div>
            <MultiSourceBadge
              article={hero}
              expanded={expandedKeys.has(hero.clusterKey)}
              onToggle={() => toggleExpanded(hero.clusterKey)}
            />
          </div>
          {expandedKeys.has(hero.clusterKey) && (
            <div className="px-5 pb-4 sm:px-6">
              <ExpandedSourcesDrawer article={hero} />
            </div>
          )}
        </article>

        {/* Stacked Lead Rail */}
        {rail.length > 0 && (
          <div className="flex flex-col gap-5">
            {rail.map((item) => (
              <article
                key={item.clusterKey}
                className="group flex flex-1 flex-col overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-sm transition-shadow hover:shadow-md dark:border-zinc-800/80 dark:bg-zinc-900"
              >
                {renderCardLink(
                  item,
                  <>
                    <BentoCardImage article={item} aspectClass="aspect-[16/9]" />
                    <div className="flex flex-1 flex-col p-4">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <CategoryEyebrow
                          category={item.category}
                          district={item.district}
                        />
                        <span className="text-[11px] text-stone-500 dark:text-zinc-400">
                          {formatRelativeTime(item.published_at)}
                        </span>
                      </div>
                      <HeadlineAndSummary
                        article={item}
                        readingMode={readingMode}
                        fontScale={fontScale}
                      />
                    </div>
                  </>,
                  "flex flex-1 flex-col"
                )}
                {item.relatedSources.length > 1 && (
                  <div className="border-t border-stone-100 px-4 py-2.5 dark:border-zinc-800">
                    <MultiSourceBadge
                      article={item}
                      expanded={expandedKeys.has(item.clusterKey)}
                      onToggle={() => toggleExpanded(item.clusterKey)}
                    />
                    {expandedKeys.has(item.clusterKey) && (
                      <ExpandedSourcesDrawer article={item} />
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Regional Bento Grid (3-col desktop / 1-col mobile) */}
      {grid.length > 0 && (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {grid.map((item) => (
            <article
              key={item.clusterKey}
              className="group flex flex-col overflow-hidden rounded-xl border border-stone-200/80 bg-white transition-all hover:-translate-y-0.5 hover:border-stone-300 hover:shadow-md dark:border-zinc-800/80 dark:bg-zinc-900/90 dark:hover:border-zinc-700"
            >
              {renderCardLink(
                item,
                <>
                  <BentoCardImage article={item} aspectClass="aspect-[16/10]" />
                  <div className="flex flex-1 flex-col p-4">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <CategoryEyebrow
                        category={item.category}
                        district={item.district}
                      />
                      <ImportanceBadge tier={item.importance_tier} />
                    </div>
                    <HeadlineAndSummary
                      article={item}
                      readingMode={readingMode}
                      fontScale={fontScale}
                    />
                  </div>
                </>,
                "flex flex-1 flex-col"
              )}
              <div className="mt-auto border-t border-stone-100 px-4 py-2.5 dark:border-zinc-800">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-zinc-400">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate font-semibold text-stone-700 dark:text-zinc-300">
                      {item.source_name}
                    </span>
                    <span>·</span>
                    <span className="shrink-0">
                      {formatRelativeTime(item.published_at)}
                    </span>
                  </div>
                  <MultiSourceBadge
                    article={item}
                    expanded={expandedKeys.has(item.clusterKey)}
                    onToggle={() => toggleExpanded(item.clusterKey)}
                  />
                </div>
                {expandedKeys.has(item.clusterKey) && (
                  <ExpandedSourcesDrawer article={item} />
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
