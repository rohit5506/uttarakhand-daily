"use client";

import {
  Calendar,
  ExternalLink,
  Languages,
  MapPin,
  Mountain,
  X,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import {
  formatRelativeTime,
  safeExternalUrl,
  type Article,
  type Lang,
} from "@/lib/types";
import { CategoryBadge } from "./CategoryBadge";

interface ArticleModalProps {
  article: Article | null;
  onClose: () => void;
  lang?: Lang;
}

function formatPublishedIST(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";

  const formatted = date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });

  return `${formatted} IST`;
}

export function ArticleModal({
  article,
  onClose,
  lang = "en",
}: ArticleModalProps) {
  const [imageError, setImageError] = useState(false);
  const titleId = useId();
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setImageError(false);
  }, [article?.id, article?.image_url]);

  useEffect(() => {
    if (!article) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [article, onClose]);

  if (!article) return null;

  const showImage = Boolean(article.image_url) && !imageError;
  const formattedDate = formatPublishedIST(article.published_at);
  const relativeTime = formatRelativeTime(article.published_at);
  const displayHeadline =
    lang === "hi" && article.headline_hi ? article.headline_hi : article.headline;
  const displaySummary =
    lang === "hi" && article.summary_hi ? article.summary_hi : article.summary;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-4 backdrop-blur-sm dark:bg-black/75 sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        className="relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          ref={closeButtonRef}
          type="button"
          onClick={onClose}
          aria-label="Close article"
          className="absolute right-3 top-3 z-10 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-stone-950/60 text-white backdrop-blur-md transition-colors hover:bg-stone-950/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 dark:border-zinc-700/60 dark:bg-zinc-950/75 dark:text-zinc-100 dark:hover:bg-zinc-900"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="overflow-y-auto">
          <div className="relative aspect-[16/9] w-full overflow-hidden bg-stone-200 dark:bg-zinc-800">
            {showImage ? (
              <img
                src={article.image_url ?? undefined}
                alt={article.headline}
                onError={() => setImageError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-emerald-900/10 via-stone-200 to-stone-300 text-stone-500 dark:from-emerald-950/60 dark:via-zinc-800 dark:to-zinc-900 dark:text-zinc-500">
                <Mountain className="h-12 w-12 opacity-60" />
                <span className="text-xs font-medium uppercase tracking-widest">
                  ShikharSetu · शिखरसेतु
                </span>
              </div>
            )}
          </div>

          <div className="space-y-5 p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <CategoryBadge category={article.category} />
              <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-600 dark:bg-zinc-800 dark:text-zinc-300">
                <MapPin className="h-3 w-3" />
                {article.district}
              </span>
              {article.original_language === "hi" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                  <Languages className="h-3 w-3" />
                  Translated from Hindi
                </span>
              )}
            </div>

            <h2
              id={titleId}
              className="font-serif text-2xl font-bold leading-snug tracking-tight text-stone-900 dark:text-zinc-50 sm:text-3xl"
            >
              {displayHeadline}
            </h2>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-y border-stone-100 py-3 text-xs text-stone-500 dark:border-zinc-800 dark:text-zinc-400">
              <span className="font-semibold text-stone-800 dark:text-zinc-200">
                {article.source_name}
              </span>
              {formattedDate && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3 w-3" />
                    {formattedDate}
                  </span>
                </>
              )}
              {relativeTime && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{relativeTime}</span>
                </>
              )}
            </div>

            <p className="text-base leading-relaxed text-stone-700 dark:text-zinc-300">
              {displaySummary}
            </p>

            <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
              <a
                href={safeExternalUrl(article.original_url)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 dark:bg-emerald-600 dark:hover:bg-emerald-500 dark:focus-visible:ring-emerald-400 dark:focus-visible:ring-offset-zinc-900"
              >
                <span>Read full article on {article.source_name}</span>
                <ExternalLink className="h-4 w-4 shrink-0" />
              </a>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex cursor-pointer items-center justify-center rounded-full border border-stone-200 bg-white px-4 py-2.5 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
