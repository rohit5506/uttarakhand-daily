"""LLM article, brief, and govt jobs processor with 3-provider failover.

Failover chain:
  1. Google Gemini (primary -> backup)
  2. NVIDIA NIM (primary -> backup)
  3. Groq (primary -> backup)
  4. Deterministic keyword-based fallback (never crashes the pipeline)
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
import json
import logging
import re
import time
from typing import Any, Literal, TypeVar

from google import genai
from google.genai import types
from openai import APIStatusError, AuthenticationError, NotFoundError, OpenAI, PermissionDeniedError
from pydantic import BaseModel, Field

from backend.config import (
    CATEGORIES,
    DISTRICT_ALIASES,
    GEMINI_BATCH_SIZE,
    HALDWANI_LOCAL_AREAS,
    IMPORTANCE_TIERS,
    JOB_ORGANIZATIONS,
    JOB_UPDATE_TYPES,
    LLM_BATCH_PAUSE_SECONDS,
    UTTARAKHAND_DISTRICTS,
    category_to_slug,
    get_gemini_api_key,
    get_gemini_backup_model,
    get_gemini_primary_model,
    get_groq_api_key,
    get_groq_backup_model,
    get_groq_primary_model,
    get_nvidia_api_key,
    get_nvidia_backup_model,
    get_nvidia_primary_model,
)
from backend.clustering import generate_article_slug, normalize_topic_slug
from backend.sources.base import RawArticle
from backend.sources.jobs_fetcher import RawJobUpdate, generate_job_slug

logger = logging.getLogger(__name__)

TModel = TypeVar("TModel", bound=BaseModel)

NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1"
GROQ_BASE_URL = "https://api.groq.com/openai/v1"
_CODE_FENCE_RE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE)


class ProcessedItem(BaseModel):
    index: int = Field(description="0-based index of the kept input article.")
    headline: str = Field(
        description="Crisp editorial English headline. Translate if source is Hindi."
    )
    summary: str = Field(
        description="Exactly 2 concise, neutral English sentences summarizing the news."
    )
    headline_hi: str = Field(
        description="Clean, natural Hindi headline in Devanagari script."
    )
    summary_hi: str = Field(
        description="Clean, natural 2-sentence Hindi summary in Devanagari script."
    )
    category: Literal["Government", "Good News", "Alerts", "Development", "Local"]
    district: str = Field(
        description=(
            "STRICTLY one of Uttarakhand's exact 13 districts "
            "('Almora', 'Bageshwar', 'Chamoli', 'Champawat', 'Dehradun', 'Haridwar', "
            "'Nainital', 'Pauri Garhwal', 'Pithoragarh', 'Rudraprayag', 'Tehri Garhwal', "
            "'Udham Singh Nagar', 'Uttarkashi') or 'Statewide'."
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
    topic_slug: str | None = Field(
        default=None,
        description=(
            "Optional short lowercase kebab-case thread slug ONLY for major ongoing "
            "multi-day stories (e.g. 'haldwani-monsoon-2027' or 'ukpsc-pcs-2027'). Otherwise null."
        ),
    )


class DailyBriefSchema(BaseModel):
    bullets_en: list[str] = Field(
        description="4 to 5 concise, neutral English bullet points for 'Today in 60 Seconds'."
    )
    bullets_hi: list[str] = Field(
        description="Matching 4 to 5 clean, natural Hindi bullet points in Devanagari script."
    )


class ProcessedBatch(BaseModel):
    kept_articles: list[ProcessedItem] = Field(
        description="Unique, relevant Uttarakhand news items after deduplication."
    )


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
    application_start_date: str | None = Field(
        default=None,
        description="Application start date in YYYY-MM-DD format if explicitly stated, else null.",
    )
    exam_date: str | None = Field(
        default=None,
        description="Exam date in YYYY-MM-DD format if explicitly stated, else null.",
    )
    min_age: int | None = Field(
        default=None,
        description="Minimum age limit in years if explicitly stated, else null.",
    )
    max_age: int | None = Field(
        default=None,
        description="Maximum age limit in years if explicitly stated, else null.",
    )
    age_cutoff_date: str | None = Field(
        default=None,
        description="Age cutoff/as-on date in YYYY-MM-DD format if explicitly stated, else null.",
    )
    application_fee: str | None = Field(
        default=None,
        description="Short application fee text (e.g. 'Gen ₹300 / SC ₹150') if explicitly stated, else null.",
    )
    summary: str = Field(
        description="1 to 2 concise, factual English sentences summarizing the recruitment or exam update."
    )


class ProcessedJobBatch(BaseModel):
    kept_jobs: list[ProcessedJobItem] = Field(
        description="Relevant, unique Uttarakhand govt job and exam updates after deduplication."
    )


_DISTRICT_LOOKUP: dict[str, str] = {
    district.lower(): district for district in UTTARAKHAND_DISTRICTS
}


def normalize_district(raw_district: str | None) -> str:
    """Strictly map any city/town/district string to the 13 official districts or Statewide."""
    if not raw_district:
        return "Statewide"
    cleaned = raw_district.strip()
    lowered = cleaned.lower()

    if lowered in _DISTRICT_LOOKUP:
        return _DISTRICT_LOOKUP[lowered]
    if lowered in DISTRICT_ALIASES:
        return DISTRICT_ALIASES[lowered]

    for alias, official in DISTRICT_ALIASES.items():
        if alias in lowered:
            return official
    for key, official in _DISTRICT_LOOKUP.items():
        if key != "statewide" and key in lowered:
            return official

    return "Statewide"


_SYSTEM_PROMPT = f"""You are the senior news editor for "Uttarakhand Daily", a calm, authoritative bilingual regional news portal.

Given a JSON payload containing `active_developing_stories` and `candidates` (English and/or Hindi):
1. Deduplicate near-identical stories covering the exact same event across English and Hindi sources. When merging duplicates, prefer the entry with `has_image: true` and the clearest details.
2. Drop any item that is clearly unrelated to Uttarakhand, promotional spam, or unreadable.
3. Return valid JSON matching the requested schema. For each kept article in `kept_articles`, return:
   - `index`: the exact 0-based `index` from the input `candidates` list.
   - `headline`: a crisp, neutral English headline (translate Hindi headlines naturally into English; keep proper nouns accurate).
   - `summary`: exactly 2 concise, factual English sentences summarizing the story without clickbait.
   - `headline_hi`: a clean, natural Hindi headline in Devanagari script.
   - `summary_hi`: exactly 2 concise, factual Hindi sentences in Devanagari script matching the English summary.
   - `category`: strictly one of {list(CATEGORIES)}.
     - Government: policies, cabinet decisions, administration, courts, elections
     - Good News: positive community stories, awards, tourism milestones, wildlife/conservation wins
     - Alerts: weather warnings, landslides, road closures, emergencies, health advisories
     - Development: infrastructure, roads, railways, energy, education, healthcare projects
     - Local: district-level civic updates, festivals, culture, everyday local events
   - `district`: STRICTLY one of {list(UTTARAKHAND_DISTRICTS)}. Map cities/towns to their parent district:
     - Haldwani, Kathgodam, Bhimtal, Ramnagar, Kaladhungi -> "Nainital"
     - Rudrapur, Kashipur, Khatima, Sitarganj -> "Udham Singh Nagar"
     - Rishikesh, Mussoorie -> "Dehradun"
     - Roorkee -> "Haridwar"
     - Pauri, Kotdwar -> "Pauri Garhwal"
     - Tehri, Devprayag -> "Tehri Garhwal"
     - Use "Statewide" if it spans multiple districts or the whole state.
   - `importance_tier`: strictly one of {list(IMPORTANCE_TIERS)}:
     - `developing`: ongoing/multi-day major stories (major disasters, prolonged weather alerts, strikes, unfolding investigations, big election/policy developments).
     - `major`: high-impact single-day news (major accidents, cabinet approvals, large infrastructure milestones, significant court rulings).
     - `routine`: standard daily news.
   - `is_local_haldwani`: true if the story relates to any of {list(HALDWANI_LOCAL_AREAS)}, otherwise false.
   - `updates_developing_id`: if this article is clearly a new update to one of `active_developing_stories`, return its exact `id` string (and write an updated 2-sentence summary covering the latest development). Otherwise return null.
"""


_BRIEF_SYSTEM_PROMPT = """You are the senior editor for "Uttarakhand Daily".
Given today's curated Uttarakhand news articles, return valid JSON with:
- `bullets_en`: 4 to 5 crisp, single-sentence English bullet points highlighting the most important developments across Uttarakhand (prioritizing `developing` and `major` stories).
- `bullets_hi`: the corresponding 4 to 5 crisp, natural Hindi bullet points in Devanagari script.
Keep each bullet concise, neutral, factual, and scannable without bullet symbols or markdown prefixes.
"""


_JOBS_SYSTEM_PROMPT = f"""You are an editor for the "Uttarakhand Daily — Govt Jobs & Exams" board.

Given a JSON list of candidate recruitment and exam notices related to Uttarakhand:
1. Keep only genuinely relevant Uttarakhand government job, exam, admit card, result, answer key, or syllabus updates (drop unrelated national news, spam, or generic coaching ads).
2. Deduplicate near-identical updates covering the exact same recruitment/notice (prefer `origin_hint: "uksssc_portal"` or the clearest official details).
3. Translate any Hindi text cleanly into crisp English.
4. Return valid JSON matching the requested schema. For each kept item in `kept_jobs`, return:
   - `index`: exact 0-based `index` from the input list.
   - `title`: concise, clear English title.
   - `organization`: strictly one of {list(JOB_ORGANIZATIONS)}.
   - `update_type`: strictly one of {list(JOB_UPDATE_TYPES)}.
   - `vacancies`: e.g. "186 Posts" if explicitly mentioned, otherwise null.
   - `qualification`: e.g. "12th Pass", "Graduate", "Diploma", "B.Tech" if mentioned, otherwise null.
   - `last_date`: YYYY-MM-DD if a deadline is explicitly stated, otherwise null.
   - `application_start_date`: YYYY-MM-DD if explicitly stated, otherwise null (never guess).
   - `exam_date`: YYYY-MM-DD if explicitly stated, otherwise null (never guess).
   - `min_age`: integer years if explicitly stated, otherwise null (never guess).
   - `max_age`: integer years if explicitly stated, otherwise null (never guess).
   - `age_cutoff_date`: YYYY-MM-DD if explicitly stated, otherwise null (never guess).
   - `application_fee`: short fee summary if explicitly stated, otherwise null.
   - `summary`: 1-2 crisp, factual English sentences without hype or clickbait.
"""


def _add_sentry_breadcrumb(message: str, *, level: str = "warning") -> None:
    try:
        import sentry_sdk

        sentry_sdk.add_breadcrumb(
            category="llm.failover",
            message=message,
            level=level,
        )
    except Exception:
        pass


def _capture_sentry_all_failed_warning(detail: str) -> None:
    try:
        import sentry_sdk

        sentry_sdk.capture_message(detail, level="warning")
    except Exception:
        pass


def _clean_json_text(raw_text: str | None) -> str:
    text = (raw_text or "").strip()
    if text.startswith("```"):
        text = _CODE_FENCE_RE.sub("", text).strip()
    return text


def _short_reason(exc: Exception) -> str:
    msg = str(exc)
    for code in ("503", "429", "500", "502", "504", "401", "403", "404", "408"):
        if code in msg:
            return f"{type(exc).__name__} {code}"
    return f"{type(exc).__name__}: {msg[:80]}"


def _call_gemini(
    *,
    api_key: str,
    model: str,
    attempts: int,
    system_prompt: str,
    user_prompt: str,
    response_schema: type[TModel],
    temperature: float,
) -> TModel:
    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(
            timeout=35000,
            retry_options=types.HttpRetryOptions(
                initial_delay=2.0,
                attempts=attempts,
                http_status_codes=[408, 429, 500, 502, 503, 504],
            ),
        ),
    )
    response = client.models.generate_content(
        model=model,
        contents=user_prompt,
        config=types.GenerateContentConfig(
            system_instruction=system_prompt,
            response_mime_type="application/json",
            response_schema=response_schema,
            temperature=temperature,
        ),
    )
    return response_schema.model_validate_json(_clean_json_text(response.text))


def _call_openai_compat(
    *,
    provider_label: str,
    api_key: str,
    base_url: str,
    timeout: float,
    model: str,
    system_prompt: str,
    user_prompt: str,
    response_schema: type[TModel],
    temperature: float,
) -> TModel:
    client = OpenAI(api_key=api_key, base_url=base_url, timeout=timeout, max_retries=0)
    schema_hint = json.dumps(response_schema.model_json_schema(), ensure_ascii=False)
    full_system_prompt = (
        f"{system_prompt}\n\n"
        f"IMPORTANT: Respond ONLY with valid json matching this JSON Schema:\n{schema_hint}"
    )
    completion = client.chat.completions.create(
        model=model,
        temperature=temperature,
        response_format={"type": "json_object"},
        messages=[
            {"role": "system", "content": full_system_prompt},
            {"role": "user", "content": user_prompt},
        ],
    )
    content = completion.choices[0].message.content if completion.choices else ""
    return response_schema.model_validate_json(_clean_json_text(content))


def call_llm_with_fallback(
    *,
    system_prompt: str,
    user_prompt: str,
    response_schema: type[TModel],
    temperature: float = 0.2,
    simulate_gemini_fail: bool = False,
    stats: dict[str, int] | None = None,
) -> TModel | None:
    """Call Gemini (primary/backup) -> NVIDIA NIM -> Groq with Pydantic validation.

    Returns `None` if every configured provider fails so the caller can run its
    deterministic keyword fallback without crashing.
    """
    first_failure_reason: str | None = None

    def _record_success(model_name: str) -> None:
        if stats is not None:
            stats[model_name] = stats.get(model_name, 0) + 1
        if first_failure_reason:
            logger.info("[LLM] OK via %s (fallback after %s)", model_name, first_failure_reason)
        else:
            logger.info("[LLM] OK via %s", model_name)

    def _record_failure(label: str, exc: Exception) -> None:
        nonlocal first_failure_reason
        reason = _short_reason(exc)
        if first_failure_reason is None:
            first_failure_reason = f"{label}: {reason}"
        msg = f"{label} failed ({reason}); switching to next fallback."
        logger.warning("[LLM] %s", msg)
        _add_sentry_breadcrumb(msg, level="warning")

    # 1. Google Gemini (primary -> backup)
    gemini_key = get_gemini_api_key()
    gemini_models = [
        (get_gemini_primary_model(), 3),
        (get_gemini_backup_model(), 2),
    ]
    if gemini_key:
        for model_name, attempts in gemini_models:
            try:
                if simulate_gemini_fail:
                    raise RuntimeError("503 Simulated Gemini outage (--simulate-gemini-fail)")
                parsed = _call_gemini(
                    api_key=gemini_key,
                    model=model_name,
                    attempts=attempts,
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    response_schema=response_schema,
                    temperature=temperature,
                )
                _record_success(model_name)
                return parsed
            except Exception as exc:
                _record_failure(f"Gemini {model_name}", exc)
    else:
        _record_failure("Gemini", RuntimeError("GEMINI_API_KEY not configured"))

    # 2. NVIDIA NIM (primary -> backup)
    nvidia_key = get_nvidia_api_key()
    if nvidia_key:
        for model_name in (get_nvidia_primary_model(), get_nvidia_backup_model()):
            try:
                parsed = _call_openai_compat(
                    provider_label="NVIDIA",
                    api_key=nvidia_key,
                    base_url=NVIDIA_BASE_URL,
                    timeout=35.0,
                    model=model_name,
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    response_schema=response_schema,
                    temperature=temperature,
                )
                _record_success(model_name)
                return parsed
            except (AuthenticationError, PermissionDeniedError) as exc:
                _record_failure(f"NVIDIA {model_name}", exc)
                break
            except (NotFoundError, APIStatusError) as exc:
                status = getattr(exc, "status_code", None)
                _record_failure(f"NVIDIA {model_name}", exc)
                if status in (401, 403):
                    break
            except Exception as exc:
                _record_failure(f"NVIDIA {model_name}", exc)
    else:
        logger.info("[LLM] NVIDIA_API_KEY not configured; skipping NVIDIA NIM.")

    # 3. Groq (primary -> backup)
    groq_key = get_groq_api_key()
    if groq_key:
        for model_name in (get_groq_primary_model(), get_groq_backup_model()):
            try:
                parsed = _call_openai_compat(
                    provider_label="Groq",
                    api_key=groq_key,
                    base_url=GROQ_BASE_URL,
                    timeout=30.0,
                    model=model_name,
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    response_schema=response_schema,
                    temperature=temperature,
                )
                _record_success(model_name)
                return parsed
            except (AuthenticationError, PermissionDeniedError) as exc:
                _record_failure(f"Groq {model_name}", exc)
                break
            except Exception as exc:
                _record_failure(f"Groq {model_name}", exc)
    else:
        logger.info("[LLM] GROQ_API_KEY not configured; skipping Groq.")

    if stats is not None:
        stats["keyword_fallback"] = stats.get("keyword_fallback", 0) + 1
    warning_msg = f"All LLM providers failed ({first_failure_reason or 'no keys'}); using keyword fallback."
    logger.warning("[LLM] %s", warning_msg)
    _capture_sentry_all_failed_warning(warning_msg)
    return None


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


def _keyword_classify_category(text: str) -> str:
    lowered = text.lower()
    if any(k in lowered for k in ("alert", "warning", "landslide", "flood", "rain", "snow", "accident", "fire", "cloudburst", "closure", "चेतावनी", "भूस्खलन", "बारिश", "हादसा")):
        return "Alerts"
    if any(k in lowered for k in ("cabinet", "cm ", "chief minister", "dhami", "govt", "government", "assembly", "court", "policy", "election", "मंत्रिमंडल", "सरकार", "मुख्यमंत्री")):
        return "Government"
    if any(k in lowered for k in ("highway", "road", "railway", "airport", "project", "ropeway", "metro", "solar", "hospital", "school", "tunnel", "परियोजना", "सड़क", "रेलवे")):
        return "Development"
    if any(k in lowered for k in ("award", "tiger", "conservation", "record", "tourism", "festival", "success", "medal", "सम्मान", "पर्यटन", "उपलब्धि")):
        return "Good News"
    return "Local"


def _keyword_fallback_articles(batch: list[RawArticle]) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    for raw in batch:
        combined = f"{raw.headline} {raw.summary_snippet}"
        category = _keyword_classify_category(combined)
        district = normalize_district(combined)
        lowered = combined.lower()
        is_haldwani = any(area.lower() in lowered for area in HALDWANI_LOCAL_AREAS)
        tier = "major" if category == "Alerts" else "routine"
        snippet = (raw.summary_snippet or "").strip()
        summary = snippet[:280] if snippet and snippet != raw.headline else f"{raw.headline}. Reported by {raw.source_name}."
        records.append(
            {
                "headline": raw.headline.strip(),
                "summary": summary,
                "headline_hi": raw.headline.strip() if raw.original_language == "hi" else None,
                "summary_hi": summary if raw.original_language == "hi" else None,
                "category": category,
                "district": district,
                "source_name": raw.source_name,
                "original_url": raw.original_url,
                "slug": generate_article_slug(raw.headline.strip(), raw.original_url),
                "topic_slug": None,
                "image_url": raw.image_url or _fallback_image_for_category(category),
                "original_language": raw.original_language,
                "importance_tier": tier,
                "is_local_haldwani": is_haldwani,
                "expires_at": _compute_expires_at(raw.published_at, tier),
                "published_at": raw.published_at.isoformat(),
            }
        )
    return records


def process_articles(
    raw_articles: list[RawArticle],
    active_developing: list[dict[str, Any]] | None = None,
    *,
    simulate_gemini_fail: bool = False,
    stats: dict[str, int] | None = None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Process raw articles in small batches with multi-provider LLM failover."""
    if not raw_articles:
        return [], []

    active_list = active_developing or []
    valid_developing_ids = {
        str(story["id"]) for story in active_list if story.get("id")
    }

    processed_records: list[dict[str, Any]] = []
    developing_updates: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    seen_developing_updates: set[str] = set()

    slices = list(range(0, len(raw_articles), GEMINI_BATCH_SIZE))
    for slice_idx, start in enumerate(slices):
        if slice_idx > 0:
            time.sleep(LLM_BATCH_PAUSE_SECONDS)

        batch = raw_articles[start : start + GEMINI_BATCH_SIZE]
        prompt = _build_batch_payload(batch, active_list)
        parsed = call_llm_with_fallback(
            system_prompt=_SYSTEM_PROMPT,
            user_prompt=prompt,
            response_schema=ProcessedBatch,
            temperature=0.2,
            simulate_gemini_fail=simulate_gemini_fail,
            stats=stats,
        )

        if parsed is None:
            for rec in _keyword_fallback_articles(batch):
                if rec["original_url"] not in seen_urls:
                    seen_urls.add(rec["original_url"])
                    processed_records.append(rec)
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
            normalized_district = normalize_district(item.district)
            processed_records.append(
                {
                    "headline": item.headline.strip(),
                    "summary": item.summary.strip(),
                    "headline_hi": (item.headline_hi or "").strip() or None,
                    "summary_hi": (item.summary_hi or "").strip() or None,
                    "category": item.category,
                    "district": normalized_district,
                    "source_name": raw.source_name,
                    "original_url": raw.original_url,
                    "slug": generate_article_slug(item.headline.strip(), raw.original_url),
                    "topic_slug": normalize_topic_slug(item.topic_slug)
                    if tier in ("developing", "major")
                    else None,
                    "image_url": image_url,
                    "original_language": raw.original_language,
                    "importance_tier": tier,
                    "is_local_haldwani": bool(item.is_local_haldwani),
                    "expires_at": expires_at,
                    "published_at": raw.published_at.isoformat(),
                }
            )

    logger.info(
        "Processed %d raw candidates into %d new articles and %d developing updates.",
        len(raw_articles),
        len(processed_records),
        len(developing_updates),
    )
    return processed_records, developing_updates


def generate_daily_brief(
    articles: list[dict[str, Any]],
    *,
    simulate_gemini_fail: bool = False,
    stats: dict[str, int] | None = None,
) -> dict[str, Any] | None:
    """Generate a 4-5 bullet bilingual 'Today in 60 Seconds' brief."""
    if not articles:
        return None

    tier_rank = {"developing": 0, "major": 1, "routine": 2}
    ordered = sorted(
        articles,
        key=lambda a: tier_rank.get(str(a.get("importance_tier") or "routine"), 2),
    )[:20]

    payload = json.dumps(
        [
            {
                "headline": a.get("headline", ""),
                "summary": a.get("summary", ""),
                "district": a.get("district", "Statewide"),
                "category": a.get("category", "Local"),
                "importance_tier": a.get("importance_tier", "routine"),
            }
            for a in ordered
        ],
        ensure_ascii=False,
        indent=2,
    )

    parsed = call_llm_with_fallback(
        system_prompt=_BRIEF_SYSTEM_PROMPT,
        user_prompt=payload,
        response_schema=DailyBriefSchema,
        temperature=0.2,
        simulate_gemini_fail=simulate_gemini_fail,
        stats=stats,
    )

    ist_today = datetime.now(timezone(timedelta(hours=5, minutes=30))).date().isoformat()
    if parsed is None:
        bullets_en = [str(a.get("headline") or "").strip() for a in ordered[:5] if a.get("headline")]
        bullets_hi = [
            str(a.get("headline_hi") or a.get("headline") or "").strip()
            for a in ordered[:5]
            if a.get("headline_hi") or a.get("headline")
        ]
        if not bullets_en:
            return None
        return {
            "brief_date": ist_today,
            "bullets_en": bullets_en,
            "bullets_hi": bullets_hi or bullets_en,
        }

    bullets_en = [b.strip() for b in parsed.bullets_en if b.strip()][:5]
    bullets_hi = [b.strip() for b in parsed.bullets_hi if b.strip()][:5]
    if not bullets_en:
        return None

    logger.info(
        "Generated daily brief for %s (%d EN / %d HI bullets).",
        ist_today,
        len(bullets_en),
        len(bullets_hi),
    )
    return {
        "brief_date": ist_today,
        "bullets_en": bullets_en,
        "bullets_hi": bullets_hi or bullets_en,
    }


def _validate_iso_date(raw_date: str | None) -> str | None:
    if not raw_date:
        return None
    cleaned = raw_date.strip()
    try:
        return date.fromisoformat(cleaned).isoformat()
    except ValueError:
        return None


def _validate_age(raw_age: int | None) -> int | None:
    if raw_age is None:
        return None
    try:
        age = int(raw_age)
    except (TypeError, ValueError):
        return None
    return age if 14 <= age <= 80 else None


def _keyword_fallback_jobs(batch: list[RawJobUpdate]) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    for raw in batch:
        lowered = f"{raw.title} {raw.snippet}".lower()
        if "uksssc" in lowered:
            org = "UKSSSC"
        elif "ukpsc" in lowered:
            org = "UKPSC"
        elif "police" in lowered:
            org = "Uttarakhand Police"
        elif "high court" in lowered:
            org = "High Court Nainital"
        else:
            org = "Other"

        if "admit card" in lowered:
            utype = "Admit Card"
        elif "answer key" in lowered:
            utype = "Answer Key"
        elif "result" in lowered:
            utype = "Result"
        elif "syllabus" in lowered or "notice" in lowered:
            utype = "Syllabus / Notice"
        else:
            utype = "Vacancy"

        snippet = (raw.snippet or "").strip()
        summary = snippet[:260] if snippet and snippet != raw.title else f"{raw.title} ({raw.source_name})."
        records.append(
            {
                "slug": generate_job_slug(org, raw.title, raw.apply_url),
                "title": raw.title.strip(),
                "organization": org,
                "update_type": utype,
                "vacancies": None,
                "qualification": None,
                "last_date": None,
                "application_start_date": None,
                "exam_date": None,
                "min_age": None,
                "max_age": None,
                "age_cutoff_date": None,
                "application_fee": None,
                "summary": summary,
                "apply_url": raw.apply_url,
                "published_at": raw.published_at.isoformat(),
            }
        )
    return records


def process_job_updates(
    raw_jobs: list[RawJobUpdate],
    *,
    simulate_gemini_fail: bool = False,
    stats: dict[str, int] | None = None,
) -> list[dict[str, Any]]:
    """Classify and enrich Uttarakhand govt job updates with LLM failover."""
    if not raw_jobs:
        return []

    processed_records: list[dict[str, Any]] = []
    seen_urls: set[str] = set()

    slices = list(range(0, len(raw_jobs), GEMINI_BATCH_SIZE))
    for slice_idx, start in enumerate(slices):
        if slice_idx > 0:
            time.sleep(LLM_BATCH_PAUSE_SECONDS)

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

        parsed = call_llm_with_fallback(
            system_prompt=_JOBS_SYSTEM_PROMPT,
            user_prompt=payload,
            response_schema=ProcessedJobBatch,
            temperature=0.1,
            simulate_gemini_fail=simulate_gemini_fail,
            stats=stats,
        )

        if parsed is None:
            for rec in _keyword_fallback_jobs(batch):
                if rec["apply_url"] not in seen_urls:
                    seen_urls.add(rec["apply_url"])
                    processed_records.append(rec)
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
                    "slug": generate_job_slug(org, item.title, raw.apply_url),
                    "title": item.title.strip(),
                    "organization": org,
                    "update_type": item.update_type,
                    "vacancies": item.vacancies.strip() if item.vacancies else None,
                    "qualification": (
                        item.qualification.strip() if item.qualification else None
                    ),
                    "last_date": _validate_iso_date(item.last_date),
                    "application_start_date": _validate_iso_date(
                        item.application_start_date
                    ),
                    "exam_date": _validate_iso_date(item.exam_date),
                    "min_age": _validate_age(item.min_age),
                    "max_age": _validate_age(item.max_age),
                    "age_cutoff_date": _validate_iso_date(item.age_cutoff_date),
                    "application_fee": (
                        item.application_fee.strip()[:120]
                        if item.application_fee
                        else None
                    ),
                    "summary": item.summary.strip(),
                    "apply_url": raw.apply_url,
                    "published_at": raw.published_at.isoformat(),
                }
            )

    logger.info(
        "Processed %d raw job updates into %d unique records.",
        len(raw_jobs),
        len(processed_records),
    )
    return processed_records
