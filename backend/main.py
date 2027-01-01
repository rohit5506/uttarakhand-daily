"""Entrypoint for the Uttarakhand Daily Python ingestion worker.

Usage:
    python -m backend.main
    python -m backend.main --only news
    python -m backend.main --only jobs --dry-run
    python -m backend.main --skip-images
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import logging
import os
import re
import sys

from backend.cache import invalidate_jobs_cache, invalidate_news_and_brief_cache
from backend.clustering import cluster_articles
from backend.config import MAX_ARTICLES_PER_RUN, MAX_JOBS_PER_RUN, get_sentry_dsn
from backend.db import (
    get_active_developing_articles,
    get_existing_job_urls,
    get_existing_urls,
    get_recent_articles_for_search,
    get_recent_jobs_for_search,
    insert_pipeline_run,
    prune_old_pipeline_runs,
    update_developing_article,
    upsert_articles,
    upsert_daily_brief,
    upsert_jobs,
)
from backend.email_notifier import format_email_dry_run_preview, send_email_digest
from backend.notifier import (
    format_daily_telegram_message,
    format_failure_telegram_message,
    send_telegram_alert,
)
from backend.processor import (
    generate_daily_brief,
    process_articles,
    process_job_updates,
)
from backend.push_notifier import send_push_alerts
from backend.search_sync import sync_to_algolia
from backend.sources import get_default_sources
from backend.sources.base import RawArticle
from backend.sources.jobs_fetcher import JobsSource
from backend.storage import (
    get_upload_budget_usage,
    is_pdf_url,
    mirror_pdf_from_url,
    reset_upload_budget,
    upload_image_from_url,
    url_hash,
)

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


def run_ingestion(
    *,
    dry_run: bool = False,
    skip_images: bool = False,
    simulate_gemini_fail: bool = False,
    llm_stats: dict[str, int] | None = None,
) -> dict[str, object]:
    sources = get_default_sources(fetch_images=not skip_images)
    raw_articles: list[RawArticle] = []
    failed_sources: list[str] = []

    for source in sources:
        logger.info("Fetching from source: %s", source.name)
        raw_articles.extend(source.fetch())
        failed_sources.extend(getattr(source, "failed_sources", []))

    raw_articles = _dedupe_by_url(raw_articles)
    logger.info("Collected %d unique candidate URLs.", len(raw_articles))

    if not raw_articles:
        logger.info("No recent articles found; exiting news pipeline.")
        return {
            "count": 0,
            "articles_fetched": 0,
            "articles": [],
            "daily_brief": None,
            "failed_sources": failed_sources,
        }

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
        return {
            "count": 0,
            "articles_fetched": len(raw_articles),
            "articles": [],
            "daily_brief": None,
            "failed_sources": failed_sources,
        }

    if len(new_candidates) > MAX_ARTICLES_PER_RUN:
        logger.info(
            "Capping news candidates from %d to MAX_ARTICLES_PER_RUN=%d.",
            len(new_candidates),
            MAX_ARTICLES_PER_RUN,
        )
        new_candidates = new_candidates[:MAX_ARTICLES_PER_RUN]

    processed, developing_updates = process_articles(
        new_candidates,
        active_developing=active_developing,
        simulate_gemini_fail=simulate_gemini_fail,
        stats=llm_stats,
    )
    if not processed and not developing_updates:
        logger.info("No articles remained after LLM processing.")
        return {
            "count": 0,
            "articles_fetched": len(raw_articles),
            "articles": [],
            "daily_brief": None,
            "failed_sources": failed_sources,
        }

    existing_for_clustering = (
        get_recent_articles_for_search(limit=60) if not dry_run else []
    )
    cluster_summary = cluster_articles(
        processed, existing_articles=existing_for_clustering
    )
    logger.info(
        "[Clustering] %d articles -> %d story clusters (%d multi-source groups).",
        cluster_summary["total_articles"],
        cluster_summary["total_clusters"],
        cluster_summary["multi_source_groups"],
    )

    daily_brief = (
        generate_daily_brief(
            processed,
            simulate_gemini_fail=simulate_gemini_fail,
            stats=llm_stats,
        )
        if processed
        else None
    )

    if dry_run:
        r2_image_candidates = [
            a["image_url"]
            for a in processed
            if a.get("image_url") and not str(a["image_url"]).startswith("/")
        ]
        print(
            json.dumps(
                {
                    "articles": processed,
                    "developing_updates": developing_updates,
                    "daily_brief": daily_brief,
                    "clustering_summary": (
                        f"{cluster_summary['total_articles']} articles -> "
                        f"{cluster_summary['total_clusters']} story clusters "
                        f"({cluster_summary['multi_source_groups']} multi-source groups)"
                    ),
                    "dry_run_r2_thumbnails_to_upload": len(r2_image_candidates),
                },
                ensure_ascii=False,
                indent=2,
            )
        )
        return {
            "count": len(processed),
            "articles_fetched": len(raw_articles),
            "articles": processed,
            "daily_brief": daily_brief,
            "failed_sources": failed_sources,
        }

    # Mirror remote article thumbnails to Cloudflare R2 (WebP, max 800px)
    for article in processed:
        original_img = article.get("image_url")
        if original_img and not str(original_img).startswith("/"):
            article["image_url"] = upload_image_from_url(
                str(original_img),
                url_hash(str(article["original_url"])),
            )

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

    return {
        "count": upserted_count + updated_developing_count,
        "articles_fetched": len(raw_articles),
        "articles": processed,
        "daily_brief": daily_brief,
        "failed_sources": failed_sources,
    }


def run_jobs_ingestion(
    *,
    dry_run: bool = False,
    simulate_gemini_fail: bool = False,
    llm_stats: dict[str, int] | None = None,
) -> dict[str, object]:
    source = JobsSource()
    logger.info("Fetching from source: %s", source.name)
    raw_jobs = source.fetch()
    failed_sources = list(getattr(source, "failed_sources", []))

    if not raw_jobs:
        logger.info("No recent job updates found; exiting jobs pipeline.")
        return {"count": 0, "jobs_fetched": 0, "govt_jobs": [], "failed_sources": failed_sources}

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
        return {
            "count": 0,
            "jobs_fetched": len(raw_jobs),
            "govt_jobs": [],
            "failed_sources": failed_sources,
        }

    if len(new_candidates) > MAX_JOBS_PER_RUN:
        logger.info(
            "Capping job candidates from %d to MAX_JOBS_PER_RUN=%d.",
            len(new_candidates),
            MAX_JOBS_PER_RUN,
        )
        new_candidates = new_candidates[:MAX_JOBS_PER_RUN]

    processed = process_job_updates(
        new_candidates,
        simulate_gemini_fail=simulate_gemini_fail,
        stats=llm_stats,
    )
    if not processed:
        logger.info("No job updates remained after Gemini processing.")
        return {
            "count": 0,
            "jobs_fetched": len(raw_jobs),
            "govt_jobs": [],
            "failed_sources": failed_sources,
        }

    if dry_run:
        pdf_candidates = [j["apply_url"] for j in processed if is_pdf_url(j.get("apply_url"))]
        print(
            json.dumps(
                {
                    "govt_jobs": processed,
                    "dry_run_r2_pdfs_to_mirror": pdf_candidates,
                },
                ensure_ascii=False,
                indent=2,
            )
        )
        return {
            "count": len(processed),
            "jobs_fetched": len(raw_jobs),
            "govt_jobs": processed,
            "failed_sources": failed_sources,
        }

    # Mirror PDF job notifications to Cloudflare R2
    for job in processed:
        apply_url = job.get("apply_url")
        if is_pdf_url(apply_url):
            job["mirrored_pdf_url"] = mirror_pdf_from_url(
                str(apply_url),
                url_hash(str(apply_url)),
            )

    upserted_count = upsert_jobs(processed)
    if upserted_count > 0:
        invalidate_jobs_cache()

    return {
        "count": upserted_count,
        "jobs_fetched": len(raw_jobs),
        "govt_jobs": processed,
        "failed_sources": failed_sources,
    }


def _sentry_before_send(event: dict, hint: dict):
    """Drop transient rescued Gemini/LLM 429/503/504 noise; keep real failures."""
    exc_info = hint.get("exc_info") if isinstance(hint, dict) else None
    if exc_info and len(exc_info) >= 2 and exc_info[1] is not None:
        exc_msg = str(exc_info[1])
        exc_name = type(exc_info[1]).__name__
        if exc_name in ("ServerError", "ClientError") and any(
            code in exc_msg
            for code in ("503", "504", "429", "UNAVAILABLE", "DEADLINE_EXCEEDED", "RESOURCE_EXHAUSTED")
        ):
            return None
    return event


def _init_sentry() -> bool:
    """Initialize Sentry SDK if SENTRY_DSN is set (no PII collected)."""
    dsn = get_sentry_dsn()
    if not dsn:
        logger.info("SENTRY_DSN not configured; skipping Sentry initialization.")
        return False

    try:
        import sentry_sdk

        sentry_sdk.init(
            dsn=dsn,
            traces_sample_rate=0.2,
            data_collection={"user_info": False},
            before_send=_sentry_before_send,
        )
        logger.info("Initialized Sentry error & cron monitoring.")
        return True
    except Exception as exc:
        logger.warning("Failed to initialize Sentry (continuing without it): %s", exc)
        return False


def _sanitize_error_summary(errors: list[str]) -> str | None:
    if not errors:
        return None
    joined = " | ".join(errors)
    # Strip URL query strings/tokens and truncate to a short safe summary
    cleaned = re.sub(r"https?://\S+", "[url]", joined)
    return cleaned[:240]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Uttarakhand Daily ingestion worker")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Fetch and process items without writing to Supabase, clearing Redis, or sending Telegram alerts.",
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
    parser.add_argument(
        "--jobs-only",
        action="store_true",
        help="Shortcut for `--only jobs`.",
    )
    parser.add_argument(
        "--simulate-gemini-fail",
        action="store_true",
        help="Force Gemini calls to fail so NVIDIA NIM / Groq / keyword failover can be tested locally.",
    )
    parser.add_argument(
        "--test-push",
        action="store_true",
        help="Send one sample Web Push alert to active push_subscriptions (or preview with --dry-run).",
    )
    args = parser.parse_args(argv)
    if args.jobs_only:
        args.only = "jobs"

    started_at = datetime.now(timezone.utc)
    trigger_source = (
        "github_actions"
        if os.getenv("GITHUB_ACTIONS", "").lower() == "true"
        else "manual"
    )

    sentry_enabled = _init_sentry()
    check_in_id: str | None = None

    if sentry_enabled and not args.dry_run:
        from sentry_sdk.crons import capture_checkin
        from sentry_sdk.crons.consts import MonitorStatus

        check_in_id = capture_checkin(
            monitor_slug="uttarakhand-daily-ingest",
            status=MonitorStatus.IN_PROGRESS,
            monitor_config={
                "schedule": {"type": "crontab", "value": "30 1 * * *"},
                "timezone": "UTC",
            },
        )

    had_error = False
    unhandled_error = False
    reset_upload_budget()
    llm_stats: dict[str, int] = {}
    news_articles: list[dict] = []
    daily_brief: dict | None = None
    govt_jobs: list[dict] = []

    articles_fetched = 0
    articles_upserted = 0
    jobs_fetched = 0
    jobs_upserted = 0
    algolia_records_synced = 0
    telegram_sent = False
    emails_sent = 0
    push_sent = 0
    push_cleaned = 0
    failed_sources: list[str] = []
    error_messages: list[str] = []

    if args.test_push:
        push_stats = send_push_alerts(dry_run=args.dry_run, test_push=True)
        logger.info("Test push complete: %s", push_stats)
        return 0

    try:
        if args.only in ("all", "news"):
            try:
                news_result = run_ingestion(
                    dry_run=args.dry_run,
                    skip_images=args.skip_images,
                    simulate_gemini_fail=args.simulate_gemini_fail,
                    llm_stats=llm_stats,
                )
                articles_fetched = int(news_result.get("articles_fetched") or 0)  # type: ignore[arg-type]
                articles_upserted = int(news_result.get("count") or 0)  # type: ignore[arg-type]
                news_articles = list(news_result.get("articles") or [])  # type: ignore[arg-type]
                daily_brief = news_result.get("daily_brief")  # type: ignore[assignment]
                failed_sources.extend(list(news_result.get("failed_sources") or []))  # type: ignore[arg-type]
            except Exception as exc:
                logger.exception("News ingestion pipeline failed: %s", exc)
                error_messages.append(f"news: {type(exc).__name__}: {str(exc)[:100]}")
                if sentry_enabled:
                    import sentry_sdk

                    sentry_sdk.capture_exception(exc)
                had_error = True

        if args.only in ("all", "jobs"):
            try:
                jobs_result = run_jobs_ingestion(
                    dry_run=args.dry_run,
                    simulate_gemini_fail=args.simulate_gemini_fail,
                    llm_stats=llm_stats,
                )
                jobs_fetched = int(jobs_result.get("jobs_fetched") or 0)  # type: ignore[arg-type]
                jobs_upserted = int(jobs_result.get("count") or 0)  # type: ignore[arg-type]
                govt_jobs = list(jobs_result.get("govt_jobs") or [])  # type: ignore[arg-type]
                failed_sources.extend(list(jobs_result.get("failed_sources") or []))  # type: ignore[arg-type]
            except Exception as exc:
                logger.exception("Jobs ingestion pipeline failed: %s", exc)
                error_messages.append(f"jobs: {type(exc).__name__}: {str(exc)[:100]}")
                if sentry_enabled:
                    import sentry_sdk

                    sentry_sdk.capture_exception(exc)
                had_error = True

        if args.dry_run:
            print(
                f"\n=== DRY-RUN R2 & ALGOLIA SUMMARY ===\n"
                f"Would index {len(news_articles)} news articles + {len(govt_jobs)} govt jobs to Algolia.\n"
                f"=== END R2 & ALGOLIA SUMMARY ==="
            )
        elif not had_error:
            algolia_articles = get_recent_articles_for_search()
            algolia_jobs = get_recent_jobs_for_search()
            algolia_records_synced = sync_to_algolia(
                articles=algolia_articles, jobs=algolia_jobs
            )

        if daily_brief or news_articles or govt_jobs:
            telegram_message = format_daily_telegram_message(
                daily_brief=daily_brief,
                articles=news_articles,
                govt_jobs=govt_jobs,
            )
            if args.dry_run:
                print("\n=== TELEGRAM MESSAGE PREVIEW ===")
                print(telegram_message)
                print("=== END TELEGRAM PREVIEW ===")
            elif not had_error:
                telegram_sent = send_telegram_alert(telegram_message)

        if args.dry_run:
            print("\n=== EMAIL DIGEST PREVIEW ===")
            print(
                format_email_dry_run_preview(
                    daily_brief=daily_brief,
                    govt_jobs=govt_jobs,
                )
            )
            print("=== END EMAIL DIGEST PREVIEW ===")
        elif not had_error and (daily_brief or govt_jobs):
            emails_sent = send_email_digest(
                daily_brief=daily_brief,
                govt_jobs=govt_jobs,
            )

        if args.dry_run:
            send_push_alerts(new_jobs=govt_jobs, dry_run=True)
        elif not had_error:
            push_stats = send_push_alerts(new_jobs=govt_jobs, dry_run=False)
            push_sent = int(push_stats.get("push_sent") or 0)
            push_cleaned = int(push_stats.get("push_cleaned") or 0)
    except Exception as exc:
        unhandled_error = True
        had_error = True
        error_messages.append(f"unhandled: {type(exc).__name__}: {str(exc)[:100]}")
        raise
    finally:
        finished_at = datetime.now(timezone.utc)
        duration_seconds = max(0, int((finished_at - started_at).total_seconds()))
        r2_usage = get_upload_budget_usage()
        deduped_failed_sources = list(dict.fromkeys(failed_sources))

        if unhandled_error or (
            had_error and articles_upserted == 0 and jobs_upserted == 0
        ):
            run_status = "failed"
        elif (
            had_error
            or deduped_failed_sources
            or llm_stats.get("keyword_fallback", 0) > 0
        ):
            run_status = "partial"
        else:
            run_status = "success"

        run_record = {
            "started_at": started_at.isoformat(),
            "finished_at": finished_at.isoformat(),
            "duration_seconds": duration_seconds,
            "status": run_status,
            "trigger_source": trigger_source,
            "articles_fetched": articles_fetched,
            "articles_upserted": articles_upserted,
            "jobs_fetched": jobs_fetched,
            "jobs_upserted": jobs_upserted,
            "r2_images_uploaded": int(r2_usage.get("image_uploads_used") or 0),
            "r2_pdfs_mirrored": int(r2_usage.get("pdf_uploads_used") or 0),
            "algolia_records_synced": algolia_records_synced,
            "telegram_sent": telegram_sent,
            "emails_sent": emails_sent,
            "push_sent": push_sent,
            "push_cleaned": push_cleaned,
            "llm_usage": dict(llm_stats),
            "failed_sources": deduped_failed_sources,
            "error_summary": _sanitize_error_summary(error_messages),
        }

        if args.dry_run:
            print("\n=== PIPELINE RUN SUMMARY ===")
            print(json.dumps(run_record, ensure_ascii=False, indent=2))
            print("=== END PIPELINE RUN SUMMARY ===")
        else:
            insert_pipeline_run(run_record)
            prune_old_pipeline_runs(90)
            if run_status == "failed":
                send_telegram_alert(format_failure_telegram_message(run_record))

        if llm_stats:
            summary_parts = ", ".join(f"{k}={v}" for k, v in llm_stats.items())
            logger.info("[LLM] Provider batch summary: %s", summary_parts)
        else:
            logger.info("[LLM] Provider batch summary: no LLM calls needed.")

        if sentry_enabled and check_in_id:
            from sentry_sdk.crons import capture_checkin
            from sentry_sdk.crons.consts import MonitorStatus

            capture_checkin(
                monitor_slug="uttarakhand-daily-ingest",
                check_in_id=check_in_id,
                status=MonitorStatus.ERROR if had_error else MonitorStatus.OK,
            )

    return 1 if had_error else 0


if __name__ == "__main__":
    sys.exit(main())
