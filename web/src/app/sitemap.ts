import type { MetadataRoute } from "next";

import { getSiteBaseUrl } from "@/lib/jobs-utils";
import { getSupabaseClient } from "@/lib/supabase";

export const revalidate = 3600;

function isPlaceholder(value: string): boolean {
  const trimmed = value.trim().toLowerCase();
  return !trimmed || trimmed.startsWith("your_") || trimmed.startsWith("your-");
}

function isSupabaseConfigured(): boolean {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  return (
    !isPlaceholder(url) &&
    !isPlaceholder(anonKey) &&
    /^https?:\/\//i.test(url.trim())
  );
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getSiteBaseUrl();

  const entries: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/` },
    { url: `${baseUrl}/jobs` },
    { url: `${baseUrl}/jobs/tools` },
  ];

  if (!isSupabaseConfigured()) {
    return entries;
  }

  try {
    const supabase = getSupabaseClient();
    const [jobsRes, newsRes] = await Promise.all([
      supabase
        .from("govt_jobs")
        .select("slug, updated_at, published_at")
        .eq("is_hidden", false)
        .not("slug", "is", null)
        .order("updated_at", { ascending: false })
        .limit(1000),
      supabase
        .from("articles")
        .select("slug, updated_at, published_at")
        .eq("is_hidden", false)
        .not("slug", "is", null)
        .order("published_at", { ascending: false })
        .limit(1000),
    ]);

    for (const row of jobsRes.data ?? []) {
      const slug = typeof row.slug === "string" ? row.slug.trim() : "";
      if (!slug) continue;

      const rawModified = row.updated_at || row.published_at || null;
      const entry: MetadataRoute.Sitemap[number] = {
        url: `${baseUrl}/jobs/${encodeURIComponent(slug)}`,
      };

      if (typeof rawModified === "string" && rawModified) {
        const parsed = new Date(rawModified);
        if (!Number.isNaN(parsed.getTime())) {
          entry.lastModified = parsed;
        }
      }

      entries.push(entry);
    }

    for (const row of newsRes.data ?? []) {
      const slug = typeof row.slug === "string" ? row.slug.trim() : "";
      if (!slug) continue;

      const rawModified = row.updated_at || row.published_at || null;
      const entry: MetadataRoute.Sitemap[number] = {
        url: `${baseUrl}/news/${encodeURIComponent(slug)}`,
      };

      if (typeof rawModified === "string" && rawModified) {
        const parsed = new Date(rawModified);
        if (!Number.isNaN(parsed.getTime())) {
          entry.lastModified = parsed;
        }
      }

      entries.push(entry);
    }
  } catch (err) {
    console.warn("[sitemap] Failed to fetch job slugs:", err);
  }

  return entries;
}
