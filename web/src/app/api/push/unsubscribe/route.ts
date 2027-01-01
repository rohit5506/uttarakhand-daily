import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { ipAddress } from "@vercel/functions";
import { NextResponse } from "next/server";
import { z } from "zod";

import { getServiceSupabaseClient } from "@/lib/admin-supabase";
import { isValidPushEndpoint } from "@/lib/push-validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const unsubscribeSchema = z.object({
  endpoint: z.string().trim().min(10).max(2048),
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
          { error: "Too many requests. Please try again later." },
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

  const parsed = unsubscribeSchema.safeParse(body);
  if (!parsed.success || !isValidPushEndpoint(parsed.data.endpoint)) {
    return NextResponse.json(
      { error: "Invalid push endpoint." },
      { status: 400 }
    );
  }

  const supabase = getServiceSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ ok: true });
  }

  await supabase
    .from("push_subscriptions")
    .update({ is_active: false })
    .eq("endpoint", parsed.data.endpoint);

  // Never reveal whether an endpoint existed in DB
  return NextResponse.json({ ok: true });
}
