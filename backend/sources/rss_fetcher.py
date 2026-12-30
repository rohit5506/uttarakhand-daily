"""Google News RSS (English & Hindi) source fetcher with og:image extraction."""

from __future__ import annotations

import logging
import re
from concurrent.futures import ThreadPoolExecutor, as_completed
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
    MAX_ITEMS_PER_FEED,
    RSS_FEEDS,
)
from backend.sources.base import NewsSource, RawArticle

logger = logging.getLogger(__name__)

_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/128.0.0.0 Safari/537.36"
)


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


def _split_headline_and_source(entry: Any) -> tuple[str, str]:
    title = (entry.get("title") or "").strip()
    source_name = ""

    source_obj = entry.get("source")
    if isinstance(source_obj, dict):
        source_name = (source_obj.get("title") or "").strip()

    # Google News RSS often appends " - Publisher Name" to titles.
    if " - " in title:
        headline_part, trailing_source = title.rsplit(" - ", 1)
        if not source_name:
            source_name = trailing_source.strip()
        if trailing_source.strip().lower() == source_name.lower():
            title = headline_part.strip()

    return title, source_name or "Google News"


def _is_valid_image_url(url: str | None) -> bool:
    if not url:
        return False
    parsed = urlparse(url.strip())
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        return False
    lowered = url.lower()
    # Skip Google News generic logo placeholders
    if "news.google.com" in parsed.netloc and "lh3.googleusercontent.com" not in lowered:
        return False
    return True


def _decode_google_news_url(url: str) -> str:
    """Decode a Google News RSS redirect wrapper into the real publisher URL."""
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
        logger.debug("Google News decode failed for %s: %s", url, exc)
    return url


def _extract_rss_media_image(entry: Any) -> str | None:
    """Extract fallback image URL from RSS media:content / media:thumbnail."""
    media_content = entry.get("media_content") or []
    for item in media_content:
        if isinstance(item, dict) and _is_valid_image_url(item.get("url")):
            return str(item["url"]).strip()

    media_thumbnail = entry.get("media_thumbnail") or []
    for item in media_thumbnail:
        if isinstance(item, dict) and _is_valid_image_url(item.get("url")):
            return str(item["url"]).strip()

    for link in entry.get("links") or []:
        if (
            isinstance(link, dict)
            and str(link.get("type") or "").startswith("image/")
            and _is_valid_image_url(link.get("href"))
        ):
            return str(link["href"]).strip()

    return None


def _resolve_and_extract_image(
    url: str,
    rss_media_image: str | None = None,
) -> tuple[str, str | None]:
    """Decode Google News URL, follow redirects safely, and extract thumbnail.

    Priority order: og:image -> twitter:image -> RSS media:content.
    """
    resolved_url = _decode_google_news_url(url)
    image_url: str | None = None

    headers = {
        "User-Agent": _USER_AGENT,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
        "Accept-Language": "en-IN,en;q=0.9,hi;q=0.8",
        "Upgrade-Insecure-Requests": "1",
    }

    try:
        with httpx.Client(
            timeout=HTTP_TIMEOUT_SECONDS,
            follow_redirects=True,
            headers=headers,
        ) as client:
            response = client.get(resolved_url)
            resolved_url = str(response.url)

            content_type = response.headers.get("content-type", "")
            if response.status_code == 200 and "text/html" in content_type.lower():
                soup = BeautifulSoup(response.text[:180_000], "html.parser")
                selectors = (
                    ("property", "og:image"),
                    ("property", "og:image:url"),
                    ("name", "twitter:image"),
                    ("name", "twitter:image:src"),
                )
                for attr, value in selectors:
                    tag = soup.find("meta", attrs={attr: value})
                    if tag and tag.get("content"):
                        candidate = urljoin(resolved_url, str(tag["content"]).strip())
                        if _is_valid_image_url(candidate):
                            image_url = candidate
                            break
    except (httpx.HTTPError, ValueError) as exc:
        logger.debug("Skipping thumbnail extraction for %s: %s", resolved_url, exc)

    if not image_url and _is_valid_image_url(rss_media_image):
        image_url = rss_media_image

    return resolved_url, image_url


class GoogleNewsRSSSource(NewsSource):
    """Fetches last 24h Uttarakhand news from Google News RSS in EN & HI."""

    def __init__(
        self,
        feeds: tuple[dict[str, str], ...] = RSS_FEEDS,
        max_items_per_feed: int = MAX_ITEMS_PER_FEED,
        fetch_images: bool = True,
    ) -> None:
        self._feeds = feeds
        self._max_items_per_feed = max_items_per_feed
        self._fetch_images = fetch_images
        self.failed_sources: list[str] = []

    @property
    def name(self) -> str:
        return "Google News RSS (EN/HI)"

    def fetch(self) -> list[RawArticle]:
        self.failed_sources = []
        cutoff = datetime.now(timezone.utc) - timedelta(hours=48)
        candidates: list[RawArticle] = []

        for feed_cfg in self._feeds:
            feed_name = feed_cfg["name"]
            feed_url = feed_cfg["url"]
            lang = "hi" if feed_cfg["language"] == "hi" else "en"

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

            entries = (parsed.entries or [])[: self._max_items_per_feed]
            kept = 0
            for entry in entries:
                link = (entry.get("link") or "").strip()
                if not link:
                    continue

                published_at = _parse_published_at(entry)
                if published_at < cutoff:
                    continue

                headline, source_name = _split_headline_and_source(entry)
                if not headline:
                    continue

                snippet = _clean_html(entry.get("summary") or entry.get("description") or "")
                media_image = _extract_rss_media_image(entry)
                candidates.append(
                    RawArticle(
                        headline=headline,
                        summary_snippet=snippet,
                        source_name=source_name,
                        original_url=link,
                        image_url=None,
                        original_language=lang,
                        published_at=published_at,
                        media_image_url=media_image,
                    )
                )
                kept += 1

            logger.info("Fetched %d recent items from %s", kept, feed_name)

        if self._fetch_images and candidates:
            self._enrich_images(candidates)

        return candidates

    def _enrich_images(self, articles: list[RawArticle]) -> None:
        logger.info("Extracting thumbnails (og:image -> twitter:image -> media:content) for %d candidates...", len(articles))
        with ThreadPoolExecutor(max_workers=IMAGE_FETCH_WORKERS) as executor:
            future_to_article = {
                executor.submit(
                    _resolve_and_extract_image,
                    article.original_url,
                    article.media_image_url,
                ): article
                for article in articles
            }
            for future in as_completed(future_to_article):
                article = future_to_article[future]
                try:
                    resolved_url, image_url = future.result()
                    article.original_url = resolved_url
                    article.image_url = image_url
                except Exception as exc:  # pragma: no cover - defensive guard
                    logger.debug("Image enrichment failed for %s: %s", article.original_url, exc)
