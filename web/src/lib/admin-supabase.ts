import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function getServiceSupabaseClient(): SupabaseClient | null {
  const url =
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    "";

  if (!url || !serviceKey) {
    return null;
  }

  return createClient(url, serviceKey, {
    auth: { persistSession: false },
  });
}

export async function invalidatePublicFeedCaches(): Promise<void> {
  const url = (process.env.UPSTASH_REDIS_REST_URL || "").replace(/\/+$/, "");
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || "";
  if (!url || !token || !/^https?:\/\//i.test(url)) return;

  const knownKeys = [
    "feed:latest:all",
    "feed:latest:haldwani-local",
    "feed:latest:government",
    "feed:latest:good-news",
    "feed:latest:alerts",
    "feed:latest:development",
    "feed:latest:local",
    "jobs:latest:all",
    "jobs:latest:vacancy",
    "jobs:latest:admit-card",
    "jobs:latest:result",
    "jobs:latest:answer-key",
    "jobs:latest:syllabus-notice",
    "districts:counts",
    "brief:latest",
  ];

  try {
    await fetch(`${url}/del/${knownKeys.map(encodeURIComponent).join("/")}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
  } catch {
    // Cache invalidation is best-effort
  }
}
