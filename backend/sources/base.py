"""Base interface and data models for modular news sources."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime
from typing import Literal


@dataclass(slots=True)
class RawArticle:
    """Normalized raw article produced by any source plugin."""

    headline: str
    summary_snippet: str
    source_name: str
    original_url: str
    image_url: str | None
    original_language: Literal["en", "hi"]
    published_at: datetime
    media_image_url: str | None = None


class NewsSource(ABC):
    """Abstract base class for pluggable Uttarakhand news sources.

    Add new sources (e.g. X API, official press releases) in `backend/sources/`
    by subclassing `NewsSource` and registering them in `sources/__init__.py`.
    """

    @property
    @abstractmethod
    def name(self) -> str:
        """Human-readable source identifier for logs."""

    @abstractmethod
    def fetch(self) -> list[RawArticle]:
        """Fetch recent candidate articles from this source."""
