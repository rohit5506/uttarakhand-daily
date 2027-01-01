import { NextRequest, NextResponse } from "next/server";

import { MOCK_JOBS } from "@/lib/mock-jobs";
import { checkRateLimit } from "@/lib/ratelimit";
import {
  buildJobsCacheKey,
  FEED_CACHE_TTL_SECONDS,
  redisGet,
  redisSet,
} from "@/lib/redis";
import { getSupabaseClient } from "@/lib/supabase";
import {
  categoryToSlug,
  JOB_UPDATE_TYPES,
  type GovtJob,
  type JobFilter,
  type JobsApiResponse,
  type JobUpdateType,
} from "@/lib/types";

export const dynamic = "force-dynamic";

const DEFAULT_LIMIT = 50;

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

function normalizeJobType(raw: string | null): JobFilter {
  if (!raw || raw.trim().toLowerCase() === "all") return "All";
  const slug = categoryToSlug(raw);
  const match = JOB_UPDATE_TYPES.find(
    (type) =>
      type.toLowerCase() === raw.trim().toLowerCase() ||
      categoryToSlug(type) === slug
  );
  return (match as JobUpdateType | undefined) ?? "All";
}

function sanitizeSearchTerm(raw: string): string {
  return raw.replace(/[,()%*\\]/g, " ").trim().slice(0, 80);
}

function filterMockJobs(type: JobFilter, query: string): GovtJob[] {
  const q = query.toLowerCase();
  return MOCK_JOBS.filter((job) => {
    if (type !== "All" && job.update_type !== type) return false;
    if (!q) return true;
    return [job.title, job.organization, job.summary, job.qualification ?? ""]
      .some((field) => field.toLowerCase().includes(q));
  });
}

export async function GET(request: NextRequest) {
  const limited = await checkRateLimit(request);
  if (limited) return limited;

  const { searchParams } = new URL(request.url);
  const type = normalizeJobType(searchParams.get("type"));
  const query = sanitizeSearchTerm(searchParams.get("q") || "");
  const hasSearch = query.length > 0;

  if (!isSupabaseConfigured()) {
    const body: JobsApiResponse = {
      jobs: filterMockJobs(type, query),
      cache: "BYPASS",
      type,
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
    if (!hasSearch) {
      const cacheKey = buildJobsCacheKey(type === "All" ? null : type);
      const cached = await redisGet<GovtJob[]>(cacheKey);

      if (cached) {
        const body: JobsApiResponse = {
          jobs: cached,
          cache: "HIT",
          type,
          query: "",
        };
        return NextResponse.json(body, {
          headers: { "X-Cache": "HIT" },
        });
      }

      const supabase = getSupabaseClient();
      let dbQuery = supabase
        .from("govt_jobs")
        .select("*")
        .eq("is_hidden", false)
        .order("is_pinned", { ascending: false })
        .order("published_at", { ascending: false })
        .limit(DEFAULT_LIMIT);

      if (type !== "All") {
        dbQuery = dbQuery.eq("update_type", type);
      }

      const { data, error } = await dbQuery;
      if (error) {
        if (error.code === "PGRST205") {
          console.warn(
            "[api/jobs] Table public.govt_jobs not found yet; serving mock fallback."
          );
          return NextResponse.json(
            {
              jobs: filterMockJobs(type, ""),
              cache: "BYPASS",
              type,
              query: "",
            } satisfies JobsApiResponse,
            {
              headers: {
                "X-Cache": "BYPASS",
                "X-Data-Source": "mock",
              },
            }
          );
        }
        console.error("[api/jobs] Supabase query failed:", error);
        return NextResponse.json(
          { error: "Failed to load government jobs." },
          { status: 500 }
        );
      }

      const jobs = (data ?? []) as GovtJob[];
      await redisSet(cacheKey, jobs, FEED_CACHE_TTL_SECONDS);

      const body: JobsApiResponse = {
        jobs,
        cache: "MISS",
        type,
        query: "",
      };
      return NextResponse.json(body, {
        headers: { "X-Cache": "MISS" },
      });
    }

    const supabase = getSupabaseClient();
    let dbQuery = supabase
      .from("govt_jobs")
      .select("*")
      .eq("is_hidden", false)
      .order("is_pinned", { ascending: false })
      .order("published_at", { ascending: false })
      .limit(DEFAULT_LIMIT);

    if (type !== "All") {
      dbQuery = dbQuery.eq("update_type", type);
    }

    const pattern = `%${query}%`;
    dbQuery = dbQuery.or(
      `title.ilike.${pattern},organization.ilike.${pattern},summary.ilike.${pattern},qualification.ilike.${pattern}`
    );

    const { data, error } = await dbQuery;
    if (error) {
      if (error.code === "PGRST205") {
        console.warn(
          "[api/jobs] Table public.govt_jobs not found yet; serving mock search fallback."
        );
        return NextResponse.json(
          {
            jobs: filterMockJobs(type, query),
            cache: "BYPASS",
            type,
            query,
          } satisfies JobsApiResponse,
          {
            headers: {
              "X-Cache": "BYPASS",
              "X-Data-Source": "mock",
            },
          }
        );
      }
      console.error("[api/jobs] Supabase search failed:", error);
      return NextResponse.json(
        { error: "Jobs search request failed." },
        { status: 500 }
      );
    }

    const body: JobsApiResponse = {
      jobs: (data ?? []) as GovtJob[],
      cache: "BYPASS",
      type,
      query,
    };
    return NextResponse.json(body, {
      headers: { "X-Cache": "BYPASS" },
    });
  } catch (error) {
    console.error("[api/jobs] Unexpected error:", error);
    return NextResponse.json(
      { error: "Service temporarily unavailable." },
      { status: 500 }
    );
  }
}
