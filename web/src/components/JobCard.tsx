"use client";

import {
  ArrowRight,
  Bookmark,
  Building2,
  CalendarClock,
  FileText,
  GraduationCap,
  Pin,
  Users,
} from "lucide-react";
import Link from "next/link";

import { captureEvent } from "@/lib/analytics";
import { getJobSlug } from "@/lib/jobs-utils";
import {
  formatRelativeTime,
  safeExternalUrl,
  type GovtJob,
  type JobUpdateType,
} from "@/lib/types";

const UPDATE_TYPE_BADGE_STYLES: Record<JobUpdateType, string> = {
  Vacancy:
    "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-300",
  "Admit Card":
    "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/80 dark:bg-sky-950/60 dark:text-sky-300",
  Result:
    "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-800/80 dark:bg-indigo-950/60 dark:text-indigo-300",
  "Answer Key":
    "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-800/80 dark:bg-violet-950/60 dark:text-violet-300",
  "Syllabus / Notice":
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-300",
};

export function getDeadlineInfo(lastDate: string | null): {
  label: string;
  diffDays: number;
  countdownLabel: string;
  isClosingSoon: boolean;
  isExpired: boolean;
} | null {
  if (!lastDate) return null;

  const target = new Date(`${lastDate}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.ceil(
    (target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
  );

  const label = target.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  let countdownLabel = "";
  if (diffDays === 0) countdownLabel = "Closes today";
  else if (diffDays === 1) countdownLabel = "Closes in 1 day";
  else if (diffDays > 1 && diffDays <= 5) countdownLabel = `Closes in ${diffDays} days`;
  else if (diffDays < 0) countdownLabel = "Expired";

  return {
    label,
    diffDays,
    countdownLabel,
    isClosingSoon: diffDays >= 0 && diffDays <= 5,
    isExpired: diffDays < 0,
  };
}

interface JobCardProps {
  job: GovtJob;
  isBookmarked: boolean;
  onToggleBookmark: (jobId: string) => void;
}

export function JobCard({
  job,
  isBookmarked,
  onToggleBookmark,
}: JobCardProps) {
  const deadline = getDeadlineInfo(job.last_date);
  const slug = getJobSlug(job);
  const detailHref = slug ? `/jobs/${encodeURIComponent(slug)}` : null;

  return (
    <article
      className={`flex h-full flex-col rounded-xl border bg-white p-5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md dark:bg-zinc-900/90 ${
        deadline?.isExpired
          ? "border-stone-200/70 opacity-75 dark:border-zinc-800/70"
          : "border-stone-200/80 hover:border-stone-300 dark:border-zinc-800/80 dark:hover:border-zinc-700"
      }`}
    >
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {job.is_pinned && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
              <Pin className="h-3 w-3" />
              Pinned
            </span>
          )}
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${UPDATE_TYPE_BADGE_STYLES[job.update_type]}`}
          >
            {job.update_type}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-700 dark:bg-zinc-800 dark:text-zinc-300">
            <Building2 className="h-3 w-3 text-stone-500 dark:text-zinc-400" />
            {job.organization}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onToggleBookmark(job.id)}
          aria-label={isBookmarked ? "Remove bookmark" : "Bookmark job"}
          aria-pressed={isBookmarked}
          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors ${
            isBookmarked
              ? "border-amber-300 bg-amber-50 text-amber-600 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-400"
              : "border-stone-200 bg-white text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          }`}
        >
          <Bookmark
            className="h-4 w-4"
            fill={isBookmarked ? "currentColor" : "none"}
          />
        </button>
      </div>

      {deadline && (deadline.isClosingSoon || deadline.isExpired) && (
        <div className="mb-2.5">
          {deadline.isClosingSoon ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-300">
              <CalendarClock className="h-3 w-3" />
              {deadline.countdownLabel}
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full border border-stone-200 bg-stone-100 px-2.5 py-0.5 text-[11px] font-semibold text-stone-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400">
              Expired
            </span>
          )}
        </div>
      )}

      <h3 className="mb-2 font-serif text-lg font-bold leading-snug text-stone-900 dark:text-zinc-50">
        {detailHref ? (
          <Link
            href={detailHref}
            className="transition-colors hover:text-amber-700 dark:hover:text-amber-400"
          >
            {job.title}
          </Link>
        ) : (
          job.title
        )}
      </h3>

      <p className="mb-4 flex-1 text-sm leading-relaxed text-stone-600 dark:text-zinc-400">
        {job.summary}
      </p>

      <dl className="mb-4 grid grid-cols-1 gap-2 rounded-lg border border-stone-100 bg-stone-50/80 p-3 text-xs dark:border-zinc-800/80 dark:bg-zinc-950/50 sm:grid-cols-2">
        <div className="flex items-center gap-1.5 text-stone-700 dark:text-zinc-300">
          <Users className="h-3.5 w-3.5 shrink-0 text-stone-400 dark:text-zinc-500" />
          <dt className="sr-only">Vacancies</dt>
          <dd className="truncate font-medium">
            {job.vacancies || "Not Specified"}
          </dd>
        </div>
        <div className="flex items-center gap-1.5 text-stone-700 dark:text-zinc-300">
          <GraduationCap className="h-3.5 w-3.5 shrink-0 text-stone-400 dark:text-zinc-500" />
          <dt className="sr-only">Qualification</dt>
          <dd className="truncate font-medium">
            {job.qualification || "As per notification"}
          </dd>
        </div>
        {deadline && (
          <div
            className={`flex items-center gap-1.5 sm:col-span-2 ${
              deadline.isClosingSoon
                ? "font-semibold text-rose-700 dark:text-rose-300"
                : deadline.isExpired
                  ? "text-stone-400 line-through dark:text-zinc-500"
                  : "text-stone-700 dark:text-zinc-300"
            }`}
          >
            <CalendarClock className="h-3.5 w-3.5 shrink-0" />
            <dt className="text-stone-500 dark:text-zinc-400">Last Date:</dt>
            <dd>{deadline.label}</dd>
          </div>
        )}
      </dl>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3 dark:border-zinc-800/80">
        <span className="text-xs text-stone-500 dark:text-zinc-500">
          Updated {formatRelativeTime(job.published_at)}
        </span>
        <div className="flex flex-wrap items-center gap-2">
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
              className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
            >
              <FileText className="h-3.5 w-3.5" />
              Mirror PDF (Fast)
            </a>
          )}
          {detailHref ? (
            <Link
              href={detailHref}
              className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900 px-3.5 py-1.5 text-xs font-semibold text-stone-50 transition-colors hover:bg-zinc-800 dark:bg-amber-500 dark:text-zinc-950 dark:hover:bg-amber-400"
            >
              View Details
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
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-800 px-3.5 py-1.5 text-xs font-semibold text-stone-50 transition-colors hover:bg-emerald-700 dark:bg-emerald-600 dark:text-zinc-50 dark:hover:bg-emerald-500"
            >
              View / Apply
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
