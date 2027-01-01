import { NextRequest, NextResponse } from "next/server";

import { MOCK_ARTICLES } from "@/lib/mock-articles";
import { checkRateLimit } from "@/lib/ratelimit";
import {
  buildFeedCacheKey,
  FEED_CACHE_TTL_SECONDS,
  redisGet,
  redisSet,
} from "@/lib/redis";
import { getSupabaseClient } from "@/lib/supabase";
import {
  CATEGORIES,
  type Article,
  type ArticleCategory,
  type ArticlesApiResponse,
  type CategoryFilter,
} from "@/lib/types";

export const dynamic = "force-dynamic";

const DEFAULT_LIMIT = 40;

function isPlaceholder(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  return lower.startsWith("your_") || lower.startsWith("your-");
}

function isSupabaseConfigured(): boolean {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

  if (isPlaceholder(url) || isPlaceholder(anonKey)) {
    return false;
  }

  return url.startsWith("http://") || url.startsWith("https://");
}

function filterMockArticles(
  category: CategoryFilter,
  query: string
): Article[] {
  const normalizedQuery = query.toLowerCase();
  return MOCK_ARTICLES.filter((article) => {
    if (category === "Haldwani Local") {
      const isLocal =
        Boolean(article.is_local_haldwani) ||
        ["haldwani", "nainital"].includes(article.district.toLowerCase());
      if (!isLocal) return false;
    } else if (category !== "All" && article.category !== category) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }
    return (
      article.headline.toLowerCase().includes(normalizedQuery) ||
      article.summary.toLowerCase().includes(normalizedQuery) ||
      article.district.toLowerCase().includes(normalizedQuery) ||
      article.source_name.toLowerCase().includes(normalizedQuery)
    );
  });
}

function normalizeCategory(raw: string | null): CategoryFilter {
  if (!raw || raw.trim().toLowerCase() === "all") return "All";
  const lowered = raw.trim().toLowerCase();
  if (
    lowered === "haldwani local" ||
    lowered === "haldwani-local" ||
    lowered === "haldwani"
  ) {
    return "Haldwani Local";
  }
  const match = CATEGORIES.find(
    (cat) =>
      cat.toLowerCase() === raw.trim().toLowerCase() ||
      cat.toLowerCase().replace(/\s+/g, "-") === raw.trim().toLowerCase()
  );
  return (match as ArticleCategory | undefined) ?? "All";
}

function sanitizeSearchTerm(raw: string): string {
  // Strip PostgREST `.or()` filter syntax delimiters so user input stays safe.
  return raw.replace(/[,()%*\\]/g, " ").trim().slice(0, 80);
}

export async function GET(request: NextRequest) {
  const limited = await checkRateLimit(request);
  if (limited) return limited;

  const { searchParams } = new URL(request.url);
  const category = normalizeCategory(searchParams.get("category"));
  const district = (searchParams.get("district") || "").trim().slice(0, 50);
  const rawQuery = searchParams.get("q") || "";
  const query = sanitizeSearchTerm(rawQuery);
  const hasSearch = query.length > 0;
  const hasDistrict = district.length > 0;

  if (!isSupabaseConfigured()) {
    let articles = filterMockArticles(category, query);
    if (hasDistrict) {
      articles = articles.filter(
        (a) => a.district.toLowerCase() === district.toLowerCase()
      );
    }
    const body: ArticlesApiResponse = {
      articles,
      cache: "BYPASS",
      category,
      query,
    };
    return NextResponse.json(body, {
      headers: {
        "X-Cache": "BYPASS",
        "X-Data-Source": "mock",
      },
    });
  }

  try {
    // 1. Live search bypasses Redis to keep cache keys bounded.
    if (!hasSearch) {
      const cacheKey = hasDistrict
        ? `feed:district:${district.toLowerCase().replace(/\s+/g, "-")}`
        : buildFeedCacheKey(category === "All" ? null : category);
      const cached = await redisGet<Article[]>(cacheKey);

      if (cached) {
        const body: ArticlesApiResponse = {
          articles: cached,
          cache: "HIT",
          category,
          query: "",
        };
        return NextResponse.json(body, {
          headers: { "X-Cache": "HIT" },
        });
      }

      // 2. Cache miss -> query Supabase (hide expired stories, keep legacy null expires_at)
      const supabase = getSupabaseClient();
      const nowIso = new Date().toISOString();
      let dbQuery = supabase
        .from("articles")
        .select("*")
        .eq("is_hidden", false)
        .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
        .order("is_featured", { ascending: false })
        .order("published_at", { ascending: false })
        .limit(DEFAULT_LIMIT);

      if (hasDistrict) {
        dbQuery = dbQuery.eq("district", district);
      } else if (category === "Haldwani Local") {
        dbQuery = dbQuery.eq("is_local_haldwani", true);
      } else if (category !== "All") {
        dbQuery = dbQuery.eq("category", category);
      }

      const { data, error } = await dbQuery;
      if (error) {
        console.error("[api/articles] Supabase query failed:", error);
        return NextResponse.json(
          { error: "Failed to load articles from database." },
          { status: 500 }
        );
      }

      const articles = (data ?? []) as Article[];

      // 3. Populate Upstash Redis with 1-hour TTL
      await redisSet(cacheKey, articles, FEED_CACHE_TTL_SECONDS);

      const body: ArticlesApiResponse = {
        articles,
        cache: "MISS",
        category,
        query: "",
      };
      return NextResponse.json(body, {
        headers: { "X-Cache": "MISS" },
      });
    }

    // Live search query directly against Supabase
    const supabase = getSupabaseClient();
    const nowIso = new Date().toISOString();
    let dbQuery = supabase
      .from("articles")
      .select("*")
      .eq("is_hidden", false)
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
      .order("is_featured", { ascending: false })
      .order("published_at", { ascending: false })
      .limit(DEFAULT_LIMIT);

    if (category === "Haldwani Local") {
      dbQuery = dbQuery.eq("is_local_haldwani", true);
    } else if (category !== "All") {
      dbQuery = dbQuery.eq("category", category);
    }

    const pattern = `%${query}%`;
    dbQuery = dbQuery.or(
      `headline.ilike.${pattern},summary.ilike.${pattern},district.ilike.${pattern},source_name.ilike.${pattern}`
    );

    const { data, error } = await dbQuery;
    if (error) {
      console.error("[api/articles] Supabase search failed:", error);
      return NextResponse.json(
        { error: "Search request failed." },
        { status: 500 }
      );
    }

    const body: ArticlesApiResponse = {
      articles: (data ?? []) as Article[],
      cache: "BYPASS",
      category,
      query,
    };
    return NextResponse.json(body, {
      headers: { "X-Cache": "BYPASS" },
    });
  } catch (error) {
    console.error("[api/articles] Unexpected error:", error);
    return NextResponse.json(
      { error: "Service temporarily unavailable." },
      { status: 500 }
    );
  }
}
