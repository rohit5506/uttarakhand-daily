"use client";

import { AlertTriangle, ArrowRight, Info, Siren, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import type { BreakingBannerConfig } from "@/lib/breaking-banner";
import type { Lang } from "@/lib/types";

const SEVERITY_STYLES = {
  info: "border-teal-200 bg-teal-50 text-teal-950 dark:border-teal-900/60 dark:bg-teal-950/50 dark:text-teal-100",
  warning:
    "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-100",
  urgent:
    "border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-100",
};

export function BreakingBannerClient({ data }: { data: BreakingBannerConfig }) {
  const [lang, setLang] = useState<Lang>("en");
  const [dismissed, setDismissed] = useState(false);

  const dismissKey = `uk_banner_dismissed_${data.updated_at}`;

  useEffect(() => {
    try {
      const storedLang = localStorage.getItem("uk_lang");
      if (storedLang === "hi" || storedLang === "en") setLang(storedLang);
      if (sessionStorage.getItem(dismissKey) === "1") {
        setDismissed(true);
      } else {
        setDismissed(false);
      }
    } catch {
      // Ignore storage errors
    }

    const onLangEvent = (e: Event) => {
      const next = (e as CustomEvent<Lang>).detail;
      if (next === "en" || next === "hi") setLang(next);
    };
    window.addEventListener("uk_lang_change", onLangEvent);
    return () => window.removeEventListener("uk_lang_change", onLangEvent);
  }, [dismissKey]);

  if (!data.enabled || dismissed) return null;

  if (data.expires_at) {
    const expMs = new Date(data.expires_at).getTime();
    if (!Number.isNaN(expMs) && expMs <= Date.now()) {
      return null;
    }
  }

  const message =
    lang === "hi"
      ? data.message_hi || data.message_en
      : data.message_en || data.message_hi;

  if (!message) return null;

  const Icon =
    data.severity === "urgent"
      ? Siren
      : data.severity === "warning"
      ? AlertTriangle
      : Info;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(dismissKey, "1");
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <div
      role="region"
      aria-label="Breaking announcement"
      className={`border-b ${SEVERITY_STYLES[data.severity]}`}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2 text-xs font-medium sm:px-6 sm:text-sm lg:px-8">
        <div className="flex min-w-0 items-center gap-2">
          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="truncate sm:whitespace-normal">{message}</p>
          {data.link_url &&
            (data.link_url.startsWith("/") ? (
              <Link
                href={data.link_url}
                className="inline-flex shrink-0 items-center gap-1 font-semibold underline underline-offset-2"
              >
                Read more
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <a
                href={data.link_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1 font-semibold underline underline-offset-2"
              >
                Read more
                <ArrowRight className="h-3.5 w-3.5" />
              </a>
            ))}
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss announcement"
          className="shrink-0 rounded-full p-1 opacity-75 transition-opacity hover:opacity-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
