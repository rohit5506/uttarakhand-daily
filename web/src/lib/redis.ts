import { categoryToSlug } from "./types";

export const FEED_CACHE_TTL_SECONDS = 3600; // 1 hour

export function buildFeedCacheKey(category: string | null): string {
  if (!category || category.toLowerCase() === "all") {
    return "feed:latest:all";
  }
  return `feed:latest:${categoryToSlug(category)}`;
}

export function buildJobsCacheKey(type: string | null): string {
  if (!type || type.toLowerCase() === "all") {
    return "jobs:latest:all";
  }
  return `jobs:latest:${categoryToSlug(type)}`;
}

function getRedisConfig(): { url: string; token: string } | null {
  const url = (process.env.UPSTASH_REDIS_REST_URL || "").replace(/\/+$/, "");
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || "";
  if (!url || !token) return null;
  return { url, token };
}

export async function redisGet<T>(key: string): Promise<T | null> {
  const config = getRedisConfig();
  if (!config) return null;

  try {
    const response = await fetch(
      `${config.url}/get/${encodeURIComponent(key)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${config.token}`,
        },
        cache: "no-store",
      }
    );

    if (!response.ok) return null;
    const data = (await response.json()) as { result?: string | null };
    if (!data.result) return null;

    return JSON.parse(data.result) as T;
  } catch (error) {
    console.warn(`[redis] GET failed for ${key}:`, error);
    return null;
  }
}

export async function redisSet(
  key: string,
  value: unknown,
  ttlSeconds: number = FEED_CACHE_TTL_SECONDS
): Promise<boolean> {
  const config = getRedisConfig();
  if (!config) return false;

  try {
    const serialized = JSON.stringify(value);
    const response = await fetch(`${config.url}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([["SET", key, serialized, "EX", ttlSeconds]]),
      cache: "no-store",
    });

    return response.ok;
  } catch (error) {
    console.warn(`[redis] SET failed for ${key}:`, error);
    return false;
  }
}
