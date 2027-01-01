import { safeExternalUrl, type GovtJob } from "./types";

export type DeadlineStatus = "open" | "closing_soon" | "closed" | "tba";

export interface DeadlineCountdown {
  status: DeadlineStatus;
  label: string;
  badgeText: string;
  diffDays: number | null;
}

export type LifecycleStageState = "done" | "current" | "upcoming";

export interface LifecycleStage {
  key:
    | "notification"
    | "apply_open"
    | "last_date"
    | "admit_card"
    | "answer_key"
    | "result";
  label: string;
  date: string | null;
  formattedDate: string | null;
  state: LifecycleStageState;
}

export const TRACKER_STORAGE_KEY = "shikharsetu_job_tracker";

export const TRACKER_STATUSES = [
  "None",
  "Saved",
  "Applied",
  "Admit Card Out",
  "Exam Given",
] as const;

export type TrackerStatus = (typeof TRACKER_STATUSES)[number];

export interface TrackerEntry {
  status: Exclude<TrackerStatus, "None">;
  note?: string;
  updatedAt: string;
}

export type TrackerMap = Record<string, TrackerEntry>;

/**
 * Returns today's calendar date string (YYYY-MM-DD) in Asia/Kolkata (IST).
 */
export function getTodayIstIso(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/**
 * Parses a YYYY-MM-DD date string into UTC midnight milliseconds for
 * timezone-independent day math.
 */
function dateStringToUtcMs(dateStr: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  return Number.isNaN(ms) ? null : ms;
}

export function formatIndianDate(dateStr: string | null | undefined): string | null {
  if (!dateStr) return null;
  const ms = dateStringToUtcMs(dateStr);
  if (ms === null) return null;
  return new Date(ms).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Computes deadline status & countdown badge relative to today in IST.
 * Marks <= 7 days remaining as "closing_soon".
 */
export function getDeadlineCountdown(
  lastDate: string | null | undefined
): DeadlineCountdown {
  if (!lastDate) {
    return {
      status: "tba",
      label: "Check official notice",
      badgeText: "Date TBA",
      diffDays: null,
    };
  }

  const targetMs = dateStringToUtcMs(lastDate);
  const todayMs = dateStringToUtcMs(getTodayIstIso());
  if (targetMs === null || todayMs === null) {
    return {
      status: "tba",
      label: "Check official notice",
      badgeText: "Date TBA",
      diffDays: null,
    };
  }

  const diffDays = Math.round((targetMs - todayMs) / (1000 * 60 * 60 * 24));
  const label = formatIndianDate(lastDate) ?? lastDate;

  if (diffDays < 0) {
    return {
      status: "closed",
      label,
      badgeText: "Closed",
      diffDays,
    };
  }

  if (diffDays === 0) {
    return {
      status: "closing_soon",
      label,
      badgeText: "Closes today",
      diffDays,
    };
  }

  if (diffDays === 1) {
    return {
      status: "closing_soon",
      label,
      badgeText: "Closes tomorrow",
      diffDays,
    };
  }

  if (diffDays <= 7) {
    return {
      status: "closing_soon",
      label,
      badgeText: `Closes in ${diffDays} days`,
      diffDays,
    };
  }

  return {
    status: "open",
    label,
    badgeText: `${diffDays} days left`,
    diffDays,
  };
}

/**
 * Maps a job's update_type and lifecycle dates to the 6-step progress rail.
 */
export function getLifecycleStages(job: GovtJob): LifecycleStage[] {
  const todayIso = getTodayIstIso();

  let currentIndex = 0;
  switch (job.update_type) {
    case "Result":
      currentIndex = 5;
      break;
    case "Answer Key":
      currentIndex = 4;
      break;
    case "Admit Card":
      currentIndex = 3;
      break;
    case "Vacancy":
      if (job.last_date && job.last_date < todayIso) {
        currentIndex = 2;
      } else if (job.application_start_date && job.application_start_date <= todayIso) {
        currentIndex = 1;
      } else {
        currentIndex = job.last_date ? 2 : 0;
      }
      break;
    case "Syllabus / Notice":
    default:
      currentIndex = 0;
      break;
  }

  if (job.result_date && job.result_date <= todayIso) currentIndex = 5;
  else if (job.answer_key_date && job.answer_key_date <= todayIso && currentIndex < 4) {
    currentIndex = 4;
  } else if (job.admit_card_date && job.admit_card_date <= todayIso && currentIndex < 3) {
    currentIndex = 3;
  }

  const publishedDate = job.published_at ? job.published_at.slice(0, 10) : null;

  const raw: Array<{
    key: LifecycleStage["key"];
    label: string;
    date: string | null;
  }> = [
    { key: "notification", label: "Notification", date: publishedDate },
    {
      key: "apply_open",
      label: "Apply Open",
      date: job.application_start_date ?? null,
    },
    { key: "last_date", label: "Last Date", date: job.last_date ?? null },
    { key: "admit_card", label: "Admit Card", date: job.admit_card_date ?? null },
    { key: "answer_key", label: "Answer Key", date: job.answer_key_date ?? null },
    { key: "result", label: "Result", date: job.result_date ?? null },
  ];

  return raw.map((step, idx) => ({
    ...step,
    formattedDate: formatIndianDate(step.date),
    state:
      idx < currentIndex
        ? "done"
        : idx === currentIndex
          ? "current"
          : "upcoming",
  }));
}

export function getJobSlug(job: Pick<GovtJob, "id" | "slug">): string {
  const s = (job.slug ?? "").trim();
  return s || "";
}

export function getJobHref(job: Pick<GovtJob, "id" | "slug" | "apply_url">): string {
  const slug = getJobSlug(job);
  if (slug) return `/jobs/${encodeURIComponent(slug)}`;
  return safeExternalUrl(job.apply_url);
}

export function isPdfUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.pathname.toLowerCase().endsWith(".pdf");
  } catch {
    return url.toLowerCase().split("?")[0].endsWith(".pdf");
  }
}

export function getSiteBaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.SITE_URL ||
    "https://uttarakhand-daily.vercel.app";
  return raw.replace(/\/+$/, "");
}

export function readTrackerMap(): TrackerMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(TRACKER_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as TrackerMap;
  } catch {
    return {};
  }
}

export function writeTrackerMap(map: TrackerMap): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TRACKER_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export { safeExternalUrl };
