"""Entrypoint for the Uttarakhand Daily Python ingestion worker.

Usage:
    python -m backend.main
    python -m backend.main --only news
    python -m backend.main --only jobs --dry-run
    python -m backend.main --skip-images
"""

from __future__ import annotations

import argparse
import json
import logging
import sys

from backend.cache import invalidate_jobs_cache, invalidate_news_and_brief_cache
from backend.db import (
    get_active_developing_articles,
    get_existing_job_urls,
    get_existing_urls,
    update_developing_article,
    upsert_articles,
    upsert_daily_brief,
    upsert_jobs,
)
from backend.processor import (
    generate_daily_brief,
    process_articles,
    process_job_updates,
)
from backend.sources import get_default_sources
from backend.sources.base import RawArticle
from backend.sources.jobs_fetcher import JobsSource

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)


def _dedupe_by_url(articles: list[RawArticle]) -> list[RawArticle]:
    seen: set[str] = set()
    unique: list[RawArticle] = []
    for article in articles:
        if article.original_url not in seen:
            seen.add(article.original_url)
            unique.append(article)
    return unique


def run_ingestion(*, dry_run: bool = False, skip_images: bool = False) -> int:
    sources = get_default_sources(fetch_images=not skip_images)
    raw_articles: list[RawArticle] = []

    for source in sources:
        logger.info("Fetching from source: %s", source.name)
        raw_articles.extend(source.fetch())

    raw_articles = _dedupe_by_url(raw_articles)
    logger.info("Collected %d unique candidate URLs.", len(raw_articles))

    if not raw_articles:
        logger.info("No recent articles found; exiting news pipeline.")
        return 0

    if not dry_run:
        existing_urls = get_existing_urls([a.original_url for a in raw_articles])
        new_candidates = [a for a in raw_articles if a.original_url not in existing_urls]
        active_developing = get_active_developing_articles()
        logger.info(
            "Filtered out %d existing URLs; %d new news candidates remain (%d active developing stories).",
            len(existing_urls),
            len(new_candidates),
            len(active_developing),
        )
    else:
        new_candidates = raw_articles
        active_developing = []

    if not new_candidates:
        logger.info("All fetched articles are already in Supabase; skipping Gemini call.")
        return 0

    processed, developing_updates = process_articles(
        new_candidates,
        active_developing=active_developing,
    )
    if not processed and not developing_updates:
        logger.info("No articles remained after Gemini processing.")
        return 0

    daily_brief = generate_daily_brief(processed) if processed else None

    if dry_run:
        print(
            json.dumps(
                {
                    "articles": processed,
                    "developing_updates": developing_updates,
                    "daily_brief": daily_brief,
                },
                ensure_ascii=False,
                indent=2,
            )
        )
        return len(processed)

    updated_developing_count = 0
    for upd in developing_updates:
        if update_developing_article(
            upd["id"],
            summary=upd["summary"],
            published_at=upd["published_at"],
            expires_at=upd["expires_at"],
        ):
            updated_developing_count += 1

    upserted_count = upsert_articles(processed)
    brief_saved = upsert_daily_brief(daily_brief) if daily_brief else False
    if upserted_count > 0 or updated_developing_count > 0 or brief_saved:
        invalidate_news_and_brief_cache()

    return upserted_count + updated_developing_count


def run_jobs_ingestion(*, dry_run: bool = False) -> int:
    source = JobsSource()
    logger.info("Fetching from source: %s", source.name)
    raw_jobs = source.fetch()

    if not raw_jobs:
        logger.info("No recent job updates found; exiting jobs pipeline.")
        return 0

    if not dry_run:
        existing_urls = get_existing_job_urls([j.apply_url for j in raw_jobs])
        new_candidates = [j for j in raw_jobs if j.apply_url not in existing_urls]
        logger.info(
            "Filtered out %d existing job URLs; %d new job candidates remain.",
            len(existing_urls),
            len(new_candidates),
        )
    else:
        new_candidates = raw_jobs

    if not new_candidates:
        logger.info("All fetched job updates are already in Supabase; skipping Gemini call.")
        return 0

    processed = process_job_updates(new_candidates)
    if not processed:
        logger.info("No job updates remained after Gemini processing.")
        return 0

    if dry_run:
        print(json.dumps({"govt_jobs": processed}, ensure_ascii=False, indent=2))
        return len(processed)

    upserted_count = upsert_jobs(processed)
    if upserted_count > 0:
        invalidate_jobs_cache()

    return upserted_count


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Uttarakhand Daily ingestion worker")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Fetch and process items without writing to Supabase or clearing Redis.",
    )
    parser.add_argument(
        "--skip-images",
        action="store_true",
        help="Skip fetching og:image thumbnails for faster testing.",
    )
    parser.add_argument(
        "--only",
        choices=("all", "news", "jobs"),
        default="all",
        help="Run only news ingestion, only govt jobs ingestion, or both (default: all).",
    )
    args = parser.parse_args(argv)

    had_error = False

    if args.only in ("all", "news"):
        try:
            run_ingestion(dry_run=args.dry_run, skip_images=args.skip_images)
        except Exception as exc:
            logger.exception("News ingestion pipeline failed: %s", exc)
            had_error = True

    if args.only in ("all", "jobs"):
        try:
            run_jobs_ingestion(dry_run=args.dry_run)
        except Exception as exc:
            logger.exception("Jobs ingestion pipeline failed: %s", exc)
            had_error = True

    return 1 if had_error else 0


if __name__ == "__main__":
    sys.exit(main())
