import { getSiteBaseUrl } from "@/lib/jobs-utils";
import { toIsoIST } from "@/lib/news-utils";
import { getSupabaseClient } from "@/lib/supabase";

export const revalidate = 300;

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

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Dedicated 48-hour Google News XML Sitemap.
 * Returns a valid empty <urlset> when zero articles were published in the last 48h.
 */
export async function GET() {
  const baseUrl = getSiteBaseUrl();
  const cutoffIso = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();

  let rows: Array<{
    slug: string | null;
    headline: string;
    published_at: string;
  }> = [];

  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from("articles")
        .select("slug, headline, published_at")
        .eq("is_hidden", false)
        .not("slug", "is", null)
        .gte("published_at", cutoffIso)
        .order("published_at", { ascending: false })
        .limit(1000);

      if (!error && data) {
        rows = data as typeof rows;
      }
    } catch (err) {
      console.warn("[news-sitemap.xml] Failed to query recent articles:", err);
    }
  }

  const urlsXml = rows
    .filter((row) => typeof row.slug === "string" && row.slug.trim())
    .map((row) => {
      const loc = `${baseUrl}/news/${encodeURIComponent(row.slug!.trim())}`;
      const pubDate = toIsoIST(row.published_at) || row.published_at;
      const title = row.headline.replace(/\s+/g, " ").trim();
      return [
        "  <url>",
        `    <loc>${escapeXml(loc)}</loc>`,
        "    <news:news>",
        "      <news:publication>",
        "        <news:name>ShikharSetu</news:name>",
        "        <news:language>en</news:language>",
        "      </news:publication>",
        `      <news:publication_date>${escapeXml(pubDate)}</news:publication_date>`,
        `      <news:title>${escapeXml(title)}</news:title>`,
        "    </news:news>",
        "  </url>",
      ].join("\n");
    })
    .join("\n");

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">',
    ...(urlsXml ? [urlsXml] : []),
    "</urlset>",
  ].join("\n");

  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "X-Robots-Tag": "noindex, follow",
      "Cache-Control": "public, max-age=300, s-maxage=300",
    },
  });
}
