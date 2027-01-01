"use client";

import { ChevronDown, ChevronUp, Sparkles } from "lucide-react";
import { useState } from "react";

import type { DailyBrief, Lang } from "@/lib/types";
import { AudioBriefPlayer } from "./AudioBriefPlayer";

interface DailyBriefCardProps {
  brief: DailyBrief | null;
  lang: Lang;
}

export function DailyBriefCard({ brief, lang }: DailyBriefCardProps) {
  const [expanded, setExpanded] = useState(true);

  if (!brief) return null;

  const bullets =
    lang === "hi" && brief.bullets_hi?.length
      ? brief.bullets_hi
      : brief.bullets_en ?? [];

  if (bullets.length === 0) return null;

  const formattedDate = new Date(`${brief.brief_date}T00:00:00`).toLocaleDateString(
    lang === "hi" ? "hi-IN" : "en-IN",
    { day: "numeric", month: "short", year: "numeric" }
  );

  return (
    <section
      aria-label={lang === "hi" ? "60 सेकंड में आज की खबरें" : "Today in 60 Seconds"}
      className="mb-8 overflow-hidden rounded-2xl border border-emerald-200/80 bg-emerald-50/50 dark:border-emerald-900/60 dark:bg-emerald-950/20"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-emerald-100/40 dark:hover:bg-emerald-900/20"
        aria-expanded={expanded}
      >
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-700 text-stone-50 dark:bg-emerald-600 dark:text-zinc-50">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
              {lang === "hi" ? "60 सेकंड में आज" : "Today in 60 Seconds"}
            </h2>
            <p className="text-[11px] font-medium text-stone-500 dark:text-zinc-400">
              {formattedDate} · {bullets.length}{" "}
              {lang === "hi" ? "मुख्य बिंदु" : "key highlights"}
            </p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 text-stone-500 dark:text-zinc-400" />
        ) : (
          <ChevronDown className="h-4 w-4 text-stone-500 dark:text-zinc-400" />
        )}
      </button>

      {expanded && (
        <div className="space-y-3 border-t border-emerald-200/60 px-5 py-4 dark:border-emerald-900/40">
          <AudioBriefPlayer
            itemsEn={brief.bullets_en ?? []}
            itemsHi={brief.bullets_hi ?? []}
            initialLang={lang}
            label={lang === "hi" ? "सुनें · 60 सेकंड" : "Listen · 60 sec"}
            compact
          />
          <ul className="space-y-2 text-sm leading-relaxed text-stone-700 dark:text-zinc-300">
            {bullets.map((bullet, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span
                  className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400"
                  aria-hidden="true"
                />
                <span>{bullet}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
