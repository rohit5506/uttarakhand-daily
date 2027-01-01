"""Supabase PostgreSQL helpers for article deduplication and upserts."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import logging
from typing import Any

from supabase import Client, create_client

from backend.config import get_supabase_service_key, get_supabase_url

logger = logging.getLogger(__name__)


def _create_supabase_client() -> Client:
    url = get_supabase_url()
    key = get_supabase_service_key()
    if not url or not key:
        raise RuntimeError(
            "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment."
        )
    return create_client(url, key)


def get_existing_urls(urls: list[str], limit: int = 500) -> set[str]:
    """Return the subset of `urls` already present in `public.articles`.

    Fetches recent `original_url` rows in one query instead of passing long
    Google News URLs inside a GET `IN (...)` header, avoiding PostgREST
    request-header-size limits (PGRSTX00).
    """
    if not urls:
        return set()

    target_urls = set(urls)
    client = _create_supabase_client()
    response = (
        client.table("articles")
        .select("original_url")
        .order("published_at", desc=True)
        .limit(limit)
        .execute()
    )
    return {
        str(row["original_url"])
        for row in (response.data or [])
        if row.get("original_url") in target_urls
    }


def upsert_articles(records: list[dict[str, Any]]) -> int:
    """Upsert processed articles into `public.articles` keyed on `original_url`."""
    if not records:
        return 0

    client = _create_supabase_client()
    # Preserve existing rows' stable slugs, cluster_id, topic_slug, and /admin overrides
    response = (
        client.table("articles")
        .upsert(records, on_conflict="original_url", ignore_duplicates=True)
        .execute()
    )
    count = len(response.data or [])
    logger.info("Upserted %d articles into Supabase.", count)
    return count


def get_active_developing_articles(limit: int = 30) -> list[dict[str, Any]]:
    """Return active `developing` stories for follow-up update detection.

    Gracefully returns an empty list if the new columns have not yet been
    applied in Supabase via `ALTER TABLE`.
    """
    try:
        client = _create_supabase_client()
        response = (
            client.table("articles")
            .select("id,headline,summary,published_at,expires_at")
            .eq("importance_tier", "developing")
            .order("published_at", desc=True)
            .limit(limit)
            .execute()
        )
        return list(response.data or [])
    except Exception as exc:
        logger.warning(
            "Skipping active developing stories lookup (%s). "
            "Run ALTER TABLE in supabase/schema.sql if not applied yet.",
            exc,
        )
        return []


def update_developing_article(
    article_id: str,
    *,
    summary: str,
    published_at: str,
    expires_at: str,
) -> bool:
    """Refresh summary, published_at, and extend expires_at for a developing story."""
    try:
        client = _create_supabase_client()
        client.table("articles").update(
            {
                "summary": summary,
                "published_at": published_at,
                "expires_at": expires_at,
            }
        ).eq("id", article_id).execute()
        logger.info("Updated developing story %s (extended expires_at=%s).", article_id, expires_at)
        return True
    except Exception as exc:
        logger.warning("Failed to update developing story %s: %s", article_id, exc)
        return False


def get_existing_job_urls(urls: list[str], limit: int = 500) -> set[str]:
    """Return the subset of `urls` already present in `public.govt_jobs`."""
    if not urls:
        return set()

    target_urls = set(urls)
    client = _create_supabase_client()
    response = (
        client.table("govt_jobs")
        .select("apply_url")
        .order("published_at", desc=True)
        .limit(limit)
        .execute()
    )
    return {
        str(row["apply_url"])
        for row in (response.data or [])
        if row.get("apply_url") in target_urls
    }


def upsert_jobs(records: list[dict[str, Any]]) -> int:
    """Upsert processed govt job updates into `public.govt_jobs` keyed on `apply_url`."""
    if not records:
        return 0

    client = _create_supabase_client()
    # Preserve existing rows' stable slugs, lifecycle dates, age fields, and /admin overrides
    response = (
        client.table("govt_jobs")
        .upsert(records, on_conflict="apply_url", ignore_duplicates=True)
        .execute()
    )
    count = len(response.data or [])
    logger.info("Upserted %d govt job updates into Supabase.", count)
    return count


def upsert_daily_brief(brief: dict[str, Any]) -> bool:
    """Upsert the 'Today in 60 Seconds' brief keyed on `brief_date`."""
    if not brief:
        return False

    client = _create_supabase_client()
    client.table("daily_briefs").upsert(
        brief, on_conflict="brief_date"
    ).execute()
    logger.info("Upserted daily brief for %s into Supabase.", brief.get("brief_date"))
    return True


def get_recent_articles_for_search(limit: int = 100) -> list[dict[str, Any]]:
    """Fetch recent active articles (including UUID `id`) for Algolia indexing."""
    try:
        client = _create_supabase_client()
        response = (
            client.table("articles")
            .select(
                "id,slug,cluster_id,topic_slug,headline,headline_hi,summary,category,district,"
                "source_name,author_name,original_url,image_url,published_at,is_hidden"
            )
            .order("published_at", desc=True)
            .limit(limit)
            .execute()
        )
        return list(response.data or [])
    except Exception as exc:
        logger.warning("Failed to fetch articles for Algolia sync: %s", exc)
        return []


def get_recent_jobs_for_search(limit: int = 100) -> list[dict[str, Any]]:
    """Fetch recent govt jobs (including UUID `id`) for Algolia indexing."""
    try:
        client = _create_supabase_client()
        response = (
            client.table("govt_jobs")
            .select(
                "id,slug,title,summary,organization,update_type,vacancies,"
                "qualification,last_date,apply_url,mirrored_pdf_url,published_at,is_hidden"
            )
            .order("published_at", desc=True)
            .limit(limit)
            .execute()
        )
        return list(response.data or [])
    except Exception as exc:
        logger.warning("Failed to fetch govt jobs for Algolia sync: %s", exc)
        return []


def insert_pipeline_run(record: dict[str, Any]) -> bool:
    """Insert a pipeline health log row into `pipeline_runs`."""
    try:
        client = _create_supabase_client()
        client.table("pipeline_runs").insert(record).execute()
        logger.info(
            "Logged pipeline_runs entry (status=%s, duration=%ss).",
            record.get("status"),
            record.get("duration_seconds"),
        )
        return True
    except Exception as exc:
        logger.warning("Failed to log pipeline run to Supabase: %s", exc)
        return False


def prune_old_pipeline_runs(days: int = 90) -> None:
    """Delete `pipeline_runs` rows older than `days` days."""
    try:
        cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
        client = _create_supabase_client()
        client.table("pipeline_runs").delete().lt("started_at", cutoff).execute()
    except Exception as exc:
        logger.warning("Failed to prune old pipeline_runs rows: %s", exc)


def get_active_subscribers() -> list[dict[str, Any]]:
    """Fetch active email subscribers (server-side only; never log raw emails)."""
    try:
        client = _create_supabase_client()
        response = (
            client.table("subscribers")
            .select("email,wants_daily_brief,wants_govt_jobs,unsubscribe_token")
            .eq("is_active", True)
            .execute()
        )
        return list(response.data or [])
    except Exception as exc:
        logger.warning("Failed to fetch active subscribers: %s", exc)
        return []
