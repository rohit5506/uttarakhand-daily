"""Algolia instant search indexer (SDK v4) for articles and govt jobs."""

from __future__ import annotations

import logging
from typing import Any

from backend.config import (
    get_algolia_admin_key,
    get_algolia_app_id,
    get_algolia_index_name,
)

logger = logging.getLogger(__name__)

_MAX_SUMMARY_LEN = 500


def _clip(value: Any, max_len: int = _MAX_SUMMARY_LEN) -> str:
    text = str(value or "").strip()
    return text[:max_len]


def build_article_record(article: dict[str, Any]) -> dict[str, Any]:
    """Convert a Supabase `articles` row into a compact Algolia record (<10 KB)."""
    record_id = str(article.get("id") or article.get("original_url") or "")
    return {
        "objectID": f"article_{record_id}",
        "record_type": "news",
        "slug": article.get("slug"),
        "cluster_id": article.get("cluster_id"),
        "topic_slug": article.get("topic_slug"),
        "headline": _clip(article.get("headline"), 260),
        "headline_hi": _clip(article.get("headline_hi"), 300) or None,
        "summary": _clip(article.get("summary"), _MAX_SUMMARY_LEN),
        "category": article.get("category"),
        "district": article.get("district"),
        "source_name": article.get("source_name"),
        "url": article.get("original_url"),
        "image_url": article.get("image_url"),
        "published_at": article.get("published_at"),
    }


def build_job_record(job: dict[str, Any]) -> dict[str, Any]:
    """Convert a Supabase `govt_jobs` row into a compact Algolia record (<10 KB)."""
    record_id = str(job.get("id") or job.get("apply_url") or "")
    return {
        "objectID": f"job_{record_id}",
        "record_type": "job",
        "slug": job.get("slug"),
        "title": _clip(job.get("title"), 260),
        "summary": _clip(job.get("summary"), _MAX_SUMMARY_LEN),
        "organization": job.get("organization"),
        "update_type": job.get("update_type"),
        "vacancies": job.get("vacancies"),
        "qualification": job.get("qualification"),
        "last_date": job.get("last_date"),
        "url": job.get("apply_url"),
        "mirrored_pdf_url": job.get("mirrored_pdf_url"),
        "published_at": job.get("published_at"),
    }


def sync_to_algolia(
    articles: list[dict[str, Any]] | None = None,
    jobs: list[dict[str, Any]] | None = None,
) -> int:
    """Sync active articles and govt jobs into a single Algolia index.

    Skips gracefully if `ALGOLIA_APP_ID` or `ALGOLIA_ADMIN_KEY` are missing.
    """
    app_id = get_algolia_app_id()
    admin_key = get_algolia_admin_key()
    index_name = get_algolia_index_name()

    if not app_id or not admin_key:
        logger.info(
            "Algolia credentials not configured (ALGOLIA_APP_ID / ALGOLIA_ADMIN_KEY); "
            "skipping search indexing."
        )
        return 0

    objects: list[dict[str, Any]] = []
    hidden_object_ids: list[str] = []

    for article in articles or []:
        rec = build_article_record(article)
        if article.get("is_hidden"):
            hidden_object_ids.append(rec["objectID"])
        else:
            objects.append(rec)

    for job in jobs or []:
        rec = build_job_record(job)
        if job.get("is_hidden"):
            hidden_object_ids.append(rec["objectID"])
        else:
            objects.append(rec)

    if not objects and not hidden_object_ids:
        logger.info("No records to sync to Algolia.")
        return 0

    try:
        from algoliasearch.search.client import SearchClientSync

        client = SearchClientSync(app_id, admin_key)

        if objects:
            client.set_settings(
                index_name=index_name,
                index_settings={
                    "searchableAttributes": [
                        "headline",
                        "headline_hi",
                        "title",
                        "summary",
                        "district",
                        "organization",
                        "category",
                    ],
                    "attributesForFaceting": [
                        "record_type",
                        "category",
                        "district",
                        "update_type",
                    ],
                },
            )
            client.save_objects(index_name=index_name, objects=objects)

        if hidden_object_ids:
            client.delete_objects(index_name=index_name, object_ids=hidden_object_ids)
            logger.info(
                "Removed %d hidden records from Algolia index '%s'.",
                len(hidden_object_ids),
                index_name,
            )

        logger.info("Synced %d records to Algolia index '%s'.", len(objects), index_name)
        return len(objects)
    except Exception as exc:
        logger.warning("Algolia sync failed (continuing pipeline): %s", exc)
        return 0
