"use client";

import { AlertCircle, ChevronDown, ChevronUp, Newspaper, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import type {
  Article,
  ArticlesApiResponse,
  CategoryFilter,
  DailyBrief,
  Lang,
} from "@/lib/types";
import { ArticleGrid, FeedSkeleton } from "./ArticleGrid";
import { ArticleModal } from "./ArticleModal";
import { CategoryPills } from "./CategoryPills";
import { DailyBriefCard } from "./DailyBriefCard";
import { HeroCard } from "./HeroCard";
import { Navbar } from "./Navbar";

const HOME_GRID_PREVIEW_COUNT = 6;

export function NewsFeed() {
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>("All");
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
  const [selectedArticle, setSelectedArticle] = useState<Article | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchArticles = useCallback(
    async (category: CategoryFilter, query: string, signal?: AbortSignal) => {
      setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams();
        if (category !== "All") params.set("category", category);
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
        if (category === "All" && !query) {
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
    if (stored === "hi" || stored === "en") setLang(stored);
  }, []);

  const handleLangChange = (next: Lang) => {
    setLang(next);
    if (typeof window !== "undefined") localStorage.setItem("uk_lang", next);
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
    const controller = new AbortController();
    fetchArticles(activeCategory, debouncedQuery, controller.signal);
    return () => controller.abort();
  }, [activeCategory, debouncedQuery, fetchArticles]);

  const handleCategoryChange = (category: CategoryFilter) => {
    setActiveCategory(category);
    setShowAllOnHome(false);
  };

  // Pick the first article with a thumbnail for the Featured Hero slot so the
  // top of the homepage always looks crisp and editorial.
  const { heroArticle, gridArticles, hiddenCount } = useMemo(() => {
    if (articles.length === 0) {
      return { heroArticle: null, gridArticles: [], hiddenCount: 0 };
    }

    // Prefer a developing or major story with a real image for the Hero slot.
    const isRealImage = (url: string | null) =>
      Boolean(url) && !url!.startsWith("/fallbacks/");
    const priorityHeroIdx = articles.findIndex(
      (a) =>
        (a.importance_tier === "developing" || a.importance_tier === "major") &&
        isRealImage(a.image_url)
    );
    const anyRealImageIdx = articles.findIndex((a) => isRealImage(a.image_url));
    const chosenHeroIdx =
      priorityHeroIdx >= 0
        ? priorityHeroIdx
        : anyRealImageIdx >= 0
          ? anyRealImageIdx
          : 0;
    const hero = articles[chosenHeroIdx];
    const rest = articles.filter((_, idx) => idx !== chosenHeroIdx);

    const shouldTrimHome =
      activeCategory === "All" && !debouncedQuery && !showAllOnHome;
    const visibleGrid = shouldTrimHome
      ? rest.slice(0, HOME_GRID_PREVIEW_COUNT)
      : rest;

    return {
      heroArticle: hero,
      gridArticles: visibleGrid,
      hiddenCount: rest.length - visibleGrid.length,
    };
  }, [articles, activeCategory, debouncedQuery, showAllOnHome]);

  return (
    <div className="flex min-h-screen flex-col bg-stone-50 text-stone-900 dark:bg-zinc-950 dark:text-zinc-100">
      <Navbar
        searchQuery={searchInput}
        onSearchChange={setSearchInput}
        lang={lang}
        onLangChange={handleLangChange}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {activeCategory === "All" && !debouncedQuery && (
          <DailyBriefCard brief={brief} lang={lang} />
        )}

        <div className="mb-8 flex flex-col gap-3 border-b border-stone-200/80 pb-4 dark:border-zinc-800/80 sm:flex-row sm:items-center sm:justify-between">
          <CategoryPills
            activeCategory={activeCategory}
            onSelect={handleCategoryChange}
            counts={allArticlesCountByCategory}
          />
          {!loading && !error && debouncedQuery && (
            <p className="shrink-0 text-xs font-medium text-stone-500 dark:text-zinc-400">
              {articles.length}{" "}
              {articles.length === 1 ? "result" : "results"} for &ldquo;
              {debouncedQuery}&rdquo;
            </p>
          )}
        </div>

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
              onClick={() => fetchArticles(activeCategory, debouncedQuery)}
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
                ? `No Uttarakhand Daily articles matched "${debouncedQuery}". Try another keyword or category.`
                : "No articles are available in this category yet. Check back after the next ingestion run."}
            </p>
          </div>
        )}

        {!loading && !error && heroArticle && (
          <div className="space-y-10">
            <HeroCard
              article={heroArticle}
              onSelect={setSelectedArticle}
              lang={lang}
            />
            <ArticleGrid
              articles={gridArticles}
              onSelectArticle={setSelectedArticle}
              lang={lang}
            />

            {activeCategory === "All" && !debouncedQuery && articles.length > HOME_GRID_PREVIEW_COUNT + 1 && (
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
      </main>

      <footer className="mt-16 border-t border-stone-200/80 py-8 text-center text-xs text-stone-500 dark:border-zinc-800/80 dark:text-zinc-500">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          Uttarakhand Daily · Curated English &amp; Hindi news across all 13
          districts.
        </div>
      </footer>

      <ArticleModal
        article={selectedArticle}
        onClose={() => setSelectedArticle(null)}
        lang={lang}
      />
    </div>
  );
}
