"use client";

import { AlertCircle, BriefcaseBusiness, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import type { GovtJob, JobFilter, JobsApiResponse } from "@/lib/types";
import { JobCard } from "./JobCard";
import { JobFilterPills } from "./JobFilterPills";
import { Navbar } from "./Navbar";
import { OfficialPortalsBar } from "./OfficialPortalsBar";

function JobsSkeleton() {
  return (
    <div
      className="grid grid-cols-1 gap-5 md:grid-cols-2"
      aria-label="Loading government job updates"
    >
      {[0, 1, 2, 3].map((item) => (
        <div
          key={item}
          className="space-y-4 rounded-xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div className="flex gap-2">
            <div className="h-5 w-20 animate-pulse rounded-full bg-stone-200 dark:bg-zinc-800" />
            <div className="h-5 w-24 animate-pulse rounded-full bg-stone-200 dark:bg-zinc-800" />
          </div>
          <div className="h-6 w-4/5 animate-pulse rounded bg-stone-200 dark:bg-zinc-800" />
          <div className="space-y-2">
            <div className="h-4 w-full animate-pulse rounded bg-stone-200 dark:bg-zinc-800" />
            <div className="h-4 w-3/4 animate-pulse rounded bg-stone-200 dark:bg-zinc-800" />
          </div>
          <div className="h-14 w-full animate-pulse rounded-lg bg-stone-100 dark:bg-zinc-800/60" />
        </div>
      ))}
    </div>
  );
}

export function JobsFeed() {
  const [activeType, setActiveType] = useState<JobFilter>("All");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [jobs, setJobs] = useState<GovtJob[]>([]);
  const [countsByType, setCountsByType] = useState<
    Partial<Record<JobFilter, number>>
  >({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchJobs = useCallback(
    async (type: JobFilter, query: string, signal?: AbortSignal) => {
      setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams();
        if (type !== "All") params.set("type", type);
        if (query) params.set("q", query);

        const url = `/api/jobs${params.toString() ? `?${params.toString()}` : ""}`;
        const response = await fetch(url, { signal });

        if (!response.ok) {
          throw new Error("Unable to fetch government job updates.");
        }

        const data = (await response.json()) as JobsApiResponse;
        const fetched = data.jobs ?? [];
        setJobs(fetched);

        if (type === "All" && !query) {
          const counts: Partial<Record<JobFilter, number>> = {
            All: fetched.length,
          };
          for (const item of fetched) {
            counts[item.update_type] = (counts[item.update_type] ?? 0) + 1;
          }
          setCountsByType(counts);
        }
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setError(
          err instanceof Error
            ? err.message
            : "Something went wrong while loading job updates."
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchJobs(activeType, debouncedQuery, controller.signal);
    return () => controller.abort();
  }, [activeType, debouncedQuery, fetchJobs]);

  return (
    <div className="flex min-h-screen flex-col bg-stone-50 text-stone-900 dark:bg-zinc-950 dark:text-zinc-100">
      <Navbar
        searchQuery={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Search exams, UKPSC, UKSSSC..."
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-6">
          <h2 className="font-serif text-2xl font-bold tracking-tight text-stone-900 dark:text-zinc-50 sm:text-3xl">
            Uttarakhand Govt Jobs &amp; Exams
          </h2>
          <p className="mt-1 text-sm text-stone-600 dark:text-zinc-400">
            Latest recruitment notifications, admit cards, results, answer keys,
            and syllabus updates across state commissions.
          </p>
        </div>

        <OfficialPortalsBar />

        <div className="mb-7 flex flex-col gap-3 border-b border-stone-200/80 pb-4 dark:border-zinc-800/80 sm:flex-row sm:items-center sm:justify-between">
          <JobFilterPills
            activeType={activeType}
            onSelect={setActiveType}
            counts={countsByType}
          />
          {!loading && !error && debouncedQuery && (
            <p className="shrink-0 text-xs font-medium text-stone-500 dark:text-zinc-400">
              {jobs.length} {jobs.length === 1 ? "update" : "updates"} for &ldquo;
              {debouncedQuery}&rdquo;
            </p>
          )}
        </div>

        {loading && <JobsSkeleton />}

        {!loading && error && (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-red-200 bg-red-50/70 px-6 py-12 text-center dark:border-red-900/60 dark:bg-red-950/30">
            <AlertCircle className="mb-3 h-8 w-8 text-red-600 dark:text-red-400" />
            <h3 className="mb-1 text-base font-semibold text-red-900 dark:text-red-200">
              Could not load job updates
            </h3>
            <p className="mb-4 max-w-md text-sm text-red-700 dark:text-red-300">
              {error}
            </p>
            <button
              type="button"
              onClick={() => fetchJobs(activeType, debouncedQuery)}
              className="inline-flex items-center gap-2 rounded-full border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 dark:border-red-800 dark:bg-zinc-900 dark:text-red-300 dark:hover:bg-red-950/50"
            >
              <RefreshCw className="h-4 w-4" />
              Try again
            </button>
          </div>
        )}

        {!loading && !error && jobs.length === 0 && (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-stone-200 bg-white px-6 py-16 text-center dark:border-zinc-800 dark:bg-zinc-900">
            <BriefcaseBusiness className="mb-3 h-10 w-10 text-stone-400 dark:text-zinc-500" />
            <h3 className="mb-1 font-serif text-xl font-bold text-stone-900 dark:text-zinc-100">
              No updates found
            </h3>
            <p className="max-w-md text-sm text-stone-600 dark:text-zinc-400">
              {debouncedQuery
                ? `No government job updates matched "${debouncedQuery}".`
                : "No updates are available for this filter yet. Check the official portals above or check back after the next ingestion run."}
            </p>
          </div>
        )}

        {!loading && !error && jobs.length > 0 && (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {jobs.map((job) => (
              <JobCard key={job.id} job={job} />
            ))}
          </div>
        )}
      </main>

      <footer className="mt-16 border-t border-stone-200/80 py-8 text-center text-xs text-stone-500 dark:border-zinc-800/80 dark:text-zinc-500">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          Uttarakhand Daily · Govt Jobs &amp; Exams tracker. Always verify final
          dates and eligibility on official commission websites.
        </div>
      </footer>
    </div>
  );
}
