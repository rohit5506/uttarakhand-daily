"use client";

import {
  ArrowLeft,
  Compass,
  MapPin,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import type { Article, ArticlesApiResponse, Lang } from "@/lib/types";
import { ArticleGrid } from "./ArticleGrid";
import { ArticleModal } from "./ArticleModal";
import { Navbar } from "./Navbar";
import { UttarakhandMap } from "./UttarakhandMap";

const GARHWAL_DISTRICTS = [
  "Chamoli",
  "Dehradun",
  "Haridwar",
  "Pauri Garhwal",
  "Rudraprayag",
  "Tehri Garhwal",
  "Uttarkashi",
] as const;

const KUMAON_DISTRICTS = [
  "Almora",
  "Bageshwar",
  "Champawat",
  "Nainital",
  "Pithoragarh",
  "Udham Singh Nagar",
] as const;

export function DistrictsExplorer() {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [selectedDistrict, setSelectedDistrict] = useState<string | null>(null);
  const [articles, setArticles] = useState<Article[]>([]);
  const [loadingCounts, setLoadingCounts] = useState(true);
  const [loadingArticles, setLoadingArticles] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [lang, setLang] = useState<Lang>("en");
  const [selectedArticle, setSelectedArticle] = useState<Article | null>(null);

  useEffect(() => {
    const stored = typeof window !== "undefined" ? localStorage.getItem("uk_lang") : null;
    if (stored === "hi" || stored === "en") setLang(stored);
  }, []);

  const handleLangChange = (next: Lang) => {
    setLang(next);
    if (typeof window !== "undefined") localStorage.setItem("uk_lang", next);
  };

  useEffect(() => {
    fetch("/api/districts")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.counts) setCounts(data.counts as Record<string, number>);
      })
      .finally(() => setLoadingCounts(false));
  }, []);

  const loadDistrictArticles = useCallback(async (district: string) => {
    setSelectedDistrict(district);
    setLoadingArticles(true);
    try {
      const res = await fetch(
        `/api/articles?district=${encodeURIComponent(district)}`
      );
      if (res.ok) {
        const data = (await res.json()) as ArticlesApiResponse;
        setArticles(data.articles ?? []);
      }
    } finally {
      setLoadingArticles(false);
    }
  }, []);

  const renderDivision = (title: string, districts: readonly string[]) => {
    const q = searchInput.trim().toLowerCase();
    const filtered = q
      ? districts.filter((d) => d.toLowerCase().includes(q))
      : districts;

    if (filtered.length === 0) return null;

    return (
      <section className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-stone-500 dark:text-zinc-400">
          {title}
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((district) => {
            const count = counts[district] ?? 0;
            const isSelected = selectedDistrict === district;
            return (
              <button
                key={district}
                type="button"
                onClick={() => loadDistrictArticles(district)}
                className={`group flex items-center justify-between rounded-xl border p-4 text-left transition-all duration-150 ${
                  isSelected
                    ? "border-emerald-600 bg-emerald-50 shadow-sm dark:border-emerald-500 dark:bg-emerald-950/40"
                    : "border-stone-200/80 bg-white hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-sm dark:border-zinc-800/80 dark:bg-zinc-900 dark:hover:border-emerald-700"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                      count > 0
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300"
                        : "bg-stone-100 text-stone-500 dark:bg-zinc-800 dark:text-zinc-400"
                    }`}
                  >
                    <MapPin className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="font-serif text-base font-bold text-stone-900 dark:text-zinc-50">
                      {district}
                    </div>
                    <div className="text-xs text-stone-500 dark:text-zinc-400">
                      {loadingCounts
                        ? "Loading..."
                        : `${count} ${count === 1 ? "active story" : "active stories"}`}
                    </div>
                  </div>
                </div>
                <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-stone-700 dark:bg-zinc-800 dark:text-zinc-300">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div className="flex min-h-screen flex-col bg-stone-50 text-stone-900 dark:bg-zinc-950 dark:text-zinc-100">
      <Navbar
        searchQuery={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Filter 13 districts..."
        lang={lang}
        onLangChange={handleLangChange}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-2">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-emerald-700 dark:text-emerald-400">
            <Compass className="h-3.5 w-3.5" />
            13 Official Districts
          </div>
          <h2 className="font-serif text-2xl font-bold tracking-tight text-stone-900 dark:text-zinc-50 sm:text-3xl">
            {lang === "hi"
              ? "उत्तराखंड जिला समाचार"
              : "Explore News by District"}
          </h2>
          <p className="text-sm text-stone-600 dark:text-zinc-400">
            {lang === "hi"
              ? "गढ़वाल और कुमाऊं के किसी भी जिले को चुनकर ताज़ा खबरें देखें।"
              : "Browse live Uttarakhand Daily coverage across Garhwal and Kumaon divisions."}
          </p>
        </div>

        <div className="mb-8">
          <UttarakhandMap
            counts={counts}
            selectedDistrict={selectedDistrict}
            onSelectDistrict={loadDistrictArticles}
            lang={lang}
          />
        </div>

        <div className="space-y-8">
          {renderDivision(
            lang === "hi" ? "कुमाऊं मंडल (Kumaon)" : "Kumaon Division",
            KUMAON_DISTRICTS
          )}
          {renderDivision(
            lang === "hi" ? "गढ़वाल मंडल (Garhwal)" : "Garhwal Division",
            GARHWAL_DISTRICTS
          )}
        </div>

        {selectedDistrict && (
          <section className="mt-12 border-t border-stone-200 pt-8 dark:border-zinc-800">
            <div className="mb-6 flex items-center justify-between gap-4">
              <div>
                <h3 className="font-serif text-2xl font-bold text-stone-900 dark:text-zinc-50">
                  {selectedDistrict}
                </h3>
                <p className="text-xs text-stone-500 dark:text-zinc-400">
                  {loadingArticles
                    ? "Loading stories..."
                    : `${articles.length} ${articles.length === 1 ? "story" : "stories"}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedDistrict(null);
                  setArticles([]);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Clear selection
              </button>
            </div>

            {!loadingArticles && articles.length === 0 ? (
              <div className="rounded-2xl border border-stone-200 bg-white px-6 py-12 text-center text-sm text-stone-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                No active stories currently tagged under {selectedDistrict}.
              </div>
            ) : (
              <ArticleGrid
                articles={articles}
                onSelectArticle={setSelectedArticle}
                lang={lang}
              />
            )}
          </section>
        )}
      </main>

      <footer className="mt-16 border-t border-stone-200/80 py-8 text-center text-xs text-stone-500 dark:border-zinc-800/80 dark:text-zinc-500">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          Uttarakhand Daily · All 13 districts across Garhwal &amp; Kumaon.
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
