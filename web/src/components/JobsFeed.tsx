"use client";

import {
  AlertCircle,
  Bookmark,
  BriefcaseBusiness,
  CalendarDays,
  LayoutGrid,
  RefreshCw,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import type { GovtJob, JobFilter, JobsApiResponse } from "@/lib/types";
import { getDeadlineInfo, JobCard } from "./JobCard";
import { JobFilterPills } from "./JobFilterPills";
import { JobsCalendarView } from "./JobsCalendarView";
import { Navbar } from "./Navbar";
import { OfficialPortalsBar } from "./OfficialPortalsBar";
import { SubscribeCard } from "./SubscribeCard";

const BOOKMARKS_KEY = "uk_daily_saved_jobs";

const QUALIFICATION_OPTIONS = [
  "All",
  "10th/12th",
  "Graduate",
  "Diploma/Tech",
] as const;
type QualificationFilter = (typeof QUALIFICATION_OPTIONS)[number];

const ORGANIZATION_OPTIONS = [
  "All",
  "UKPSC",
  "UKSSSC",
  "Police",
  "High Court",
  "Other",
] as const;
type OrganizationFilter = (typeof ORGANIZATION_OPTIONS)[number];

function matchesQualification(
  job: GovtJob,
  filter: QualificationFilter
): boolean {
  if (filter === "All") return true;
  const hay = `${job.qualification ?? ""} ${job.title} ${job.summary}`.toLowerCase();
  if (filter === "10th/12th") {
    return /10th|12th|high school|intermediate|constable|matric/.test(hay);
  }
  if (filter === "Graduate") {
    return /graduate|bachelor|degree|b\.a|b\.sc|b\.ed|pcs|sub-inspector|si\b|assistant/.test(
      hay
    );
  }
  if (filter === "Diploma/Tech") {
    return /diploma|iti|b\.tech|tech|engineer|draftsman|surveyor|x-ray/.test(hay);
  }
  return true;
}

function matchesOrganization(
  job: GovtJob,
  filter: OrganizationFilter
): boolean {
  if (filter === "All") return true;
  const org = job.organization.toLowerCase();
  if (filter === "Police") return org.includes("police");
  if (filter === "High Court") return org.includes("high court");
  return org === filter.toLowerCase();
}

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

export function JobsFeed({ banner }: { banner?: ReactNode } = {}) {
  const [activeType, setActiveType] = useState<JobFilter>("All");
  const [savedOnly, setSavedOnly] = useState(false);
  const [qualificationFilter, setQualificationFilter] =
    useState<QualificationFilter>("All");
  const [organizationFilter, setOrganizationFilter] =
    useState<OrganizationFilter>("All");
  const [showExpired, setShowExpired] = useState(false);
  const [viewMode, setViewMode] = useState<"cards" | "calendar">("cards");
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(new Set());
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [jobs, setJobs] = useState<GovtJob[]>([]);
  const [countsByType, setCountsByType] = useState<
    Partial<Record<JobFilter, number>>
  >({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(BOOKMARKS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as string[];
        if (Array.isArray(parsed)) setBookmarkedIds(new Set(parsed));
      }
    } catch {
      // Ignore corrupt localStorage entries
    }
  }, []);

  const toggleBookmark = useCallback((jobId: string) => {
    setBookmarkedIds((prev) => {
      const next = new Set(prev);
      if (next.has(jobId)) next.delete(jobId);
      else next.add(jobId);
      try {
        localStorage.setItem(BOOKMARKS_KEY, JSON.stringify([...next]));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, []);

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

  const visibleJobs = useMemo(() => {
    return jobs.filter((job) => {
      if (savedOnly && !bookmarkedIds.has(job.id)) return false;
      if (!matchesQualification(job, qualificationFilter)) return false;
      if (!matchesOrganization(job, organizationFilter)) return false;
      if (!showExpired) {
        const info = getDeadlineInfo(job.last_date);
        if (info?.isExpired) return false;
      }
      return true;
    });
  }, [
    jobs,
    savedOnly,
    bookmarkedIds,
    qualificationFilter,
    organizationFilter,
    showExpired,
  ]);

  return (
    <div className="flex min-h-screen flex-col bg-stone-50 text-stone-900 dark:bg-zinc-950 dark:text-zinc-100">
      <Navbar
        searchQuery={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Search exams, UKPSC, UKSSSC..."
      />

      {banner}

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-serif text-2xl font-bold tracking-tight text-stone-900 dark:text-zinc-50 sm:text-3xl">
              Uttarakhand Govt Jobs &amp; Exams
            </h2>
            <p className="mt-1 text-sm text-stone-600 dark:text-zinc-400">
              Latest recruitment notifications, admit cards, results, answer keys,
              and syllabus updates across state commissions.
            </p>
          </div>

          {/* Cards vs Calendar View Switcher */}
          <div
            role="group"
            aria-label="View mode"
            className="inline-flex shrink-0 self-start rounded-full border border-stone-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900 sm:self-auto"
          >
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === "cards"
                  ? "bg-stone-900 text-stone-50 dark:bg-zinc-100 dark:text-zinc-900"
                  : "text-stone-600 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode("calendar")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === "calendar"
                  ? "bg-stone-900 text-stone-50 dark:bg-zinc-100 dark:text-zinc-900"
                  : "text-stone-600 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Calendar
            </button>
          </div>
        </div>

        <OfficialPortalsBar />

        {/* Update type pills + Saved Jobs tab */}
        <div className="mb-4 flex flex-col gap-3 border-b border-stone-200/80 pb-4 dark:border-zinc-800/80 lg:flex-row lg:items-center lg:justify-between">
          <JobFilterPills
            activeType={activeType}
            onSelect={(type) => {
              setActiveType(type);
              setSavedOnly(false);
            }}
            counts={countsByType}
          />
          <button
            type="button"
            onClick={() => setSavedOnly((prev) => !prev)}
            aria-pressed={savedOnly}
            className={`inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors lg:self-auto ${
              savedOnly
                ? "border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                : "border-stone-200 bg-white text-stone-700 hover:bg-stone-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            }`}
          >
            <Bookmark
              className="h-3.5 w-3.5"
              fill={savedOnly ? "currentColor" : "none"}
            />
            Saved Jobs ({bookmarkedIds.size})
          </button>
        </div>

        {/* Qualification, Organization & Show Expired controls */}
        <div className="mb-7 flex flex-wrap items-center gap-3 text-xs">
          <label className="inline-flex items-center gap-2 text-stone-600 dark:text-zinc-400">
            <span className="font-medium">Qualification:</span>
            <select
              id="jobs-qualification"
              name="qualification"
              value={qualificationFilter}
              onChange={(e) =>
                setQualificationFilter(e.target.value as QualificationFilter)
              }
              aria-label="Filter by qualification"
              className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 focus:border-emerald-600 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
            >
              {QUALIFICATION_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>

          <label className="inline-flex items-center gap-2 text-stone-600 dark:text-zinc-400">
            <span className="font-medium">Organization:</span>
            <select
              id="jobs-organization"
              name="organization"
              value={organizationFilter}
              onChange={(e) =>
                setOrganizationFilter(e.target.value as OrganizationFilter)
              }
              aria-label="Filter by organization"
              className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 focus:border-emerald-600 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
            >
              {ORGANIZATION_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>

          <label className="ml-auto inline-flex cursor-pointer items-center gap-2 text-stone-600 dark:text-zinc-400">
            <input
              type="checkbox"
              checked={showExpired}
              onChange={(e) => setShowExpired(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-stone-300 text-emerald-700 focus:ring-emerald-600 dark:border-zinc-700 dark:bg-zinc-900"
            />
            <span>Show Expired</span>
          </label>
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

        {!loading && !error && visibleJobs.length === 0 && (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-stone-200 bg-white px-6 py-16 text-center dark:border-zinc-800 dark:bg-zinc-900">
            <BriefcaseBusiness className="mb-3 h-10 w-10 text-stone-400 dark:text-zinc-500" />
            <h3 className="mb-1 font-serif text-xl font-bold text-stone-900 dark:text-zinc-100">
              No updates found
            </h3>
            <p className="max-w-md text-sm text-stone-600 dark:text-zinc-400">
              {savedOnly
                ? "You haven't bookmarked any matching jobs yet. Click the bookmark icon on any card to save it here."
                : "No updates match your current filters. Try clearing a filter or enabling Show Expired."}
            </p>
          </div>
        )}

        {!loading && !error && visibleJobs.length > 0 && (
          viewMode === "cards" ? (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {visibleJobs.map((job) => (
                <JobCard
                  key={job.id}
                  job={job}
                  isBookmarked={bookmarkedIds.has(job.id)}
                  onToggleBookmark={toggleBookmark}
                />
              ))}
            </div>
          ) : (
            <JobsCalendarView
              jobs={visibleJobs}
              bookmarkedIds={bookmarkedIds}
              onToggleBookmark={toggleBookmark}
            />
          )
        )}

        <SubscribeCard />
      </main>

      <footer className="mt-16 border-t border-stone-200/80 py-8 text-center text-xs text-stone-500 dark:border-zinc-800/80 dark:text-zinc-500">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          ShikharSetu (शिखरसेतु) · Independent Uttarakhand job alerts &amp; exam
          tracker. Always verify final dates and eligibility on official portals.
        </div>
      </footer>
    </div>
  );
}
