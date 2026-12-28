"""Upstash Redis REST API cache invalidation helpers."""

from __future__ import annotations

import logging

import httpx

from backend.config import (
    CACHE_KEYS,
    HTTP_TIMEOUT_SECONDS,
    JOBS_CACHE_KEYS,
    get_upstash_redis_token,
    get_upstash_redis_url,
)

logger = logging.getLogger(__name__)


def invalidate_feed_cache(keys: tuple[str, ...] = CACHE_KEYS) -> bool:
    """Delete cached `feed:latest:*` keys via the Upstash Redis REST API.

    Uses a deterministic key list instead of `KEYS *` for O(1) predictable cleanup.
    """
    base_url = get_upstash_redis_url()
    token = get_upstash_redis_token()

    if not base_url or not token:
        logger.warning(
            "Upstash Redis env vars not configured; skipping cache invalidation."
        )
        return False

    try:
        response = httpx.post(
            f"{base_url}/pipeline",
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
            },
            json=[["DEL", *keys]],
            timeout=HTTP_TIMEOUT_SECONDS,
        )
        response.raise_for_status()
        logger.info("Invalidated %d Upstash Redis feed cache keys.", len(keys))
        return True
    except httpx.HTTPError as exc:
        logger.warning("Failed to invalidate Upstash Redis cache: %s", exc)
        return False


def invalidate_jobs_cache() -> bool:
    """Delete cached `jobs:latest:*` keys via the Upstash Redis REST API."""
    return invalidate_feed_cache(JOBS_CACHE_KEYS)
