"""Gemini 2.5 Flash article processor for dedup, translation, summary, and tagging."""

from __future__ import annotations

from datetime import date, timedelta
import json
import logging
from typing import Any, Literal

from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from backend.config import (
    CATEGORIES,
    GEMINI_BATCH_SIZE,
    GEMINI_MODEL,
    HALDWANI_LOCAL_AREAS,
    IMPORTANCE_TIERS,
    JOB_ORGANIZATIONS,
    JOB_UPDATE_TYPES,
    UTTARAKHAND_DISTRICTS,
    category_to_slug,
    get_gemini_api_key,
)
from backend.sources.base import RawArticle
from backend.sources.jobs_fetcher import RawJobUpdate

logger = logging.getLogger(__name__)


class ProcessedItem(BaseModel):
    index: int = Field(description="0-based index of the kept input article.")
    headline: str = Field(
        description="Crisp editorial English headline. Translate if source is Hindi."
    )
    summary: str = Field(
        description="Exactly 2 concise, neutral English sentences summarizing the news."
    )
    category: Literal["Government", "Good News", "Alerts", "Development", "Local"]
    district: str = Field(
        description=(
            "Primary Uttarakhand district or city (e.g. Dehradun, Nainital, Haldwani, "
            "Haridwar, Rishikesh, Almora, Pithoragarh, etc.), or 'Statewide'."
        )
    )
    importance_tier: Literal["developing", "major", "routine"] = Field(
        default="routine",
        description=(
            "'developing' for ongoing multi-day major stories, "
            "'major' for high-impact single-day news, 'routine' for standard daily news."
        ),
    )
    is_local_haldwani: bool = Field(
        default=False,
        description=(
            "True if the story relates to Haldwani, Nainital, Kathgodam, "
            "Kaladhungi, Bhimtal, Ramnagar, or Rudrapur."
        ),
    )
    updates_developing_id: str | None = Field(
        default=None,
        description=(
            "If this article is a follow-up update to one of the active developing "
            "stories provided, set this to that story's exact `id`. Otherwise null."
        ),
    )


class ProcessedBatch(BaseModel):
    kept_articles: list[ProcessedItem] = Field(
        description="Unique, relevant Uttarakhand news items after deduplication."
    )


_SYSTEM_PROMPT = f"""You are the senior news editor for "Uttarakhand Daily", a calm, authoritative regional news portal.

Given a JSON payload containing `active_developing_stories` and `candidates` (English and/or Hindi):
1. Deduplicate near-identical stories covering the exact same event across English and Hindi sources. When merging duplicates, prefer the entry with `has_image: true` and the clearest details.
2. Drop any item that is clearly unrelated to Uttarakhand, promotional spam, or unreadable.
3. For each kept article, return:
   - `index`: the exact 0-based `index` from the input `candidates` list.
   - `headline`: a crisp, neutral English headline (translate Hindi headlines naturally into English; keep proper nouns accurate).
   - `summary`: exactly 2 concise, factual English sentences summarizing the story without clickbait.
   - `category`: strictly one of {list(CATEGORIES)}.
     - Government: policies, cabinet decisions, administration, courts, elections
     - Good News: positive community stories, awards, tourism milestones, wildlife/conservation wins
     - Alerts: weather warnings, landslides, road closures, emergencies, health advisories
     - Development: infrastructure, roads, railways, energy, education, healthcare projects
     - Local: district-level civic updates, festivals, culture, everyday local events
   - `district`: the primary Uttarakhand district/city from {list(UTTARAKHAND_DISTRICTS)} (or "Statewide" if it spans the state).
   - `importance_tier`: strictly one of {list(IMPORTANCE_TIERS)}:
     - `developing`: ongoing/multi-day major stories (major disasters, prolonged weather alerts, strikes, unfolding investigations, big election/policy developments).
     - `major`: high-impact single-day news (major accidents, cabinet approvals, large infrastructure milestones, significant court rulings).
     - `routine`: standard daily news.
   - `is_local_haldwani`: true if the story relates to any of {list(HALDWANI_LOCAL_AREAS)}, otherwise false.
   - `updates_developing_id`: if this article is clearly a new update to one of `active_developing_stories`, return its exact `id` string (and write an updated 2-sentence summary covering the latest development). Otherwise return null.
"""


def _fallback_image_for_category(category: str) -> str:
    return f"/fallbacks/{category_to_slug(category)}.svg"


def _compute_expires_at(published_at: Any, importance_tier: str) -> str:
    lifetime = timedelta(days=7) if importance_tier in ("developing", "major") else timedelta(hours=48)
    return (published_at + lifetime).isoformat()


def _build_batch_payload(
    batch: list[RawArticle],
    active_developing: list[dict[str, Any]],
) -> str:
    payload = {
        "active_developing_stories": [
            {
                "id": str(story.get("id") or ""),
                "headline": str(story.get("headline") or ""),
                "summary": str(story.get("summary") or "")[:240],
            }
            for story in active_developing
            if story.get("id")
        ],
        "candidates": [
            {
                "index": idx,
                "headline": article.headline,
                "snippet": article.summary_snippet[:400],
                "source_name": article.source_name,
                "language": article.original_language,
                "has_image": bool(article.image_url),
            }
            for idx, article in enumerate(batch)
        ],
    }
    return json.dumps(payload, ensure_ascii=False, indent=2)


def process_articles(
    raw_articles: list[RawArticle],
    active_developing: list[dict[str, Any]] | None = None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Process raw articles in batches using `gemini-3.5-flash-lite`.

    Returns `(new_articles, developing_updates)`.
    """
    if not raw_articles:
        return [], []

    api_key = get_gemini_api_key()
    if not api_key:
        raise RuntimeError("Missing GEMINI_API_KEY in environment.")

    active_list = active_developing or []
    valid_developing_ids = {
        str(story["id"]) for story in active_list if story.get("id")
    }

    client = genai.Client(api_key=api_key)
    processed_records: list[dict[str, Any]] = []
    developing_updates: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    seen_developing_updates: set[str] = set()

    for start in range(0, len(raw_articles), GEMINI_BATCH_SIZE):
        batch = raw_articles[start : start + GEMINI_BATCH_SIZE]
        prompt = _build_batch_payload(batch, active_list)

        try:
            response = client.models.generate_content(
                model=GEMINI_MODEL,
                contents=prompt,
                config=types.GenerateContentConfig(
                    system_instruction=_SYSTEM_PROMPT,
                    response_mime_type="application/json",
                    response_schema=ProcessedBatch,
                    temperature=0.2,
                ),
            )
            parsed = ProcessedBatch.model_validate_json(response.text)
        except Exception as exc:
            logger.error("Gemini batch processing failed for slice %d: %s", start, exc)
            continue

        for item in parsed.kept_articles:
            if item.index < 0 or item.index >= len(batch):
                continue
            if item.category not in CATEGORIES:
                continue

            raw = batch[item.index]
            tier = (
                item.importance_tier
                if item.importance_tier in IMPORTANCE_TIERS
                else "routine"
            )
            expires_at = _compute_expires_at(raw.published_at, tier)

            # Follow-up update to an existing developing story
            update_id = (item.updates_developing_id or "").strip()
            if (
                update_id
                and update_id in valid_developing_ids
                and update_id not in seen_developing_updates
            ):
                seen_developing_updates.add(update_id)
                developing_updates.append(
                    {
                        "id": update_id,
                        "summary": item.summary.strip(),
                        "published_at": raw.published_at.isoformat(),
                        "expires_at": (raw.published_at + timedelta(days=7)).isoformat(),
                    }
                )
                continue

            if raw.original_url in seen_urls:
                continue
            seen_urls.add(raw.original_url)

            image_url = raw.image_url or _fallback_image_for_category(item.category)
            processed_records.append(
                {
                    "headline": item.headline.strip(),
                    "summary": item.summary.strip(),
                    "category": item.category,
                    "district": (item.district or "Statewide").strip() or "Statewide",
                    "source_name": raw.source_name,
                    "original_url": raw.original_url,
                    "image_url": image_url,
                    "original_language": raw.original_language,
                    "importance_tier": tier,
                    "is_local_haldwani": bool(item.is_local_haldwani),
                    "expires_at": expires_at,
                    "published_at": raw.published_at.isoformat(),
                }
            )

    logger.info(
        "Gemini processed %d raw candidates into %d new articles and %d developing updates.",
        len(raw_articles),
        len(processed_records),
        len(developing_updates),
    )
    return processed_records, developing_updates


class ProcessedJobItem(BaseModel):
    index: int = Field(description="0-based index of the kept input job update.")
    title: str = Field(
        description="Crisp English title (translate if Hindi, keep exam/post names accurate)."
    )
    organization: Literal[
        "UKSSSC",
        "UKPSC",
        "Uttarakhand Police",
        "High Court Nainital",
        "Other",
    ]
    update_type: Literal[
        "Vacancy",
        "Admit Card",
        "Result",
        "Answer Key",
        "Syllabus / Notice",
    ]
    vacancies: str | None = Field(
        default=None,
        description="Number of posts if mentioned (e.g. '186 Posts'), else null.",
    )
    qualification: str | None = Field(
        default=None,
        description="Minimum qualification if mentioned (e.g. '12th Pass', 'Graduate', 'Diploma'), else null.",
    )
    last_date: str | None = Field(
        default=None,
        description="Application deadline in YYYY-MM-DD format if explicitly stated, else null.",
    )
    summary: str = Field(
        description="1 to 2 concise, factual English sentences summarizing the recruitment or exam update."
    )


class ProcessedJobBatch(BaseModel):
    kept_jobs: list[ProcessedJobItem] = Field(
        description="Relevant, unique Uttarakhand govt job and exam updates after deduplication."
    )


_JOBS_SYSTEM_PROMPT = f"""You are an editor for the "Uttarakhand Daily — Govt Jobs & Exams" board.

Given a JSON list of candidate recruitment and exam notices related to Uttarakhand:
1. Keep only genuinely relevant Uttarakhand government job, exam, admit card, result, answer key, or syllabus updates (drop unrelated national news, spam, or generic coaching ads).
2. Deduplicate near-identical updates covering the exact same recruitment/notice (prefer `origin_hint: "uksssc_portal"` or the clearest official details).
3. Translate any Hindi text cleanly into crisp English.
4. For each kept item, return:
   - `index`: exact 0-based `index` from the input list.
   - `title`: concise, clear English title.
   - `organization`: strictly one of {list(JOB_ORGANIZATIONS)}.
   - `update_type`: strictly one of {list(JOB_UPDATE_TYPES)}.
   - `vacancies`: e.g. "186 Posts" if explicitly mentioned, otherwise null.
   - `qualification`: e.g. "12th Pass", "Graduate", "Diploma", "B.Tech" if mentioned, otherwise null.
   - `last_date`: YYYY-MM-DD if a deadline is explicitly stated, otherwise null.
   - `summary`: 1-2 crisp, factual English sentences without hype or clickbait.
"""


def _validate_iso_date(raw_date: str | None) -> str | None:
    if not raw_date:
        return None
    cleaned = raw_date.strip()
    try:
        return date.fromisoformat(cleaned).isoformat()
    except ValueError:
        return None


def process_job_updates(raw_jobs: list[RawJobUpdate]) -> list[dict[str, Any]]:
    """Classify and enrich Uttarakhand govt job updates using `gemini-3.5-flash-lite`."""
    if not raw_jobs:
        return []

    api_key = get_gemini_api_key()
    if not api_key:
        raise RuntimeError("Missing GEMINI_API_KEY in environment.")

    client = genai.Client(api_key=api_key)
    processed_records: list[dict[str, Any]] = []
    seen_urls: set[str] = set()

    for start in range(0, len(raw_jobs), GEMINI_BATCH_SIZE):
        batch = raw_jobs[start : start + GEMINI_BATCH_SIZE]
        payload = json.dumps(
            [
                {
                    "index": idx,
                    "title": item.title,
                    "snippet": item.snippet[:400],
                    "source_name": item.source_name,
                    "origin_hint": item.origin_hint,
                }
                for idx, item in enumerate(batch)
            ],
            ensure_ascii=False,
            indent=2,
        )

        try:
            response = client.models.generate_content(
                model=GEMINI_MODEL,
                contents=payload,
                config=types.GenerateContentConfig(
                    system_instruction=_JOBS_SYSTEM_PROMPT,
                    response_mime_type="application/json",
                    response_schema=ProcessedJobBatch,
                    temperature=0.1,
                ),
            )
            parsed = ProcessedJobBatch.model_validate_json(response.text)
        except Exception as exc:
            logger.error("Gemini jobs batch failed for slice %d: %s", start, exc)
            continue

        for item in parsed.kept_jobs:
            if item.index < 0 or item.index >= len(batch):
                continue
            if item.update_type not in JOB_UPDATE_TYPES:
                continue

            raw = batch[item.index]
            if raw.apply_url in seen_urls:
                continue
            seen_urls.add(raw.apply_url)

            org = item.organization if item.organization in JOB_ORGANIZATIONS else "Other"
            processed_records.append(
                {
                    "title": item.title.strip(),
                    "organization": org,
                    "update_type": item.update_type,
                    "vacancies": item.vacancies.strip() if item.vacancies else None,
                    "qualification": (
                        item.qualification.strip() if item.qualification else None
                    ),
                    "last_date": _validate_iso_date(item.last_date),
                    "summary": item.summary.strip(),
                    "apply_url": raw.apply_url,
                    "published_at": raw.published_at.isoformat(),
                }
            )

    logger.info(
        "Gemini processed %d raw job updates into %d unique records.",
        len(raw_jobs),
        len(processed_records),
    )
    return processed_records
