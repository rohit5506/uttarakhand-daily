import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { ipAddress } from "@vercel/functions";
import { NextResponse } from "next/server";
import { z } from "zod";

import {
  createAdminSessionCookie,
  verifyAdminCredentials,
} from "@/lib/admin-auth";

const loginSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(128),
});

let cachedLoginRatelimit: Ratelimit | null | undefined;

function getLoginRatelimit(): Ratelimit | null {
  if (cachedLoginRatelimit !== undefined) return cachedLoginRatelimit;

  const url = (process.env.UPSTASH_REDIS_REST_URL || "").trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || "").trim();

  if (!url || !token || !/^https?:\/\//i.test(url)) {
    cachedLoginRatelimit = null;
    return null;
  }

  const redis = new Redis({ url, token });
  cachedLoginRatelimit = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(5, "15 m"),
    prefix: "rl:admin-login",
    timeout: 1500,
    analytics: false,
  });
  return cachedLoginRatelimit;
}

export async function POST(request: Request) {
  const ratelimit = getLoginRatelimit();
  if (ratelimit) {
    const clientIp = ipAddress(request) || "127.0.0.1";
    try {
      const { success, reset } = await ratelimit.limit(clientIp);
      if (!success) {
        const retryAfter = Math.max(1, Math.ceil((reset - Date.now()) / 1000));
        return NextResponse.json(
          { error: "Too many login attempts. Please try again later." },
          { status: 429, headers: { "Retry-After": String(retryAfter) } }
        );
      }
    } catch {
      // Continue if Redis is temporarily unreachable
    }
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload" },
      { status: 400 }
    );
  }

  const parsed = loginSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid username or password" },
      { status: 400 }
    );
  }

  const { username, password } = parsed.data;
  if (!verifyAdminCredentials(username, password)) {
    return NextResponse.json(
      { error: "Invalid username or password" },
      { status: 401 }
    );
  }

  await createAdminSessionCookie(username);
  return NextResponse.json({ ok: true });
}
