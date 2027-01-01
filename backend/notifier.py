"""Telegram Alert Bot notifier for Uttarakhand Daily digests."""

from __future__ import annotations

import html
import logging
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

from backend.config import (
    HTTP_TIMEOUT_SECONDS,
    get_site_url,
    get_telegram_bot_token,
    get_telegram_chat_id,
)

logger = logging.getLogger(__name__)

_IST = timezone(timedelta(hours=5, minutes=30))
_TELEGRAM_MAX_LEN = 4096


def _escape(value: Any) -> str:
    return html.escape(str(value or "").strip(), quote=True)


def _format_ist_today() -> str:
    return datetime.now(_IST).strftime("%d %b %Y")


def _is_within_last_24h(iso_ts: str | None) -> bool:
    if not iso_ts:
        return True
    try:
        dt = datetime.fromisoformat(str(iso_ts).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt >= datetime.now(timezone.utc) - timedelta(hours=24)
    except ValueError:
        return True


def format_daily_telegram_message(
    *,
    daily_brief: dict[str, Any] | None = None,
    articles: list[dict[str, Any]] | None = None,
    govt_jobs: list[dict[str, Any]] | None = None,
    site_url: str | None = None,
) -> str:
    """Build a compact, scannable HTML-formatted Telegram digest message."""
    lines: list[str] = [f"<b>🏔️ Uttarakhand Daily — {_format_ist_today()}</b>"]

    # 1. Today in 60 Seconds bullets
    bullets = list((daily_brief or {}).get("bullets_en") or [])[:5]
    if bullets:
        lines.append("")
        lines.append("<b>Today in 60 Seconds</b>")
        for bullet in bullets:
            lines.append(f"• {_escape(bullet)}")

    # 2. Haldwani & Nearby (up to 3 local headlines with clickable links)
    local_items = [
        a for a in (articles or []) if bool(a.get("is_local_haldwani"))
    ][:3]
    if local_items:
        lines.append("")
        lines.append("<b>📍 Haldwani &amp; Nearby</b>")
        for item in local_items:
            headline = _escape(item.get("headline") or "Local Update")
            url = _escape(item.get("original_url") or "")
            if url:
                lines.append(f'• <a href="{url}">{headline}</a>')
            else:
                lines.append(f"• {headline}")

    # 3. New Govt Jobs / Exams from last 24 hours
    recent_jobs = [
        j for j in (govt_jobs or []) if _is_within_last_24h(j.get("published_at"))
    ][:5]
    if recent_jobs:
        lines.append("")
        lines.append("<b>🏛️ New Govt Jobs / Exams</b>")
        for job in recent_jobs:
            title = _escape(job.get("title") or "Recruitment Update")
            org = _escape(job.get("organization") or "UK")
            utype = _escape(job.get("update_type") or "Notice")
            last_date = job.get("last_date")
            deadline_suffix = f" · Last date: {_escape(last_date)}" if last_date else ""
            url = _escape(job.get("apply_url") or "")
            label = f'{title} ({org} · {utype}{deadline_suffix})'
            if url:
                lines.append(f'• <a href="{url}">{label}</a>')
            else:
                lines.append(f"• {label}")

    # 4. Footer link to live site
    resolved_site_url = (site_url if site_url is not None else get_site_url()).strip()
    if resolved_site_url:
        safe_url = _escape(resolved_site_url)
        lines.append("")
        lines.append(f'Read more on <a href="{safe_url}">Uttarakhand Daily →</a>')

    message = "\n".join(lines)
    if len(message) > _TELEGRAM_MAX_LEN:
        message = message[: _TELEGRAM_MAX_LEN - 20].rsplit("\n", 1)[0] + "\n…"
    return message


def format_failure_telegram_message(run_record: dict[str, Any]) -> str:
    """Format a compact $0 critical alert when `pipeline_runs` logs status='failed'."""
    trigger = _escape(run_record.get("trigger_source") or "manual")
    duration = run_record.get("duration_seconds")
    dur_str = f"{duration}s" if duration is not None else "n/a"
    err = _escape(run_record.get("error_summary") or "Pipeline failed with no records upserted.")
    failed_sources = run_record.get("failed_sources") or []
    sources_str = _escape(", ".join(str(s) for s in failed_sources)) if failed_sources else "None"

    lines = [
        "🚨 <b>Uttarakhand Daily — Pipeline FAILED</b>",
        f"• <b>Trigger:</b> {trigger} ({dur_str})",
        f"• <b>Failed Sources:</b> {sources_str}",
        f"• <b>Error:</b> {err}",
    ]
    site = get_site_url()
    if site:
        lines.append(f'• <a href="{_escape(site)}/admin/status">Open Admin Status →</a>')
    return "\n".join(lines)


def send_telegram_alert(message: str) -> bool:
    """Send an HTML message via the Telegram Bot API.

    Skips gracefully with a log message if `TELEGRAM_BOT_TOKEN` or
    `TELEGRAM_CHAT_ID` is missing or empty so the pipeline never crashes.
    """
    token = get_telegram_bot_token()
    chat_id = get_telegram_chat_id()

    if not token or not chat_id:
        logger.info(
            "Telegram credentials not configured (TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID); "
            "skipping Telegram notification."
        )
        return False

    endpoint = f"https://api.telegram.org/bot{token}/sendMessage"
    payload = {
        "chat_id": chat_id,
        "text": message,
        "parse_mode": "HTML",
        "disable_web_page_preview": True,
    }

    try:
        response = httpx.post(
            endpoint,
            json=payload,
            timeout=HTTP_TIMEOUT_SECONDS,
        )
        response.raise_for_status()
        logger.info("Sent Telegram daily digest successfully.")
        return True
    except httpx.HTTPError as exc:
        logger.warning("Failed to send Telegram alert (continuing pipeline): %s", exc)
        return False
