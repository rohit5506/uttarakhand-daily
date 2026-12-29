import { NextResponse } from "next/server";

import { FEED_CACHE_TTL_SECONDS, redisGet, redisSet } from "@/lib/redis";
import { getSupabaseClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const DISTRICTS_CACHE_KEY = "districts:counts";

function isSupabaseConfigured(): boolean {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  return Boolean(url && key && /^https?:\/\//i.test(url.trim()));
}

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { counts: {}, total: 0, cache: "BYPASS" },
      { headers: { "X-Cache": "BYPASS" } }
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
    await redisSet(DISTRICTS_CACHE_KEY, payload, FEED_CACHE_TTL_SECONDS);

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
