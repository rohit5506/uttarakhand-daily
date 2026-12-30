import { NextResponse } from "next/server";

import { checkRateLimit } from "@/lib/ratelimit";
import { FEED_CACHE_TTL_SECONDS, redisGet, redisSet } from "@/lib/redis";
import { getSupabaseClient } from "@/lib/supabase";
import type { DailyBrief } from "@/lib/types";

export const dynamic = "force-dynamic";

const BRIEF_CACHE_KEY = "brief:latest";

function isSupabaseConfigured(): boolean {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  return Boolean(url && key && /^https?:\/\//i.test(url.trim()));
}

export async function GET(request: Request) {
  const limited = await checkRateLimit(request);
  if (limited) return limited;

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { brief: null, cache: "BYPASS" },
      { headers: { "X-Cache": "BYPASS" } }
    );
  }

  try {
    const cached = await redisGet<DailyBrief>(BRIEF_CACHE_KEY);
    if (cached) {
      return NextResponse.json(
        { brief: cached, cache: "HIT" },
        { headers: { "X-Cache": "HIT" } }
      );
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("daily_briefs")
      .select("*")
      .order("brief_date", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      if (error.code === "PGRST205") {
        return NextResponse.json(
          { brief: null, cache: "BYPASS" },
          { headers: { "X-Cache": "BYPASS" } }
        );
      }
      console.error("[api/brief] Supabase error:", error);
      return NextResponse.json(
        { error: "Failed to load daily brief." },
        { status: 500 }
      );
    }

    const brief = (data as DailyBrief | null) ?? null;
    if (brief) {
      await redisSet(BRIEF_CACHE_KEY, brief, FEED_CACHE_TTL_SECONDS);
    }

    return NextResponse.json(
      { brief, cache: "MISS" },
      { headers: { "X-Cache": "MISS" } }
    );
  } catch (error) {
    console.error("[api/brief] Unexpected error:", error);
    return NextResponse.json({ brief: null, cache: "BYPASS" });
  }
}
