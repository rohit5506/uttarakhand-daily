import { NextResponse } from "next/server";

import { MOCK_ARTICLES } from "@/lib/mock-articles";
import { checkRateLimit } from "@/lib/ratelimit";
import { redisGet, redisSet } from "@/lib/redis";
import { getSupabaseClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const DISTRICTS_CACHE_KEY = "districts:counts";
const DISTRICTS_TTL_SECONDS = 1800; // 30 minutes

function isPlaceholder(value: string): boolean {
  const t = value.trim().toLowerCase();
  return !t || t.startsWith("your_") || t.startsWith("your-");
}

function isSupabaseConfigured(): boolean {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  return (
    !isPlaceholder(url) &&
    !isPlaceholder(key) &&
    /^https?:\/\//i.test(url.trim())
  );
}

function getMockDistrictCounts(): { counts: Record<string, number>; total: number } {
  const counts: Record<string, number> = {};
  for (const article of MOCK_ARTICLES) {
    counts[article.district] = (counts[article.district] ?? 0) + 1;
  }
  return { counts, total: MOCK_ARTICLES.length };
}

export async function GET(request: Request) {
  const limited = await checkRateLimit(request);
  if (limited) return limited;

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { ...getMockDistrictCounts(), cache: "BYPASS" },
      { headers: { "X-Cache": "BYPASS", "X-Data-Source": "mock" } }
    );
  }

  try {
    const cached = await redisGet<{ counts: Record<string, number>; total: number }>(
      DISTRICTS_CACHE_KEY
    );
    if (cached) {
      return NextResponse.json(
        { ...cached, cache: "HIT" },
        { headers: { "X-Cache": "HIT" } }
      );
    }

    const supabase = getSupabaseClient();
    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from("articles")
      .select("district")
      .eq("is_hidden", false)
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`);

    if (error) {
      console.error("[api/districts] Supabase error:", error);
      return NextResponse.json(
        { error: "Failed to load district counts." },
        { status: 500 }
      );
    }

    const counts: Record<string, number> = {};
    for (const row of data ?? []) {
      const name = String(row.district || "Statewide");
      counts[name] = (counts[name] ?? 0) + 1;
    }

    const payload = { counts, total: (data ?? []).length };
    await redisSet(DISTRICTS_CACHE_KEY, payload, DISTRICTS_TTL_SECONDS);

    return NextResponse.json(
      { ...payload, cache: "MISS" },
      { headers: { "X-Cache": "MISS" } }
    );
  } catch (error) {
    console.error("[api/districts] Unexpected error:", error);
    return NextResponse.json(
      { error: "Service temporarily unavailable." },
      { status: 500 }
    );
  }
}
