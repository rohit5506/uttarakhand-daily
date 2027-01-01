import "server-only";

import { createClient } from "@supabase/supabase-js";

export interface PipelineRunRow {
  id: string;
  started_at: string;
  finished_at: string | null;
  duration_seconds: number | null;
  status: "success" | "partial" | "failed";
  trigger_source: string;
  articles_fetched: number;
  articles_upserted: number;
  jobs_fetched: number;
  jobs_upserted: number;
  r2_images_uploaded: number;
  r2_pdfs_mirrored: number;
  algolia_records_synced: number;
  telegram_sent: boolean;
  llm_usage: Record<string, number>;
  failed_sources: string[];
  error_summary: string | null;
}

export interface AdminHealthSummary {
  previewMode: boolean;
  overallState: "Operational" | "Degraded" | "Stale" | "Down";
  lastSyncedAt: string | null;
  activeArticlesCount: number;
  activeJobsCount: number;
  activePushDevicesCount: number;
  subscribersSummary: {
    activeTotal: number;
    dailyBriefOptIns: number;
    govtJobsOptIns: number;
  };
  services: {
    supabase: { ok: boolean; label: string };
    redis: { ok: boolean; label: string };
    pipeline: { ok: boolean; label: string };
    telegram: { ok: boolean; label: string };
  };
  llmBreakdown: Array<{ provider: string; count: number; percent: number }>;
  runs: PipelineRunRow[];
}

function getPreviewRuns(): PipelineRunRow[] {
  const now = Date.now();
  return [
    {
      id: "preview-1",
      started_at: new Date(now - 3 * 3600 * 1000).toISOString(),
      finished_at: new Date(now - 3 * 3600 * 1000 + 115000).toISOString(),
      duration_seconds: 115,
      status: "success",
      trigger_source: "github_actions",
      articles_fetched: 80,
      articles_upserted: 28,
      jobs_fetched: 32,
      jobs_upserted: 6,
      r2_images_uploaded: 21,
      r2_pdfs_mirrored: 2,
      algolia_records_synced: 118,
      telegram_sent: true,
      llm_usage: { "gemini-3.5-flash": 6, "gemini-3.5-flash-lite": 1 },
      failed_sources: [],
      error_summary: null,
    },
    {
      id: "preview-2",
      started_at: new Date(now - 27 * 3600 * 1000).toISOString(),
      finished_at: new Date(now - 27 * 3600 * 1000 + 142000).toISOString(),
      duration_seconds: 142,
      status: "partial",
      trigger_source: "github_actions",
      articles_fetched: 75,
      articles_upserted: 24,
      jobs_fetched: 25,
      jobs_upserted: 4,
      r2_images_uploaded: 18,
      r2_pdfs_mirrored: 1,
      algolia_records_synced: 110,
      telegram_sent: true,
      llm_usage: {
        "gemini-3.5-flash": 4,
        "nvidia/nemotron-3-ultra-550b-a55b": 2,
        "openai/gpt-oss-120b": 1,
      },
      failed_sources: ["UKSSSC Official Portal"],
      error_summary: null,
    },
  ];
}

function aggregateLlmBreakdown(
  runs: PipelineRunRow[]
): Array<{ provider: string; count: number; percent: number }> {
  const buckets: Record<string, number> = {
    Gemini: 0,
    "NVIDIA NIM": 0,
    Groq: 0,
    "Keyword Fallback": 0,
  };

  for (const run of runs) {
    for (const [modelName, count] of Object.entries(run.llm_usage || {})) {
      const lower = modelName.toLowerCase();
      const val = Number(count) || 0;
      if (lower.includes("gemini")) buckets.Gemini += val;
      else if (lower.includes("nvidia") || lower.includes("nemotron"))
        buckets["NVIDIA NIM"] += val;
      else if (lower.includes("groq") || lower.includes("gpt-oss"))
        buckets.Groq += val;
      else if (lower.includes("keyword")) buckets["Keyword Fallback"] += val;
    }
  }

  const total = Object.values(buckets).reduce((acc, n) => acc + n, 0);
  return Object.entries(buckets).map(([provider, count]) => ({
    provider,
    count,
    percent: total > 0 ? Math.round((count / total) * 100) : 0,
  }));
}

async function checkUpstashRedis(): Promise<{ ok: boolean; label: string }> {
  const url = (process.env.UPSTASH_REDIS_REST_URL || "").replace(/\/+$/, "");
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || "";
  if (!url || !token) {
    return { ok: false, label: "Not Configured" };
  }
  try {
    const resp = await fetch(`${url}/ping`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    return resp.ok
      ? { ok: true, label: "Connected" }
      : { ok: false, label: `HTTP ${resp.status}` };
  } catch {
    return { ok: false, label: "Unreachable" };
  }
}

export async function getAdminHealthSummary(): Promise<AdminHealthSummary> {
  const supabaseUrl =
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    "";

  const redisStatus = await checkUpstashRedis();

  if (!supabaseUrl || !serviceKey) {
    if (process.env.NODE_ENV !== "production") {
      const previewRuns = getPreviewRuns();
      return {
        previewMode: true,
        overallState: "Operational",
        lastSyncedAt: previewRuns[0]?.started_at || null,
        activeArticlesCount: 38,
        activeJobsCount: 16,
        activePushDevicesCount: 14,
        subscribersSummary: {
          activeTotal: 42,
          dailyBriefOptIns: 37,
          govtJobsOptIns: 31,
        },
        services: {
          supabase: { ok: true, label: "Preview Mode" },
          redis: redisStatus.ok ? redisStatus : { ok: true, label: "Preview Mode" },
          pipeline: { ok: true, label: "Success (Preview)" },
          telegram: { ok: true, label: "Delivered (Preview)" },
        },
        llmBreakdown: aggregateLlmBreakdown(previewRuns),
        runs: previewRuns,
      };
    }

    return {
      previewMode: false,
      overallState: "Down",
      lastSyncedAt: null,
      activeArticlesCount: 0,
      activeJobsCount: 0,
      activePushDevicesCount: 0,
      subscribersSummary: {
        activeTotal: 0,
        dailyBriefOptIns: 0,
        govtJobsOptIns: 0,
      },
      services: {
        supabase: { ok: false, label: "Not Configured" },
        redis: redisStatus,
        pipeline: { ok: false, label: "Unknown" },
        telegram: { ok: false, label: "Unknown" },
      },
      llmBreakdown: aggregateLlmBreakdown([]),
      runs: [],
    };
  }

  try {
    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false },
    });

    const nowIso = new Date().toISOString();
    const [
      runsRes,
      articlesCountRes,
      jobsCountRes,
      subTotalRes,
      subBriefRes,
      subJobsRes,
      pushDevicesRes,
    ] = await Promise.all([
      supabase
        .from("pipeline_runs")
        .select("*")
        .order("started_at", { ascending: false })
        .limit(14),
      supabase
        .from("articles")
        .select("id", { count: "exact", head: true })
        .eq("is_hidden", false)
        .gt("expires_at", nowIso),
      supabase
        .from("govt_jobs")
        .select("id", { count: "exact", head: true })
        .eq("is_hidden", false),
      supabase
        .from("subscribers")
        .select("id", { count: "exact", head: true })
        .eq("is_active", true),
      supabase
        .from("subscribers")
        .select("id", { count: "exact", head: true })
        .eq("is_active", true)
        .eq("wants_daily_brief", true),
      supabase
        .from("subscribers")
        .select("id", { count: "exact", head: true })
        .eq("is_active", true)
        .eq("wants_govt_jobs", true),
      supabase
        .from("push_subscriptions")
        .select("id", { count: "exact", head: true })
        .eq("is_active", true),
    ]);

    const supabaseOk = !articlesCountRes.error && !jobsCountRes.error;
    const runs = (runsRes.data || []) as PipelineRunRow[];
    const latestRun = runs[0] || null;
    const lastSyncedAt = latestRun?.finished_at || latestRun?.started_at || null;

    let isStale = false;
    if (lastSyncedAt) {
      const ageHours =
        (Date.now() - new Date(lastSyncedAt).getTime()) / (1000 * 60 * 60);
      isStale = ageHours > 30;
    }

    let overallState: AdminHealthSummary["overallState"] = "Operational";
    if (!supabaseOk || latestRun?.status === "failed") {
      overallState = "Down";
    } else if (isStale || !latestRun) {
      overallState = "Stale";
    } else if (latestRun.status === "partial" || !redisStatus.ok) {
      overallState = "Degraded";
    }

    const pipelineLabel = latestRun
      ? `${latestRun.status.toUpperCase()}${isStale ? " (Stale)" : ""}`
      : runsRes.error
      ? "Table Missing"
      : "No Runs Yet";

    return {
      previewMode: false,
      overallState,
      lastSyncedAt,
      activeArticlesCount: articlesCountRes.count ?? 0,
      activeJobsCount: jobsCountRes.count ?? 0,
      activePushDevicesCount: pushDevicesRes.error ? 0 : (pushDevicesRes.count ?? 0),
      subscribersSummary: {
        activeTotal: subTotalRes.count ?? 0,
        dailyBriefOptIns: subBriefRes.count ?? 0,
        govtJobsOptIns: subJobsRes.count ?? 0,
      },
      services: {
        supabase: { ok: supabaseOk, label: supabaseOk ? "Connected" : "Error" },
        redis: redisStatus,
        pipeline: {
          ok: Boolean(latestRun && latestRun.status !== "failed" && !isStale),
          label: pipelineLabel,
        },
        telegram: {
          ok: Boolean(latestRun?.telegram_sent),
          label: latestRun?.telegram_sent ? "Delivered" : "Not Sent",
        },
      },
      llmBreakdown: aggregateLlmBreakdown(runs),
      runs,
    };
  } catch {
    return {
      previewMode: false,
      overallState: "Down",
      lastSyncedAt: null,
      activeArticlesCount: 0,
      activeJobsCount: 0,
      activePushDevicesCount: 0,
      subscribersSummary: {
        activeTotal: 0,
        dailyBriefOptIns: 0,
        govtJobsOptIns: 0,
      },
      services: {
        supabase: { ok: false, label: "Connection Failed" },
        redis: redisStatus,
        pipeline: { ok: false, label: "Unavailable" },
        telegram: { ok: false, label: "Unavailable" },
      },
      llmBreakdown: aggregateLlmBreakdown([]),
      runs: [],
    };
  }
}
