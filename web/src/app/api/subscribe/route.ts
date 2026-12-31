import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { ipAddress } from "@vercel/functions";
import { NextResponse } from "next/server";
import { z } from "zod";

const subscribeSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  wants_daily_brief: z.boolean().default(true),
  wants_govt_jobs: z.boolean().default(true),
  token: z.string().trim().min(1).max(2048),
});

let cachedSubscribeRatelimit: Ratelimit | null | undefined;

function getSubscribeRatelimit(): Ratelimit | null {
  if (cachedSubscribeRatelimit !== undefined) return cachedSubscribeRatelimit;

  const url = (process.env.UPSTASH_REDIS_REST_URL || "").trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || "").trim();

  if (!url || !token || !/^https?:\/\//i.test(url)) {
    cachedSubscribeRatelimit = null;
    return null;
  }

  const redis = new Redis({ url, token });
  cachedSubscribeRatelimit = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(5, "10 m"),
    prefix: "rl:subscribe",
    timeout: 1500,
    analytics: false,
  });
  return cachedSubscribeRatelimit;
}

async function verifyTurnstile(token: string, clientIp: string): Promise<boolean> {
  const secretKey = (process.env.TURNSTILE_SECRET_KEY || "").trim();
  if (!secretKey) return false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const formData = new URLSearchParams();
    formData.set("secret", secretKey);
    formData.set("response", token);
    if (clientIp && clientIp !== "127.0.0.1") {
      formData.set("remoteip", clientIp);
    }

    const resp = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: formData.toString(),
        signal: controller.signal,
        cache: "no-store",
      }
    );

    if (!resp.ok) return false;
    const data = (await resp.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(request: Request) {
  const clientIp = ipAddress(request) || "127.0.0.1";
  const ratelimit = getSubscribeRatelimit();
  if (ratelimit) {
    try {
      const { success, reset } = await ratelimit.limit(clientIp);
      if (!success) {
        const retryAfter = Math.max(1, Math.ceil((reset - Date.now()) / 1000));
        return NextResponse.json(
          { error: "Too many subscription attempts. Please try again later." },
          { status: 429, headers: { "Retry-After": String(retryAfter) } }
        );
      }
    } catch {
      // Fail open if Redis is temporarily unavailable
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
      { error: "Please enter a valid email address and complete verification." },
      { status: 400 }
    );
  }

  const { email, wants_daily_brief, wants_govt_jobs, token } = parsed.data;
  if (!wants_daily_brief && !wants_govt_jobs) {
    return NextResponse.json(
      { error: "Please select at least one alert preference." },
      { status: 400 }
    );
  }

  const turnstileOk = await verifyTurnstile(token, clientIp);
  if (!turnstileOk) {
    return NextResponse.json(
      { error: "Security verification failed or expired. Please try again." },
      { status: 403 }
    );
  }

  const supabaseUrl =
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    "";

  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json(
      { error: "Subscription service is not configured yet." },
      { status: 503 }
    );
  }

  try {
    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false },
    });

    const { data: existing } = await supabase
      .from("subscribers")
      .select("unsubscribe_token")
      .eq("email", email)
      .maybeSingle();

    const unsubscribeToken =
      (existing?.unsubscribe_token as string | undefined) ||
      crypto.randomBytes(24).toString("base64url");

    const { error } = await supabase.from("subscribers").upsert(
      {
        email,
        wants_daily_brief,
        wants_govt_jobs,
        is_active: true,
        unsubscribe_token: unsubscribeToken,
      },
      { onConflict: "email" }
    );

    if (error) {
      return NextResponse.json(
        { error: "Could not save your subscription. Please try again." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      message: "Subscribed! You are all set for Uttarakhand Daily updates.",
    });
  } catch {
    return NextResponse.json(
      { error: "Could not save your subscription. Please try again." },
      { status: 500 }
    );
  }
}
