"""Entrypoint for the Uttarakhand Daily Python ingestion worker.

Usage:
    python -m backend.main
    python -m backend.main --dry-run
    python -m backend.main --skip-images
"""

from __future__ import annotations

import argparse
import json
import logging
import sys

from backend.cache import invalidate_feed_cache
from backend.db import get_existing_urls, upsert_articles
from backend.processor import process_articles
from backend.sources import get_default_sources
from backend.sources.base import RawArticle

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
        logger.info("No recent articles found; exiting.")
        return 0

    if not dry_run:
        existing_urls = get_existing_urls([a.original_url for a in raw_articles])
        new_candidates = [a for a in raw_articles if a.original_url not in existing_urls]
        logger.info(
            "Filtered out %d existing URLs; %d new candidates remain.",
            len(existing_urls),
            len(new_candidates),
        )
    else:
        new_candidates = raw_articles

    if not new_candidates:
        logger.info("All fetched articles are already in Supabase; skipping Gemini call.")
        return 0

    processed = process_articles(new_candidates)
    if not processed:
        logger.info("No articles remained after Gemini processing.")
        return 0

    if dry_run:
        print(json.dumps(processed, ensure_ascii=False, indent=2))
        return len(processed)

    upserted_count = upsert_articles(processed)
    if upserted_count > 0:
        invalidate_feed_cache()

    return upserted_count


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Uttarakhand Daily news ingestion worker")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Fetch and process articles without writing to Supabase or clearing Redis.",
    )
    parser.add_argument(
        "--skip-images",
        action="store_true",
        help="Skip fetching og:image thumbnails for faster testing.",
    )
    args = parser.parse_args(argv)

    try:
        run_ingestion(dry_run=args.dry_run, skip_images=args.skip_images)
        return 0
    except Exception as exc:
        logger.exception("Ingestion worker failed: %s", exc)
        return 1


if __name__ == "__main__":
    sys.exit(main())
