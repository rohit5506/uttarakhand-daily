"use client";

import {
  ArrowRight,
  Bookmark,
  Building2,
  CalendarClock,
  FileText,
} from "lucide-react";
import Link from "next/link";

import { captureEvent } from "@/lib/analytics";
import { getJobSlug } from "@/lib/jobs-utils";
import { safeExternalUrl, type GovtJob } from "@/lib/types";
import { getDeadlineInfo } from "./JobCard";

interface JobsCalendarViewProps {
  jobs: GovtJob[];
  bookmarkedIds: Set<string>;
  onToggleBookmark: (jobId: string) => void;
}

export function JobsCalendarView({
  jobs,
  bookmarkedIds,
  onToggleBookmark,
}: JobsCalendarViewProps) {
  const withDates = jobs
    .filter((j) => Boolean(j.last_date))
    .sort((a, b) => (a.last_date ?? "").localeCompare(b.last_date ?? ""));
  const withoutDates = jobs.filter((j) => !j.last_date);

  return (
    <div className="space-y-8">
      <section>
        <h3 className="mb-4 text-xs font-semibold uppercase tracking-[0.14em] text-stone-500 dark:text-zinc-400">
          Upcoming Deadlines Timeline ({withDates.length})
        </h3>
        {withDates.length === 0 ? (
          <div className="rounded-xl border border-stone-200 bg-white p-6 text-sm text-stone-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
            No jobs matching your current filters have a specified deadline.
          </div>
        ) : (
          <ol className="relative space-y-4 border-l-2 border-stone-200 pl-6 dark:border-zinc-800">
            {withDates.map((job) => {
              const deadline = getDeadlineInfo(job.last_date);
              const isBookmarked = bookmarkedIds.has(job.id);
              const slug = getJobSlug(job);
              const detailHref = slug ? `/jobs/${encodeURIComponent(slug)}` : null;
              return (
                <li key={job.id} className="relative">
                  <span
                    className={`absolute -left-[31px] top-4 h-3 w-3 rounded-full border-2 border-white dark:border-zinc-950 ${
                      deadline?.isClosingSoon
                        ? "bg-rose-500"
                        : deadline?.isExpired
                          ? "bg-stone-400 dark:bg-zinc-600"
                          : "bg-emerald-600 dark:bg-emerald-400"
                    }`}
                    aria-hidden="true"
                  />
                  <div className="flex flex-col justify-between gap-4 rounded-xl border border-stone-200/80 bg-white p-4 shadow-sm transition-colors hover:border-stone-300 dark:border-zinc-800/80 dark:bg-zinc-900 dark:hover:border-zinc-700 sm:flex-row sm:items-center">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="inline-flex items-center gap-1 font-semibold text-stone-900 dark:text-zinc-100">
                          <CalendarClock className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                          {deadline?.label}
                        </span>
                        {deadline?.isClosingSoon && (
                          <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-300">
                            {deadline.countdownLabel}
                          </span>
                        )}
                        {deadline?.isExpired && (
                          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-stone-500 dark:bg-zinc-800 dark:text-zinc-400">
                            Expired
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-stone-500 dark:text-zinc-400">
                          <Building2 className="h-3 w-3" />
                          {job.organization}
                        </span>
                      </div>
                      <h4 className="font-serif text-base font-bold text-stone-900 dark:text-zinc-50">
                        {detailHref ? (
                          <Link
                            href={detailHref}
                            className="hover:text-amber-700 dark:hover:text-amber-400"
                          >
                            {job.title}
                          </Link>
                        ) : (
                          job.title
                        )}
                      </h4>
                      <p className="text-xs text-stone-500 dark:text-zinc-400">
                        {job.update_type}
                        {job.vacancies ? ` · ${job.vacancies}` : ""}
                        {job.qualification ? ` · ${job.qualification}` : ""}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onToggleBookmark(job.id)}
                        aria-label={isBookmarked ? "Remove bookmark" : "Bookmark job"}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
                          isBookmarked
                            ? "border-amber-300 bg-amber-50 text-amber-600 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-400"
                            : "border-stone-200 bg-white text-stone-400 hover:bg-stone-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-500"
                        }`}
                      >
                        <Bookmark
                          className="h-4 w-4"
                          fill={isBookmarked ? "currentColor" : "none"}
                        />
                      </button>
                      {job.mirrored_pdf_url && (
                        <a
                          href={safeExternalUrl(job.mirrored_pdf_url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() =>
                            captureEvent("job_mirror_pdf_clicked", {
                              organization: job.organization,
                              update_type: job.update_type,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          Mirror PDF
                        </a>
                      )}
                      {detailHref ? (
                        <Link
                          href={detailHref}
                          className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900 px-3.5 py-1.5 text-xs font-semibold text-stone-50 hover:bg-zinc-800 dark:bg-amber-500 dark:text-zinc-950 dark:hover:bg-amber-400"
                        >
                          Details
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      ) : (
                        <a
                          href={safeExternalUrl(job.apply_url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() =>
                            captureEvent("job_apply_clicked", {
                              organization: job.organization,
                              update_type: job.update_type,
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-full bg-emerald-800 px-3.5 py-1.5 text-xs font-semibold text-stone-50 hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                        >
                          View / Apply
                          <ArrowRight className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {withoutDates.length > 0 && (
        <section>
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-stone-500 dark:text-zinc-400">
            Notices &amp; Updates Without Deadline ({withoutDates.length})
          </h3>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {withoutDates.map((job) => {
              const slug = getJobSlug(job);
              const detailHref = slug ? `/jobs/${encodeURIComponent(slug)}` : null;
              return (
              <div
                key={job.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-stone-200/80 bg-white p-3.5 text-xs dark:border-zinc-800/80 dark:bg-zinc-900"
              >
                <div className="min-w-0">
                  <div className="truncate font-serif text-sm font-bold text-stone-900 dark:text-zinc-50">
                    {detailHref ? (
                      <Link
                        href={detailHref}
                        className="hover:text-amber-700 dark:hover:text-amber-400"
                      >
                        {job.title}
                      </Link>
                    ) : (
                      job.title
                    )}
                  </div>
                  <div className="text-stone-500 dark:text-zinc-400">
                    {job.organization} · {job.update_type}
                  </div>
                </div>
                {detailHref ? (
                  <Link
                    href={detailHref}
                    className="shrink-0 font-semibold text-amber-700 hover:underline dark:text-amber-400"
                  >
                    Details →
                  </Link>
                ) : (
                  <a
                    href={safeExternalUrl(job.apply_url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    Open →
                  </a>
                )}
              </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
