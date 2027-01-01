"""Deterministic, zero-API multi-source story clustering for ShikharSetu.

Uses only the Python standard library (`re`, `difflib`, `collections`, `hashlib`,
`datetime`) so it adds zero extra dependencies and zero LLM cost.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone
from difflib import SequenceMatcher
import hashlib
import re
from typing import Any

_NON_ALNUM_RE = re.compile(r"[^a-z0-9\s]+")
_MULTI_SPACE_RE = re.compile(r"\s+")
_KEBAB_CLEAN_RE = re.compile(r"[^a-z0-9]+")

_STOP_WORDS: frozenset[str] = frozenset(
    {
        "a",
        "an",
        "the",
        "and",
        "or",
        "but",
        "in",
        "on",
        "at",
        "to",
        "for",
        "of",
        "with",
        "by",
        "from",
        "as",
        "is",
        "are",
        "was",
        "were",
        "be",
        "been",
        "being",
        "has",
        "have",
        "had",
        "it",
        "its",
        "this",
        "that",
        "these",
        "those",
        "after",
        "before",
        "over",
        "under",
        "into",
        "out",
        "up",
        "down",
        "will",
        "would",
        "can",
        "could",
        "may",
        "new",
        "says",
        "said",
        "amid",
        "more",
        "also",
        # Generic Uttarakhand news filler words
        "uttarakhand",
        "news",
        "today",
        "latest",
        "breaking",
        "report",
        "reports",
        "update",
        "updates",
        "live",
        "watch",
        "video",
        "hindi",
    }
)

CLUSTER_WINDOW_HOURS = 36
JACCARD_THRESHOLD = 0.55
SEQUENCE_THRESHOLD = 0.72


def generate_article_slug(headline: str, original_url: str) -> str:
    """Create a deterministic, URL-safe ASCII slug with an 8-char hash suffix."""
    base = _KEBAB_CLEAN_RE.sub("-", (headline or "").lower()).strip("-")[:72].strip("-")
    if not base:
        base = "uk-news"
    digest = hashlib.md5((original_url or headline).encode("utf-8")).hexdigest()[:8]
    return f"{base}-{digest}"


def normalize_topic_slug(raw: str | None) -> str | None:
    """Sanitize optional developing-story thread slug into short lowercase kebab-case."""
    if not raw:
        return None
    cleaned = _KEBAB_CLEAN_RE.sub("-", raw.strip().lower()).strip("-")[:60].strip("-")
    return cleaned if len(cleaned) >= 4 else None


def normalize_headline(headline: str) -> tuple[str, set[str]]:
    """Normalize an English headline into a cleaned string and token set."""
    lowered = _NON_ALNUM_RE.sub(" ", (headline or "").lower())
    tokens = [
        tok
        for tok in _MULTI_SPACE_RE.sub(" ", lowered).strip().split(" ")
        if len(tok) > 1 and tok not in _STOP_WORDS
    ]
    return " ".join(tokens), set(tokens)


def _parse_iso_datetime(value: Any) -> datetime | None:
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if not value:
        return None
    text = str(value).strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(text)
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _districts_compatible(d1: str, d2: str) -> bool:
    """Never cluster across completely different districts unless both are Statewide."""
    a = (d1 or "Statewide").strip().lower()
    b = (d2 or "Statewide").strip().lower()
    return a == b


def _similarity_match(
    norm_a: str,
    tokens_a: set[str],
    norm_b: str,
    tokens_b: set[str],
) -> bool:
    if not norm_a or not norm_b:
        return False

    union = tokens_a | tokens_b
    if union:
        jaccard = len(tokens_a & tokens_b) / len(union)
        if jaccard >= JACCARD_THRESHOLD:
            return True

    ratio = SequenceMatcher(None, norm_a, norm_b).ratio()
    return ratio >= SEQUENCE_THRESHOLD


def _make_cluster_id(seed: str) -> str:
    digest = hashlib.md5(seed.encode("utf-8")).hexdigest()[:12]
    return f"cls_{digest}"


def cluster_articles(
    articles: list[dict[str, Any]],
    *,
    existing_articles: list[dict[str, Any]] | None = None,
) -> dict[str, int]:
    """Assign deterministic `cluster_id` values to `articles` in-place.

    Rules:
    - Existing `cluster_id` values (locked from DB or prior runs) are never overwritten.
    - Only pairs within the same 36-hour window sharing the same `district`
      (never across different districts unless both are `Statewide`) and sharing
      either `district` or `category` are compared.
    - Uses token Jaccard >= 0.55 OR SequenceMatcher ratio >= 0.72.

    Returns a summary dict with `total_articles`, `total_clusters`, and `multi_source_groups`.
    """
    if not articles:
        return {"total_articles": 0, "total_clusters": 0, "multi_source_groups": 0}

    # Pre-index locked existing articles (oldest first so earliest article seeds cluster_id)
    candidates: list[dict[str, Any]] = []
    for item in existing_articles or []:
        cid = item.get("cluster_id") or _make_cluster_id(
            str(item.get("id") or item.get("original_url") or item.get("headline") or "")
        )
        norm_text, tokens = normalize_headline(str(item.get("headline") or ""))
        candidates.append(
            {
                "cluster_id": str(cid),
                "district": str(item.get("district") or "Statewide"),
                "category": str(item.get("category") or "Local"),
                "published_at": _parse_iso_datetime(item.get("published_at")),
                "norm_text": norm_text,
                "tokens": tokens,
            }
        )

    # Sort new articles oldest-first so the earliest article deterministically anchors cluster_id
    ordered = sorted(
        articles,
        key=lambda a: _parse_iso_datetime(a.get("published_at")) or datetime.min.replace(tzinfo=timezone.utc),
    )

    cluster_sizes: dict[str, int] = defaultdict(int)

    for article in ordered:
        locked_cid = str(article.get("cluster_id") or "").strip()
        norm_text, tokens = normalize_headline(str(article.get("headline") or ""))
        district = str(article.get("district") or "Statewide")
        category = str(article.get("category") or "Local")
        pub_dt = _parse_iso_datetime(article.get("published_at"))

        if locked_cid:
            assigned_cid = locked_cid
        else:
            assigned_cid = ""
            for cand in candidates:
                if not _districts_compatible(district, cand["district"]):
                    continue
                if pub_dt and cand["published_at"]:
                    delta_hours = abs((pub_dt - cand["published_at"]).total_seconds()) / 3600.0
                    if delta_hours > CLUSTER_WINDOW_HOURS:
                        continue
                # Must share district or category (already same district above)
                if category != cand["category"] and district.lower() != cand["district"].lower():
                    continue
                if _similarity_match(norm_text, tokens, cand["norm_text"], cand["tokens"]):
                    assigned_cid = cand["cluster_id"]
                    break

            if not assigned_cid:
                seed = str(
                    article.get("id")
                    or article.get("original_url")
                    or article.get("slug")
                    or article.get("headline")
                    or ""
                )
                assigned_cid = _make_cluster_id(seed)

            article["cluster_id"] = assigned_cid

        cluster_sizes[assigned_cid] += 1
        candidates.append(
            {
                "cluster_id": assigned_cid,
                "district": district,
                "category": category,
                "published_at": pub_dt,
                "norm_text": norm_text,
                "tokens": tokens,
            }
        )

    multi_source_groups = sum(1 for count in cluster_sizes.values() if count > 1)
    return {
        "total_articles": len(articles),
        "total_clusters": len(cluster_sizes),
        "multi_source_groups": multi_source_groups,
    }
