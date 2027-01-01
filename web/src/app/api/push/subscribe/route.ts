import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { ipAddress } from "@vercel/functions";
import { NextResponse } from "next/server";
import { z } from "zod";

import { getServiceSupabaseClient } from "@/lib/admin-supabase";
import {
  isValidAuthSecret,
  isValidP256dhKey,
  isValidPushEndpoint,
} from "@/lib/push-validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const subscribeSchema = z.object({
  endpoint: z.string().trim().min(10).max(2048),
  keys: z.object({
    p256dh: z.string().trim().min(40).max(200),
    auth: z.string().trim().min(16).max(64),
  }),
  expirationTime: z.number().finite().nullable().optional(),
  wants_new_jobs: z.boolean().optional().default(true),
  wants_closing_soon: z.boolean().optional().default(true),
});

let cachedLimiter: Ratelimit | null | undefined;

function getPushLimiter(): Ratelimit | null {
  if (cachedLimiter !== undefined) return cachedLimiter;
  const url = (process.env.UPSTASH_REDIS_REST_URL || "").trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || "").trim();
  if (!url || !token || !/^https?:\/\//i.test(url)) {
    cachedLimiter = null;
    return null;
  }
  cachedLimiter = new Ratelimit({
    redis: new Redis({ url, token }),
    limiter: Ratelimit.slidingWindow(10, "15 m"),
    prefix: "rl:push-sub",
    timeout: 1500,
    analytics: false,
  });
  return cachedLimiter;
}

export async function POST(request: Request) {
  const limiter = getPushLimiter();
  if (limiter) {
    try {
      const ip = ipAddress(request) || "127.0.0.1";
      const { success, reset } = await limiter.limit(ip);
      if (!success) {
        const retryAfter = Math.max(1, Math.ceil((reset - Date.now()) / 1000));
        return NextResponse.json(
          { error: "Too many subscription requests. Please try again later." },
          { status: 429, headers: { "Retry-After": String(retryAfter) } }
        );
      }
    } catch {
      // Fail open on transient Redis blips
    }
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = subscribeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Malformed push subscription payload." },
      { status: 400 }
    );
  }

  const { endpoint, keys, expirationTime, wants_new_jobs, wants_closing_soon } =
    parsed.data;

  if (!isValidPushEndpoint(endpoint)) {
    return NextResponse.json(
      { error: "Unsupported or invalid push endpoint." },
      { status: 400 }
    );
  }
  if (!isValidP256dhKey(keys.p256dh) || !isValidAuthSecret(keys.auth)) {
    return NextResponse.json(
      { error: "Invalid Web Push encryption keys." },
      { status: 400 }
    );
  }

  const supabase = getServiceSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Push storage is not configured on this environment." },
      { status: 503 }
    );
  }

  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
      wants_new_jobs,
      wants_closing_soon,
      is_active: true,
      expiration_time:
        typeof expirationTime === "number" ? Math.floor(expirationTime) : null,
      last_seen_at: new Date().toISOString(),
    },
    { onConflict: "endpoint" }
  );

  if (error) {
    console.warn("[api/push/subscribe] Failed to save subscription:", error.code);
    return NextResponse.json(
      { error: "Could not save push subscription." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
