"use client";

import { Check, Copy, Send, Share2 } from "lucide-react";
import { useEffect, useState } from "react";

import { captureEvent } from "@/lib/analytics";
import { AudioBriefPlayer } from "./AudioBriefPlayer";
import type { FontScale, ReadingLangMode } from "./EditorialBentoGrid";

const READING_MODE_KEY = "shikharsetu_reading_mode";
const FONT_SCALE_KEY = "shikharsetu_font_scale";

const FONT_SIZE_CLASS: Record<FontScale, string> = {
  sm: "text-sm",
  base: "text-base",
  lg: "text-[17.5px]",
};

interface NewsStoryReaderProps {
  headline: string;
  headlineHi?: string | null;
  summary: string;
  summaryHi?: string | null;
  district: string;
  category: string;
  pageUrl: string;
}

export function NewsStoryReader({
  headline,
  headlineHi,
  summary,
  summaryHi,
  district,
  category,
  pageUrl,
}: NewsStoryReaderProps) {
  const [readingMode, setReadingMode] = useState<ReadingLangMode>("en");
  const [fontScale, setFontScale] = useState<FontScale>("base");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    captureEvent("news_story_viewed", { district, category });

    try {
      const savedMode = window.localStorage.getItem(READING_MODE_KEY);
      if (savedMode === "en" || savedMode === "hi" || savedMode === "both") {
        setReadingMode(savedMode);
      }
      const savedScale = window.localStorage.getItem(FONT_SCALE_KEY);
      if (savedScale === "sm" || savedScale === "base" || savedScale === "lg") {
        setFontScale(savedScale);
      }
    } catch {
      // Ignore storage errors
    }
  }, [district, category]);

  const changeMode = (mode: ReadingLangMode) => {
    setReadingMode(mode);
    try {
      window.localStorage.setItem(READING_MODE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  };

  const stepFont = (dir: -1 | 1) => {
    const order: FontScale[] = ["sm", "base", "lg"];
    const idx = order.indexOf(fontScale);
    const next = order[Math.max(0, Math.min(order.length - 1, idx + dir))];
    setFontScale(next);
    try {
      window.localStorage.setItem(FONT_SCALE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  const hasHindi = Boolean(headlineHi || summaryHi);
  const showEn = readingMode === "en" || readingMode === "both" || !hasHindi;
  const showHi =
    (readingMode === "hi" || readingMode === "both") && hasHindi;

  const shareText = `${headline}\n\n${summary}\n\nRead on ShikharSetu: ${pageUrl}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
  const telegramUrl = `https://t.me/share/url?url=${encodeURIComponent(pageUrl)}&text=${encodeURIComponent(headline)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(pageUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="space-y-5">
      {/* Reading Comfort Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-stone-200/80 bg-stone-50/70 px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-950/50">
        <div
          role="group"
          aria-label="Reading language"
          className="inline-flex items-center rounded-full border border-stone-200 bg-white p-0.5 text-xs font-semibold dark:border-zinc-700 dark:bg-zinc-900"
        >
          {(
            [
              { id: "en", label: "EN" },
              { id: "hi", label: "हिंदी" },
              { id: "both", label: "Both" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={opt.id !== "en" && !hasHindi}
              onClick={() => changeMode(opt.id)}
              className={`rounded-full px-2.5 py-1 transition-colors disabled:opacity-40 ${
                readingMode === opt.id
                  ? "bg-zinc-900 text-stone-50 dark:bg-amber-500 dark:text-zinc-950"
                  : "text-stone-600 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => stepFont(-1)}
            disabled={fontScale === "sm"}
            aria-label="Decrease font size"
            className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs font-bold text-stone-700 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
          >
            A-
          </button>
          <button
            type="button"
            onClick={() => stepFont(1)}
            disabled={fontScale === "lg"}
            aria-label="Increase font size"
            className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs font-bold text-stone-700 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
          >
            A+
          </button>
        </div>
      </div>

      {/* Inline Audio Player */}
      <AudioBriefPlayer
        itemsEn={[headline, summary]}
        itemsHi={
          hasHindi
            ? [headlineHi || "", summaryHi || ""].filter(Boolean)
            : []
        }
        initialLang={readingMode === "hi" && hasHindi ? "hi" : "en"}
        label="Listen to Summary"
        compact
      />

      {/* Bilingual Body */}
      <div className="space-y-4">
        {showEn && (
          <div className="space-y-2">
            {readingMode === "both" && hasHindi && (
              <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 dark:text-zinc-500">
                English
              </span>
            )}
            <p
              className={`leading-relaxed text-stone-700 dark:text-zinc-200 ${FONT_SIZE_CLASS[fontScale]}`}
            >
              {summary}
            </p>
          </div>
        )}

        {showHi && (
          <div
            className={`space-y-2 ${
              readingMode === "both"
                ? "border-t border-stone-100 pt-4 dark:border-zinc-800"
                : ""
            }`}
          >
            {readingMode === "both" && (
              <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 dark:text-zinc-500">
                हिंदी
              </span>
            )}
            {headlineHi && readingMode === "both" && (
              <p className="font-bold leading-relaxed text-stone-900 dark:text-zinc-50">
                {headlineHi}
              </p>
            )}
            {summaryHi && (
              <p
                className={`leading-relaxed text-stone-700 dark:text-zinc-200 ${FONT_SIZE_CLASS[fontScale]}`}
              >
                {summaryHi}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Share Row */}
      <div className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-4 dark:border-zinc-800">
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() =>
            captureEvent("news_whatsapp_shared", { district, category })
          }
          className="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-600"
        >
          <Share2 className="h-3.5 w-3.5" />
          Share on WhatsApp
        </a>
        <a
          href={telegramUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-full bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-500"
        >
          <Send className="h-3.5 w-3.5" />
          Telegram
        </a>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-4 py-2 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Copy Link
            </>
          )}
        </button>
      </div>
    </div>
  );
}
