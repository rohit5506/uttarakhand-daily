"""Upstash Redis REST API cache invalidation helpers."""

from __future__ import annotations

import logging

import httpx

from backend.config import (
    BRIEF_CACHE_KEY,
    CACHE_KEYS,
    HTTP_TIMEOUT_SECONDS,
    JOBS_CACHE_KEYS,
    get_upstash_redis_token,
    get_upstash_redis_url,
)

logger = logging.getLogger(__name__)


def _scan_keys_by_pattern(
    client: httpx.Client,
    base_url: str,
    headers: dict[str, str],
    pattern: str,
) -> list[str]:
    """Scan Redis keys matching `pattern` using SCAN (never blocking KEYS *)."""
    matched: list[str] = []
    cursor = "0"

    for _ in range(10):  # bounded safety cap
        resp = client.post(
            f"{base_url}/pipeline",
            headers=headers,
            json=[["SCAN", cursor, "MATCH", pattern, "COUNT", 100]],
            timeout=HTTP_TIMEOUT_SECONDS,
        )
        resp.raise_for_status()
        data = resp.json()
        if not data or not isinstance(data, list) or "result" not in data[0]:
            break
        result = data[0]["result"]
        if not isinstance(result, list) or len(result) < 2:
            break
        cursor = str(result[0])
        keys = result[1]
        if isinstance(keys, list):
            matched.extend(str(k) for k in keys)
        if cursor == "0":
            break

    return matched


def invalidate_feed_cache(
    keys: tuple[str, ...] = CACHE_KEYS,
    patterns: tuple[str, ...] = (),
) -> bool:
    """Delete cached keys (and optional wildcard patterns) via Upstash Redis REST."""
    base_url = get_upstash_redis_url()
    token = get_upstash_redis_token()

    if not base_url or not token:
        logger.warning(
            "Upstash Redis env vars not configured; skipping cache invalidation."
        )
        return False

    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }

    try:
        with httpx.Client(timeout=HTTP_TIMEOUT_SECONDS) as client:
            all_keys: list[str] = list(keys)
            for pattern in patterns:
                all_keys.extend(_scan_keys_by_pattern(client, base_url, headers, pattern))

            deduped_keys = list(dict.fromkeys(all_keys))
            if not deduped_keys:
                return True

            response = client.post(
                f"{base_url}/pipeline",
                headers=headers,
                json=[["DEL", *deduped_keys]],
            )
            response.raise_for_status()
        logger.info("Invalidated %d Upstash Redis cache keys.", len(deduped_keys))
        return True
    except httpx.HTTPError as exc:
        logger.warning("Failed to invalidate Upstash Redis cache: %s", exc)
        return False


def invalidate_news_and_brief_cache() -> bool:
    """Invalidate `feed:*`, `districts:*`, and `brief:latest` cache keys."""
    return invalidate_feed_cache(
        keys=(*CACHE_KEYS, BRIEF_CACHE_KEY),
        patterns=("feed:*", "districts:*"),
    )


def invalidate_jobs_cache() -> bool:
    """Delete cached `jobs:latest:*` keys via the Upstash Redis REST API."""
    return invalidate_feed_cache(JOBS_CACHE_KEYS)
