import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { ipAddress } from "@vercel/functions";
import { NextResponse } from "next/server";
import { z } from "zod";

import { verifyAdminSession } from "@/lib/admin-auth";

const syncBodySchema = z.object({
  mode: z.enum(["full", "jobs_only", "dry_run"]).default("full"),
});

let cachedSyncRatelimit: Ratelimit | null | undefined;

function getSyncRatelimit(): Ratelimit | null {
  if (cachedSyncRatelimit !== undefined) return cachedSyncRatelimit;

  const url = (process.env.UPSTASH_REDIS_REST_URL || "").trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || "").trim();

  if (!url || !token || !/^https?:\/\//i.test(url)) {
    cachedSyncRatelimit = null;
    return null;
  }

  const redis = new Redis({ url, token });
  cachedSyncRatelimit = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(1, "120 s"),
    prefix: "rl:admin-sync",
    timeout: 1500,
    analytics: false,
  });
  return cachedSyncRatelimit;
}

function getGithubActionsConfig() {
  const pat = (process.env.GITHUB_PAT_ACTIONS || "").trim();
  const owner = (process.env.GITHUB_REPO_OWNER || "").trim();
  const repo = (process.env.GITHUB_REPO_NAME || "").trim();
  const workflowFile = (
    process.env.GITHUB_WORKFLOW_FILE || "daily-ingest.yml"
  ).trim();
  const ref = (process.env.GITHUB_WORKFLOW_REF || "main").trim();

  if (!pat || !owner || !repo) {
    return null;
  }
  return { pat, owner, repo, workflowFile, ref };
}

export async function GET() {
  const session = await verifyAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cfg = getGithubActionsConfig();
  if (!cfg) {
    return NextResponse.json({
      configured: false,
      runs: [],
    });
  }

  try {
    const resp = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/actions/workflows/${encodeURIComponent(cfg.workflowFile)}/runs?per_page=3`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${cfg.pat}`,
          "X-GitHub-Api-Version": "2022-11-28",
        },
        cache: "no-store",
      }
    );

    if (!resp.ok) {
      return NextResponse.json(
        { configured: true, runs: [], error: "Unable to load recent runs." },
        { status: 502 }
      );
    }

    const data = (await resp.json()) as {
      workflow_runs?: Array<{
        id: number;
        status: string;
        conclusion: string | null;
        created_at: string;
        html_url: string;
      }>;
    };

    const runs = (data.workflow_runs || []).slice(0, 3).map((run) => ({
      id: run.id,
      status: run.status,
      conclusion: run.conclusion,
      created_at: run.created_at,
      html_url: run.html_url,
    }));

    return NextResponse.json({ configured: true, runs });
  } catch {
    return NextResponse.json(
      { configured: true, runs: [], error: "Unable to reach GitHub Actions." },
      { status: 502 }
    );
  }
}

export async function POST(request: Request) {
  const session = await verifyAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cfg = getGithubActionsConfig();
  if (!cfg) {
    return NextResponse.json(
      {
        error:
          "GitHub Actions trigger is not configured (missing GITHUB_PAT_ACTIONS, GITHUB_REPO_OWNER, or GITHUB_REPO_NAME).",
      },
      { status: 503 }
    );
  }

  const ratelimit = getSyncRatelimit();
  if (ratelimit) {
    const clientIp = ipAddress(request) || "127.0.0.1";
    try {
      const { success, reset } = await ratelimit.limit(clientIp);
      if (!success) {
        const retryAfter = Math.max(1, Math.ceil((reset - Date.now()) / 1000));
        return NextResponse.json(
          {
            error: `Sync cooldown active. Please wait ${retryAfter}s before triggering again.`,
          },
          { status: 429, headers: { "Retry-After": String(retryAfter) } }
        );
      }
    } catch {
      // Continue if Redis is temporarily unreachable
    }
  }

  let rawBody: unknown = {};
  try {
    const text = await request.text();
    if (text.trim()) {
      rawBody = JSON.parse(text);
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = syncBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid sync mode." }, { status: 400 });
  }

  const { mode } = parsed.data;

  try {
    const resp = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/actions/workflows/${encodeURIComponent(cfg.workflowFile)}/dispatches`,
      {
        method: "POST",
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${cfg.pat}`,
          "X-GitHub-Api-Version": "2022-11-28",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ref: cfg.ref,
          inputs: { mode },
        }),
        cache: "no-store",
      }
    );

    if (resp.status === 204) {
      return NextResponse.json({ ok: true, mode });
    }

    return NextResponse.json(
      { error: "GitHub Actions rejected the workflow dispatch request." },
      { status: 502 }
    );
  } catch {
    return NextResponse.json(
      { error: "Failed to contact GitHub Actions API." },
      { status: 502 }
    );
  }
}
