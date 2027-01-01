import { safeExternalUrl, type Article } from "./types";

export interface RelatedSource {
  id: string;
  source_name: string;
  original_url: string;
  headline: string;
  slug: string | null;
  published_at: string;
}

export interface ClusteredArticle extends Article {
  clusterKey: string;
  relatedSources: RelatedSource[];
}

const TIER_RANK: Record<string, number> = {
  developing: 3,
  major: 2,
  routine: 1,
};

function compareLeadPriority(a: Article, b: Article): number {
  const featA = a.is_featured ? 1 : 0;
  const featB = b.is_featured ? 1 : 0;
  if (featA !== featB) return featB - featA;

  const tierA = TIER_RANK[a.importance_tier ?? "routine"] ?? 1;
  const tierB = TIER_RANK[b.importance_tier ?? "routine"] ?? 1;
  if (tierA !== tierB) return tierB - tierA;

  const timeA = Date.parse(a.published_at || "") || 0;
  const timeB = Date.parse(b.published_at || "") || 0;
  return timeB - timeA;
}

/**
 * Collapses non-hidden articles sharing a `cluster_id` into one lead card
 * (preferring is_featured = true, then highest importance_tier, then newest
 * published_at) while attaching `relatedSources[]` for multi-source coverage.
 */
export function groupArticlesByCluster(articles: Article[]): ClusteredArticle[] {
  const visible = articles.filter((a) => !a.is_hidden);
  const groups = new Map<string, Article[]>();

  for (const article of visible) {
    const cid = (article.cluster_id ?? "").trim();
    const key = cid || `single_${article.id}`;
    const list = groups.get(key);
    if (list) list.push(article);
    else groups.set(key, [article]);
  }

  const clustered: ClusteredArticle[] = [];

  for (const [key, members] of groups.entries()) {
    const sorted = [...members].sort(compareLeadPriority);
    const lead = sorted[0];

    const seenPublishers = new Set<string>();
    const relatedSources: RelatedSource[] = [];
    for (const m of sorted) {
      const pubKey = (m.source_name || "").trim().toLowerCase();
      if (pubKey && seenPublishers.has(pubKey)) continue;
      if (pubKey) seenPublishers.add(pubKey);
      relatedSources.push({
        id: m.id,
        source_name: m.source_name,
        original_url: m.original_url,
        headline: m.headline,
        slug: m.slug ?? null,
        published_at: m.published_at,
      });
    }

    clustered.push({
      ...lead,
      clusterKey: key,
      relatedSources,
    });
  }

  return clustered.sort(compareLeadPriority);
}

/**
 * Returns a concise read-time badge (e.g., "1 min read", "2 min read").
 */
export function estimateReadMinutes(text: string): string {
  const words = (text || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  const minutes = Math.max(1, Math.ceil(words / 180));
  return `${minutes} min read`;
}

/**
 * Formats an ISO timestamp cleanly in Indian Standard Time (Asia/Kolkata).
 */
export function formatIST(isoString: string | null | undefined): string {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";

  const datePart = date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
  const timePart = date.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });
  return `${datePart}, ${timePart} IST`;
}

/**
 * Converts an ISO timestamp to ISO 8601 with explicit +05:30 offset for structured data.
 */
export function toIsoIST(isoString: string | null | undefined): string {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}:${get("second")}+05:30`;
}

export function getArticleHref(
  article: Pick<Article, "slug" | "original_url">
): string {
  const slug = (article.slug ?? "").trim();
  if (slug) return `/news/${encodeURIComponent(slug)}`;
  return safeExternalUrl(article.original_url);
}

export { safeExternalUrl };
