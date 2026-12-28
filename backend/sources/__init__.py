"""Registry of enabled Uttarakhand Daily news sources."""

from __future__ import annotations

from backend.sources.base import NewsSource
from backend.sources.rss_fetcher import GoogleNewsRSSSource


def get_default_sources(*, fetch_images: bool = True) -> list[NewsSource]:
    """Return all configured news source instances.

    To add a new source (e.g. X API), create a module in `backend/sources/`,
    subclass `NewsSource`, and append it to the returned list.
    """
    return [
        GoogleNewsRSSSource(fetch_images=fetch_images),
    ]
