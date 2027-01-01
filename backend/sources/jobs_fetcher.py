"""Uttarakhand Govt Jobs & Exams fetcher (Google News RSS + UKSSSC portal)."""

from __future__ import annotations

import hashlib
import logging
import re
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from typing import Any
from urllib.parse import urljoin, urlparse

import feedparser
import httpx
from bs4 import BeautifulSoup

from backend.config import (
    HTTP_TIMEOUT_SECONDS,
    IMAGE_FETCH_WORKERS,
    JOB_RSS_FEEDS,
    MAX_JOB_ITEMS_PER_FEED,
    UKSSSC_NOTIFICATIONS_URL,
)

logger = logging.getLogger(__name__)

_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/128.0.0.0 Safari/537.36"
)

_JOB_KEYWORDS = (
    "recruit",
    "vacanc",
    "admit",
    "result",
    "answer key",
    "syllabus",
    "exam",
    "notification",
    "advt",
    "advertisement",
    "post",
    "selection",
    "corrigendum",
)


@dataclass(slots=True)
class RawJobUpdate:
    """Normalized raw job or exam notification before Gemini enrichment."""

    title: str
    snippet: str
    source_name: str
    apply_url: str
    published_at: datetime
    origin_hint: str = "rss"


def _clean_html(raw_text: str) -> str:
    if not raw_text:
        return ""
    soup = BeautifulSoup(raw_text, "html.parser")
    text = soup.get_text(" ", strip=True)
    return re.sub(r"\s+", " ", text).strip()


def _parse_published_at(entry: Any) -> datetime:
    published_raw = entry.get("published") or entry.get("updated")
    if published_raw:
        try:
            dt = parsedate_to_datetime(published_raw)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(timezone.utc)
        except (TypeError, ValueError):
            pass

    parsed_struct = entry.get("published_parsed") or entry.get("updated_parsed")
    if parsed_struct:
        return datetime(*parsed_struct[:6], tzinfo=timezone.utc)

    return datetime.now(timezone.utc)


def _split_title_and_source(entry: Any) -> tuple[str, str]:
    title = (entry.get("title") or "").strip()
    source_name = ""

    source_obj = entry.get("source")
    if isinstance(source_obj, dict):
        source_name = (source_obj.get("title") or "").strip()

    if " - " in title:
        headline_part, trailing_source = title.rsplit(" - ", 1)
        if not source_name:
            source_name = trailing_source.strip()
        if trailing_source.strip().lower() == source_name.lower():
            title = headline_part.strip()

    return title, source_name or "Google News"


def _decode_google_news_url(url: str) -> str:
    if "news.google.com/rss/articles/" not in url:
        return url
    try:
        from googlenewsdecoder import gnewsdecoder

        result = gnewsdecoder(url, interval=0.2)
        if (
            isinstance(result, dict)
            and (result.get("success") or result.get("status"))
            and result.get("decoded_url")
        ):
            return str(result["decoded_url"]).strip()
    except Exception as exc:  # pragma: no cover - defensive fallback
        logger.debug("Google News job URL decode failed for %s: %s", url, exc)
    return url


def _is_valid_http_url(url: str) -> bool:
    parsed = urlparse(url)
    return parsed.scheme in {"http", "https"} and bool(parsed.netloc)


def generate_job_slug(organization: str, title: str, apply_url: str) -> str:
    """Build a deterministic URL-safe ASCII slug with an 8-char hash suffix."""
    raw = f"{organization or 'job'} {(title or 'update')[:60]}".lower()
    cleaned = re.sub(r"[^a-z0-9]+", "-", raw).strip("-")
    base = cleaned[:72].strip("-") or "uk-job"
    suffix = hashlib.sha256(apply_url.encode("utf-8")).hexdigest()[:8]
    return f"{base}-{suffix}"


class JobsSource:
    """Collects Uttarakhand govt job/exam updates from RSS & UKSSSC portal."""

    name = "Uttarakhand Govt Jobs (RSS + UKSSSC)"

    def __init__(self) -> None:
        self.failed_sources: list[str] = []

    def fetch(self) -> list[RawJobUpdate]:
        self.failed_sources = []
        items: list[RawJobUpdate] = []
        items.extend(self._fetch_rss())
        items.extend(self._fetch_uksssc_portal())

        seen: set[str] = set()
        unique: list[RawJobUpdate] = []
        for item in items:
            if item.apply_url not in seen and _is_valid_http_url(item.apply_url):
                seen.add(item.apply_url)
                unique.append(item)

        logger.info("Collected %d unique raw job updates.", len(unique))
        return unique

    def _fetch_rss(self) -> list[RawJobUpdate]:
        cutoff = datetime.now(timezone.utc) - timedelta(days=7)
        candidates: list[RawJobUpdate] = []

        for feed_cfg in JOB_RSS_FEEDS:
            feed_name = feed_cfg["name"]
            feed_url = feed_cfg["url"]

            try:
                with httpx.Client(
                    timeout=HTTP_TIMEOUT_SECONDS,
                    follow_redirects=True,
                    headers={"User-Agent": _USER_AGENT},
                ) as client:
                    resp = client.get(feed_url)
                    resp.raise_for_status()
                parsed = feedparser.parse(resp.content)
            except httpx.HTTPError as exc:
                logger.warning("Failed to fetch %s: %s", feed_name, exc)
                self.failed_sources.append(feed_name)
                continue

            entries = (parsed.entries or [])[:MAX_JOB_ITEMS_PER_FEED]
            kept = 0
            for entry in entries:
                link = (entry.get("link") or "").strip()
                if not link:
                    continue

                published_at = _parse_published_at(entry)
                if published_at < cutoff:
                    continue

                title, source_name = _split_title_and_source(entry)
                if not title:
                    continue

                snippet = _clean_html(
                    entry.get("summary") or entry.get("description") or ""
                )
                candidates.append(
                    RawJobUpdate(
                        title=title,
                        snippet=snippet,
                        source_name=source_name,
                        apply_url=link,
                        published_at=published_at,
                        origin_hint="rss",
                    )
                )
                kept += 1

            logger.info("Fetched %d items from %s", kept, feed_name)

        if candidates:
            with ThreadPoolExecutor(max_workers=IMAGE_FETCH_WORKERS) as executor:
                future_map = {
                    executor.submit(_decode_google_news_url, item.apply_url): item
                    for item in candidates
                }
                for future in as_completed(future_map):
                    item = future_map[future]
                    try:
                        item.apply_url = future.result()
                    except Exception as exc:  # pragma: no cover - defensive guard
                        logger.debug("Job URL decode failed: %s", exc)

        return candidates

    def _fetch_uksssc_portal(self) -> list[RawJobUpdate]:
        """Safely scrape latest recruitment notices from sssc.uk.gov.in.

        Wrapped with strict timeouts and broad error handling so portal downtime,
        SSL quirks, or markup changes never break the ingestion pipeline.
        """
        notices: list[RawJobUpdate] = []
        now = datetime.now(timezone.utc)

        try:
            with httpx.Client(
                timeout=HTTP_TIMEOUT_SECONDS,
                follow_redirects=True,
                headers={
                    "User-Agent": _USER_AGENT,
                    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                },
            ) as client:
                resp = client.get(UKSSSC_NOTIFICATIONS_URL)
                resp.raise_for_status()

            soup = BeautifulSoup(resp.text[:300_000], "html.parser")
            seen_hrefs: set[str] = set()

            for anchor in soup.find_all("a", href=True):
                text = re.sub(r"\s+", " ", anchor.get_text(" ", strip=True)).strip()
                href = str(anchor["href"]).strip()
                if not text or len(text) < 12 or not href:
                    continue

                lowered = f"{text} {href}".lower()
                is_pdf = href.lower().endswith(".pdf")
                if not is_pdf and not any(kw in lowered for kw in _JOB_KEYWORDS):
                    continue

                full_url = urljoin(UKSSSC_NOTIFICATIONS_URL, href)
                if not _is_valid_http_url(full_url) or full_url in seen_hrefs:
                    continue
                seen_hrefs.add(full_url)

                notices.append(
                    RawJobUpdate(
                        title=text[:240],
                        snippet="Official recruitment notification from UKSSSC portal.",
                        source_name="UKSSSC Official Portal",
                        apply_url=full_url,
                        published_at=now,
                        origin_hint="uksssc_portal",
                    )
                )
                if len(notices) >= 12:
                    break

            logger.info("Scraped %d notices from UKSSSC official portal.", len(notices))
        except Exception as exc:
            self.failed_sources.append("UKSSSC Official Portal")
            logger.warning(
                "UKSSSC portal scrape skipped safely (%s): %s",
                UKSSSC_NOTIFICATIONS_URL,
                exc,
            )

        return notices
