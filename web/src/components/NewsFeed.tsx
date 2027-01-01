"use client";

import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  MapPin,
  Newspaper,
  RefreshCw,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import { captureEvent } from "@/lib/analytics";
import { groupArticlesByCluster } from "@/lib/news-utils";

import type {
  Article,
  ArticlesApiResponse,
  CategoryFilter,
  DailyBrief,
  Lang,
} from "@/lib/types";
import { FeedSkeleton } from "./ArticleGrid";
import { SubscribeCard } from "./SubscribeCard";
import { CategoryPills } from "./CategoryPills";
import { DailyBriefCard } from "./DailyBriefCard";
import {
  EditorialBentoGrid,
  type FontScale,
  type ReadingLangMode,
} from "./EditorialBentoGrid";
import { Navbar } from "./Navbar";
import { UttarakhandMap } from "./UttarakhandMap";
import { WeatherStrip } from "./WeatherStrip";

const HOME_GRID_PREVIEW_COUNT = 9;
const READING_MODE_KEY = "shikharsetu_reading_mode";
const FONT_SCALE_KEY = "shikharsetu_font_scale";

export function NewsFeed({ banner }: { banner?: ReactNode } = {}) {
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>("All");
  const [selectedDistrict, setSelectedDistrict] = useState<string | null>(null);
  const [districtCounts, setDistrictCounts] = useState<Record<string, number>>({});
  const [showMapSection, setShowMapSection] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [lang, setLang] = useState<Lang>("en");
  const [brief, setBrief] = useState<DailyBrief | null>(null);
  const [articles, setArticles] = useState<Article[]>([]);
  const [allArticlesCountByCategory, setAllArticlesCountByCategory] = useState<
    Partial<Record<CategoryFilter, number>>
  >({});
  const [showAllOnHome, setShowAllOnHome] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [readingMode, setReadingMode] = useState<ReadingLangMode>("en");
  const [fontScale, setFontScale] = useState<FontScale>("base");

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchArticles = useCallback(
    async (
      category: CategoryFilter,
      query: string,
      district: string | null,
      signal?: AbortSignal
    ) => {
      setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams();
        if (district) {
          params.set("district", district);
        } else if (category !== "All") {
          params.set("category", category);
        }
        if (query) params.set("q", query);

        const url = `/api/articles${params.toString() ? `?${params.toString()}` : ""}`;
        const response = await fetch(url, { signal });

        if (!response.ok) {
          throw new Error("Unable to fetch latest Uttarakhand news.");
        }

        const data = (await response.json()) as ArticlesApiResponse;
        const fetched = data.articles ?? [];
        setArticles(fetched);

        // Record category counts whenever loading the full unfiltered feed
        if (category === "All" && !query && !district) {
          const counts: Partial<Record<CategoryFilter, number>> = {
            All: fetched.length,
            "Haldwani Local": fetched.filter((i) => Boolean(i.is_local_haldwani)).length,
          };
          for (const item of fetched) {
            counts[item.category] = (counts[item.category] ?? 0) + 1;
          }
          setAllArticlesCountByCategory(counts);
        }
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setError(
          err instanceof Error
            ? err.message
            : "Something went wrong while loading the news feed."
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    const stored = typeof window !== "undefined" ? localStorage.getItem("uk_lang") : null;
    if (stored === "hi" || stored === "en") {
      setLang(stored);
      setReadingMode(stored);
    }
    const storedMode =
      typeof window !== "undefined" ? localStorage.getItem(READING_MODE_KEY) : null;
    if (storedMode === "en" || storedMode === "hi" || storedMode === "both") {
      setReadingMode(storedMode);
    }
    const storedScale =
      typeof window !== "undefined" ? localStorage.getItem(FONT_SCALE_KEY) : null;
    if (storedScale === "sm" || storedScale === "base" || storedScale === "lg") {
      setFontScale(storedScale);
    }
  }, []);

  const handleLangChange = (next: Lang) => {
    setLang(next);
    setReadingMode(next);
    if (typeof window !== "undefined") {
      localStorage.setItem("uk_lang", next);
      localStorage.setItem(READING_MODE_KEY, next);
      window.dispatchEvent(new CustomEvent("uk_lang_change", { detail: next }));
    }
    captureEvent("language_toggled", { language: next });
  };

  const handleReadingModeChange = (mode: ReadingLangMode) => {
    setReadingMode(mode);
    if (typeof window !== "undefined") {
      localStorage.setItem(READING_MODE_KEY, mode);
    }
  };

  const handleFontScaleStep = (dir: -1 | 1) => {
    const order: FontScale[] = ["sm", "base", "lg"];
    const next =
      order[Math.max(0, Math.min(order.length - 1, order.indexOf(fontScale) + dir))];
    setFontScale(next);
    if (typeof window !== "undefined") {
      localStorage.setItem(FONT_SCALE_KEY, next);
    }
  };

  useEffect(() => {
    let cancelled = false;
    fetch("/api/brief")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.brief) setBrief(data.brief as DailyBrief);
      })
      .catch(() => {
        // Brief is optional; silently ignore network errors
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/districts")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.counts) {
          setDistrictCounts(data.counts as Record<string, number>);
        }
      })
      .catch(() => {
        // Optional widget; ignore errors
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchArticles(activeCategory, debouncedQuery, selectedDistrict, controller.signal);
    return () => controller.abort();
  }, [activeCategory, debouncedQuery, selectedDistrict, fetchArticles]);

  const handleCategoryChange = (category: CategoryFilter) => {
    setActiveCategory(category);
    setSelectedDistrict(null);
    setShowAllOnHome(false);
  };

  const handleDistrictSelect = (district: string) => {
    setSelectedDistrict((prev) => {
      const next = prev === district ? null : district;
      if (next) captureEvent("district_clicked", { district: next });
      return next;
    });
    setActiveCategory("All");
    setShowAllOnHome(false);
    setShowMapSection(false);
  };

  // Pick the first article with a thumbnail for the Featured Hero slot so the
  // top of the homepage always looks crisp and editorial.
  const { heroArticle, gridArticles, hiddenCount } = useMemo(() => {
    if (articles.length === 0) {
      return { heroArticle: null, gridArticles: [], hiddenCount: 0 };
    }

    const clustered = groupArticlesByCluster(articles);

    const shouldTrimHome =
      activeCategory === "All" &&
      !debouncedQuery &&
      !selectedDistrict &&
      !showAllOnHome;
    const visibleClusters = shouldTrimHome
      ? clustered.slice(0, HOME_GRID_PREVIEW_COUNT)
      : clustered;

    return {
      heroArticle: visibleClusters[0] ?? null,
      gridArticles: visibleClusters,
      hiddenCount: Math.max(0, clustered.length - visibleClusters.length),
    };
  }, [articles, activeCategory, debouncedQuery, selectedDistrict, showAllOnHome]);

  return (
    <div className="flex min-h-screen flex-col bg-stone-50 text-stone-900 dark:bg-zinc-950 dark:text-zinc-100">
      <Navbar
        searchQuery={searchInput}
        onSearchChange={setSearchInput}
        lang={lang}
        onLangChange={handleLangChange}
      />

      {banner}

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <WeatherStrip lang={lang} />

        {activeCategory === "All" && !debouncedQuery && !selectedDistrict && (
          <DailyBriefCard brief={brief} lang={lang} />
        )}

        <div
          id="news-feed-section"
          className="mb-4 flex flex-col gap-3 border-b border-stone-200/80 pb-4 dark:border-zinc-800/80 sm:flex-row sm:items-center sm:justify-between"
        >
          <CategoryPills
            activeCategory={activeCategory}
            onSelect={handleCategoryChange}
            counts={allArticlesCountByCategory}
          />
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {/* Slim Reading Comfort Controls */}
            <div
              role="group"
              aria-label="Summary reading mode"
              className="inline-flex items-center rounded-full border border-stone-200 bg-white p-0.5 text-[11px] font-semibold dark:border-zinc-800 dark:bg-zinc-900"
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
                  onClick={() => handleReadingModeChange(opt.id)}
                  className={`rounded-full px-2 py-0.5 transition-colors ${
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
                onClick={() => handleFontScaleStep(-1)}
                disabled={fontScale === "sm"}
                aria-label="Decrease font size"
                className="rounded-lg border border-stone-200 bg-white px-2 py-0.5 text-[11px] font-bold text-stone-700 disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
              >
                A-
              </button>
              <button
                type="button"
                onClick={() => handleFontScaleStep(1)}
                disabled={fontScale === "lg"}
                aria-label="Increase font size"
                className="rounded-lg border border-stone-200 bg-white px-2 py-0.5 text-[11px] font-bold text-stone-700 disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
              >
                A+
              </button>
            </div>
            {!loading && !error && debouncedQuery && (
              <p className="text-xs font-medium text-stone-500 dark:text-zinc-400">
                {articles.length}{" "}
                {articles.length === 1 ? "result" : "results"} for &ldquo;
                {debouncedQuery}&rdquo;
              </p>
            )}
          </div>
        </div>

        {/* Collapsible Explore by District bar in the middle */}
        <section className="mb-6 overflow-hidden rounded-xl border border-stone-200/80 bg-white dark:border-zinc-800/80 dark:bg-zinc-900/80">
          <button
            type="button"
            onClick={() => setShowMapSection((prev) => !prev)}
            aria-expanded={showMapSection}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-stone-50 dark:hover:bg-zinc-800/50"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <MapPin className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
                {lang === "hi" ? "जिले के अनुसार पढ़ें" : "Explore by District"}
              </span>
              <span className="hidden truncate text-xs text-stone-500 dark:text-zinc-400 sm:inline">
                {selectedDistrict
                  ? lang === "hi"
                    ? `· ${selectedDistrict} चुना गया`
                    : `· ${selectedDistrict} selected`
                  : lang === "hi"
                    ? "· उत्तराखंड के 13 जिले"
                    : "· 13 Uttarakhand districts"}
              </span>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {showMapSection
                ? lang === "hi"
                  ? "मैप छुपाएं"
                  : "Hide Map"
                : lang === "hi"
                  ? "मैप खोलें"
                  : "Expand Map"}
              {showMapSection ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </span>
          </button>

          {showMapSection && (
            <div className="border-t border-stone-200/80 p-3 dark:border-zinc-800/80 sm:p-4">
              <UttarakhandMap
                counts={districtCounts}
                selectedDistrict={selectedDistrict}
                onSelectDistrict={handleDistrictSelect}
                lang={lang}
              />
            </div>
          )}
        </section>

        {selectedDistrict && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-4 py-3 text-sm dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <div className="flex items-center gap-2 font-medium text-emerald-900 dark:text-emerald-200">
              <MapPin className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>
                {lang === "hi"
                  ? `${selectedDistrict} की खबरें दिखाई जा रही हैं`
                  : `Showing news for ${selectedDistrict}`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDistrict(null)}
              className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-white px-3 py-1 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 dark:border-emerald-700 dark:bg-zinc-900 dark:text-emerald-300 dark:hover:bg-emerald-900/40"
            >
              <X className="h-3 w-3" />
              {lang === "hi" ? "फ़िल्टर हटाएं" : "Clear Filter"}
            </button>
          </div>
        )}

        {loading && <FeedSkeleton />}

        {!loading && error && (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-red-200 bg-red-50/70 px-6 py-12 text-center dark:border-red-900/60 dark:bg-red-950/30">
            <AlertCircle className="mb-3 h-8 w-8 text-red-600 dark:text-red-400" />
            <h2 className="mb-1 text-base font-semibold text-red-900 dark:text-red-200">
              Could not load feed
            </h2>
            <p className="mb-4 max-w-md text-sm text-red-700 dark:text-red-300">
              {error}
            </p>
            <button
              type="button"
              onClick={() =>
                fetchArticles(activeCategory, debouncedQuery, selectedDistrict)
              }
              className="inline-flex items-center gap-2 rounded-full border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 dark:border-red-800 dark:bg-zinc-900 dark:text-red-300 dark:hover:bg-red-950/50"
            >
              <RefreshCw className="h-4 w-4" />
              Try again
            </button>
          </div>
        )}

        {!loading && !error && articles.length === 0 && (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-stone-200 bg-white px-6 py-16 text-center dark:border-zinc-800 dark:bg-zinc-900">
            <Newspaper className="mb-3 h-10 w-10 text-stone-400 dark:text-zinc-500" />
            <h2 className="mb-1 font-serif text-xl font-bold text-stone-900 dark:text-zinc-100">
              No stories found
            </h2>
            <p className="max-w-md text-sm text-stone-600 dark:text-zinc-400">
              {debouncedQuery
                ? `No ShikharSetu articles matched "${debouncedQuery}". Try another keyword or category.`
                : "No articles are available in this category yet. Check back after the next ingestion run."}
            </p>
          </div>
        )}

        {!loading && !error && heroArticle && (
          <div className="space-y-10">
            <EditorialBentoGrid
              articles={gridArticles}
              readingMode={readingMode}
              fontScale={fontScale}
            />

            {activeCategory === "All" &&
              !debouncedQuery &&
              !selectedDistrict &&
              (hiddenCount > 0 || showAllOnHome) && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAllOnHome((prev) => !prev)}
                    className="inline-flex items-center gap-2 rounded-full border border-stone-300 bg-white px-6 py-2.5 text-sm font-medium text-stone-700 transition-colors hover:border-stone-400 hover:bg-stone-100 hover:text-stone-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-600 dark:hover:bg-zinc-800"
                  >
                    {showAllOnHome ? (
                      <>
                        Show fewer stories
                        <ChevronUp className="h-4 w-4" />
                      </>
                    ) : (
                      <>
                        View {hiddenCount} more stories
                        <ChevronDown className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </div>
              )}
          </div>
        )}

        <SubscribeCard />
      </main>

      <footer className="mt-16 border-t border-stone-200/80 py-8 text-center text-xs text-stone-500 dark:border-zinc-800/80 dark:text-zinc-500">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          ShikharSetu (शिखरसेतु) · Independent Uttarakhand portal for news,
          job alerts, travel &amp; education across all 13 districts.
        </div>
      </footer>
    </div>
  );
}
