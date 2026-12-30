"""Periodic health check for all configured LLM models (Gemini, NVIDIA NIM, Groq).

Usage:
    python -m backend.check_models
    python -m backend.check_models --dry-run
    python -m backend.check_models --always-notify
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from html import escape
import json
import logging
import sys
import time

from backend.config import (
    get_gemini_api_key,
    get_gemini_backup_model,
    get_gemini_primary_model,
    get_groq_api_key,
    get_groq_backup_model,
    get_groq_primary_model,
    get_nvidia_api_key,
    get_nvidia_backup_model,
    get_nvidia_primary_model,
    get_sentry_dsn,
)
from backend.notifier import send_telegram_alert
from backend.processor import (
    GROQ_BASE_URL,
    NVIDIA_BASE_URL,
    DailyBriefSchema,
    _call_gemini,
    _call_openai_compat,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)

_TEST_SYSTEM_PROMPT = (
    "Return valid json with bullets_en (list of 2 short English strings) "
    "and bullets_hi (list of 2 short Hindi strings)."
)
_TEST_USER_PROMPT = json.dumps(
    [{"headline": "Rain alert in Nainital", "summary": "Yellow alert issued for Nainital."}]
)


@dataclass
class ModelCheckResult:
    provider: str
    role: str
    model: str
    status: str  # "PASS", "FAIL", "SKIP"
    latency_s: float | None = None
    detail: str = ""


def _check_one(provider: str, role: str, model: str, fn) -> ModelCheckResult:
    start = time.monotonic()
    try:
        res = fn()
        elapsed = time.monotonic() - start
        return ModelCheckResult(
            provider=provider,
            role=role,
            model=model,
            status="PASS",
            latency_s=elapsed,
            detail=f"en={len(res.bullets_en)}, hi={len(res.bullets_hi)}",
        )
    except Exception as exc:
        elapsed = time.monotonic() - start
        return ModelCheckResult(
            provider=provider,
            role=role,
            model=model,
            status="FAIL",
            latency_s=elapsed,
            detail=f"{type(exc).__name__}: {str(exc)[:140]}",
        )


def run_model_health_checks() -> list[ModelCheckResult]:
    results: list[ModelCheckResult] = []

    gemini_key = get_gemini_api_key()
    for role, model in (
        ("Primary", get_gemini_primary_model()),
        ("Backup", get_gemini_backup_model()),
    ):
        if not gemini_key:
            results.append(ModelCheckResult("Gemini", role, model, "SKIP", detail="Missing GEMINI_API_KEY"))
            continue
        results.append(
            _check_one(
                "Gemini",
                role,
                model,
                lambda m=model: _call_gemini(
                    api_key=gemini_key,
                    model=m,
                    attempts=1,
                    system_prompt=_TEST_SYSTEM_PROMPT,
                    user_prompt=_TEST_USER_PROMPT,
                    response_schema=DailyBriefSchema,
                    temperature=0.2,
                ),
            )
        )

    nvidia_key = get_nvidia_api_key()
    for role, model in (
        ("Primary", get_nvidia_primary_model()),
        ("Backup", get_nvidia_backup_model()),
    ):
        if not nvidia_key:
            results.append(ModelCheckResult("NVIDIA", role, model, "SKIP", detail="Missing NVIDIA_API_KEY"))
            continue
        results.append(
            _check_one(
                "NVIDIA",
                role,
                model,
                lambda m=model: _call_openai_compat(
                    provider_label="NVIDIA",
                    api_key=nvidia_key,
                    base_url=NVIDIA_BASE_URL,
                    timeout=35.0,
                    model=m,
                    system_prompt=_TEST_SYSTEM_PROMPT,
                    user_prompt=_TEST_USER_PROMPT,
                    response_schema=DailyBriefSchema,
                    temperature=0.2,
                ),
            )
        )

    groq_key = get_groq_api_key()
    for role, model in (
        ("Primary", get_groq_primary_model()),
        ("Backup", get_groq_backup_model()),
    ):
        if not groq_key:
            results.append(ModelCheckResult("Groq", role, model, "SKIP", detail="Missing GROQ_API_KEY"))
            continue
        results.append(
            _check_one(
                "Groq",
                role,
                model,
                lambda m=model: _call_openai_compat(
                    provider_label="Groq",
                    api_key=groq_key,
                    base_url=GROQ_BASE_URL,
                    timeout=30.0,
                    model=m,
                    system_prompt=_TEST_SYSTEM_PROMPT,
                    user_prompt=_TEST_USER_PROMPT,
                    response_schema=DailyBriefSchema,
                    temperature=0.2,
                ),
            )
        )

    return results


def format_health_report_telegram(results: list[ModelCheckResult]) -> str:
    failed = [r for r in results if r.status == "FAIL"]
    header = (
        f"⚠️ <b>LLM Health Check — {len(failed)} Model(s) Failed</b>"
        if failed
        else "✅ <b>LLM Health Check — All Models Healthy</b>"
    )
    lines = [header, ""]
    for r in results:
        icon = "✅" if r.status == "PASS" else ("❌" if r.status == "FAIL" else "⏭️")
        lat = f" ({r.latency_s:.1f}s)" if r.latency_s is not None else ""
        extra = f"\n    <i>{escape(r.detail)}</i>" if r.status == "FAIL" else ""
        lines.append(
            f"{icon} <b>{escape(r.provider)} {escape(r.role)}</b>: "
            f"<code>{escape(r.model)}</code>{lat}{extra}"
        )
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Check health of all configured LLM models.")
    parser.add_argument("--dry-run", action="store_true", help="Print report without sending Telegram/Sentry alerts.")
    parser.add_argument(
        "--always-notify",
        action="store_true",
        help="Send Telegram report even if all models pass (default notifies only on failures).",
    )
    args = parser.parse_args(argv)

    results = run_model_health_checks()
    for r in results:
        lat = f"{r.latency_s:.2f}s" if r.latency_s is not None else "-"
        logger.info("%-6s | %-7s | %-40s | %-4s | %6s | %s", r.provider, r.role, r.model, r.status, lat, r.detail)

    failed = [r for r in results if r.status == "FAIL"]
    report = format_health_report_telegram(results)

    if args.dry_run:
        print("\n=== TELEGRAM HEALTH REPORT PREVIEW ===")
        print(report)
        print("=== END PREVIEW ===")
    else:
        if failed or args.always_notify:
            send_telegram_alert(report)
        sentry_dsn = get_sentry_dsn()
        if failed and sentry_dsn:
            try:
                import sentry_sdk

                sentry_sdk.init(dsn=sentry_dsn, data_collection={"user_info": False})
                failed_names = ", ".join(f"{r.provider}:{r.model}" for r in failed)
                sentry_sdk.capture_message(
                    f"LLM health check failed for: {failed_names}",
                    level="warning",
                )
            except Exception as exc:
                logger.warning("Failed to report model health warning to Sentry: %s", exc)

    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
