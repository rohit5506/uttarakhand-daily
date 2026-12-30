import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { ipAddress } from "@vercel/functions";
import { NextResponse } from "next/server";

let cachedRatelimit: Ratelimit | null | undefined;

function getRatelimit(): Ratelimit | null {
  if (cachedRatelimit !== undefined) return cachedRatelimit;

  const url = (process.env.UPSTASH_REDIS_REST_URL || "").trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || "").trim();

  if (!url || !token || !/^https?:\/\//i.test(url)) {
    cachedRatelimit = null;
    return null;
  }

  const redis = new Redis({ url, token });
  cachedRatelimit = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(30, "1 m"),
    prefix: "rl:api",
    timeout: 1500,
    analytics: false,
  });
  return cachedRatelimit;
}

/**
 * Apply sliding-window rate limiting (30 req / 1 min / IP) to public read routes.
 * - Skips Next.js RSC prefetch requests (`rsc: 1`).
 * - Fails open if Redis is unconfigured or temporarily unavailable.
 * - Returns a 429 NextResponse with `Retry-After` when limited, otherwise `null`.
 */
export async function checkRateLimit(
  request: Request
): Promise<NextResponse | null> {
  if (request.headers.get("rsc") === "1") {
    return null;
  }

  const ratelimit = getRatelimit();
  if (!ratelimit) {
    return null;
  }

  const clientIp = ipAddress(request) || "127.0.0.1";

  try {
    const { success, reset } = await ratelimit.limit(clientIp);
    if (!success) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((reset - Date.now()) / 1000)
      );
      return NextResponse.json(
        { error: "Too many requests. Please slow down and try again shortly." },
        {
          status: 429,
          headers: {
            "Retry-After": String(retryAfterSeconds),
          },
        }
      );
    }
    return null;
  } catch (error) {
    // Fail open on public read routes so Redis blips never lock out readers.
    console.warn("[ratelimit] Failing open after error:", error);
    return null;
  }
}
