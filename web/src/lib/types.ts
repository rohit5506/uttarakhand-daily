export const UTTARAKHAND_DISTRICTS = [
  "Almora",
  "Bageshwar",
  "Chamoli",
  "Champawat",
  "Dehradun",
  "Haridwar",
  "Nainital",
  "Pauri Garhwal",
  "Pithoragarh",
  "Rudraprayag",
  "Tehri Garhwal",
  "Udham Singh Nagar",
  "Uttarkashi",
] as const;

export type UttarakhandDistrict = (typeof UTTARAKHAND_DISTRICTS)[number];
export type Lang = "en" | "hi";

export const CATEGORIES = [
  "Government",
  "Good News",
  "Alerts",
  "Development",
  "Local",
] as const;

export type ArticleCategory = (typeof CATEGORIES)[number];
export type CategoryFilter = "All" | "Haldwani Local" | ArticleCategory;

export type ImportanceTier = "developing" | "major" | "routine";

export interface Article {
  id: string;
  headline: string;
  summary: string;
  category: ArticleCategory;
  district: string;
  source_name: string;
  original_url: string;
  image_url: string | null;
  original_language: "en" | "hi";
  headline_hi?: string | null;
  summary_hi?: string | null;
  importance_tier?: ImportanceTier;
  is_local_haldwani?: boolean;
  expires_at?: string | null;
  published_at: string;
  created_at: string;
}

export interface DailyBrief {
  id: string;
  brief_date: string;
  bullets_en: string[];
  bullets_hi: string[];
  created_at: string;
}

export interface ArticlesApiResponse {
  articles: Article[];
  cache: "HIT" | "MISS" | "BYPASS";
  category: CategoryFilter;
  query: string;
}

export function categoryToSlug(category: string): string {
  return category
    .trim()
    .toLowerCase()
    .replace(/\//g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .join("-");
}

export const JOB_UPDATE_TYPES = [
  "Vacancy",
  "Admit Card",
  "Result",
  "Answer Key",
  "Syllabus / Notice",
] as const;

export type JobUpdateType = (typeof JOB_UPDATE_TYPES)[number];
export type JobFilter = "All" | JobUpdateType;

export interface GovtJob {
  id: string;
  title: string;
  organization: string;
  update_type: JobUpdateType;
  vacancies: string | null;
  qualification: string | null;
  last_date: string | null;
  summary: string;
  apply_url: string;
  mirrored_pdf_url?: string | null;
  published_at: string;
  created_at: string;
}

export interface JobsApiResponse {
  jobs: GovtJob[];
  cache: "HIT" | "MISS" | "BYPASS";
  type: JobFilter;
  query: string;
}

export function safeExternalUrl(rawUrl: string | null | undefined): string {
  if (!rawUrl) return "#";
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return "#";
  } catch {
    return "#";
  }
}

export function formatRelativeTime(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";

  const diffSeconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSeconds < 60) return "Just now";
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;

  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}
