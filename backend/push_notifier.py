"""Privacy-safe PWA Web Push sender for urgent ShikharSetu job alerts."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
import logging
import os
from typing import Any

from backend.config import get_site_url, get_supabase_service_key, get_supabase_url

logger = logging.getLogger(__name__)

_IST = timezone(timedelta(hours=5, minutes=30))
_MAX_PAYLOAD_BYTES = 3500


def _get_vapid_config() -> tuple[str, str, str]:
    pub = (os.getenv("VAPID_PUBLIC_KEY") or "").strip()
    priv = (os.getenv("VAPID_PRIVATE_KEY") or "").strip()
    sub = (os.getenv("VAPID_SUBJECT") or "").strip()
    return pub, priv, sub


def _create_client():
    from supabase import create_client

    url = get_supabase_url()
    key = get_supabase_service_key()
    if not url or not key:
        return None
    return create_client(url, key)


def _compact_payload(
    *,
    title: str,
    body: str,
    url: str,
    tag: str,
) -> str:
    safe_url = url if url.startswith("/") else "/jobs"
    payload = {
        "title": title[:80],
        "body": body[:180],
        "url": safe_url,
        "tag": tag[:64],
    }
    encoded = json.dumps(payload, ensure_ascii=False)
    while len(encoded.encode("utf-8")) > _MAX_PAYLOAD_BYTES and len(payload["body"]) > 20:
        payload["body"] = payload["body"][:-20].rstrip() + "…"
        encoded = json.dumps(payload, ensure_ascii=False)
    return encoded


def build_push_payloads(
    *,
    new_jobs: list[dict[str, Any]] | None = None,
    closing_jobs: list[dict[str, Any]] | None = None,
) -> dict[str, str]:
    """Build compact <3500-byte JSON Web Push payloads."""
    payloads: dict[str, str] = {}
    today_ist = datetime.now(_IST).strftime("%Y-%m-%d")

    if new_jobs:
        if len(new_jobs) == 1:
            j = new_jobs[0]
            slug = str(j.get("slug") or "").strip()
            target = f"/jobs/{slug}" if slug else "/jobs"
            payloads["new_jobs"] = _compact_payload(
                title=f"New {j.get('organization') or 'UK'} Job Alert",
                body=str(j.get("title") or "New recruitment notification posted."),
                url=target,
                tag=f"new-job-{today_ist}",
            )
        else:
            payloads["new_jobs"] = _compact_payload(
                title=f"{len(new_jobs)} New Uttarakhand Govt Jobs",
                body=str(new_jobs[0].get("title") or "Tap to view today's recruitment updates."),
                url="/jobs",
                tag=f"new-jobs-{today_ist}",
            )

    if closing_jobs:
        soonest = closing_jobs[0]
        slug = str(soonest.get("slug") or "").strip()
        target = f"/jobs/{slug}" if slug else "/jobs"
        last_date = str(soonest.get("last_date") or today_ist)
        payloads["closing_soon"] = _compact_payload(
            title=f"Deadline Closing Soon ({last_date})",
            body=str(soonest.get("title") or "Apply before the deadline closes."),
            url=target,
            tag=f"deadline-{today_ist}",
        )

    return payloads


def _fetch_closing_within_3_days(client) -> list[dict[str, Any]]:
    today = datetime.now(_IST).date()
    cutoff = today + timedelta(days=3)
    try:
        resp = (
            client.table("govt_jobs")
            .select("slug, title, organization, last_date")
            .eq("is_hidden", False)
            .not_.is_("last_date", "null")
            .gte("last_date", today.isoformat())
            .lte("last_date", cutoff.isoformat())
            .order("last_date", desc=False)
            .limit(5)
            .execute()
        )
        return list(resp.data or [])
    except Exception as exc:
        logger.warning("Failed to query closing-soon jobs for push: %s", exc)
        return []


def send_push_alerts(
    *,
    new_jobs: list[dict[str, Any]] | None = None,
    dry_run: bool = False,
    test_push: bool = False,
) -> dict[str, int]:
    """Send Web Push notifications to active `push_subscriptions` rows.

    Returns `{"push_sent": int, "push_cleaned": int}`.
    Skips gracefully if VAPID env vars are unset.
    """
    pub, priv, subject = _get_vapid_config()
    if not pub or not priv or not subject:
        logger.info(
            "VAPID credentials not configured (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / "
            "VAPID_SUBJECT); skipping Web Push notifications."
        )
        return {"push_sent": 0, "push_cleaned": 0}

    client = _create_client()
    if client is None:
        return {"push_sent": 0, "push_cleaned": 0}

    try:
        sub_resp = (
            client.table("push_subscriptions")
            .select("id, endpoint, p256dh, auth, wants_new_jobs, wants_closing_soon")
            .eq("is_active", True)
            .limit(500)
            .execute()
        )
        subscriptions = list(sub_resp.data or [])
    except Exception as exc:
        logger.warning("Could not query push_subscriptions (table ready?): %s", exc)
        return {"push_sent": 0, "push_cleaned": 0}

    if test_push:
        site_label = get_site_url() or "ShikharSetu"
        payloads = {
            "new_jobs": _compact_payload(
                title="ShikharSetu Test Alert",
                body=f"Web Push alerts are working cleanly ({site_label}).",
                url="/jobs",
                tag="shikharsetu-test",
            )
        }
    else:
        closing_jobs = _fetch_closing_within_3_days(client)
        payloads = build_push_payloads(new_jobs=new_jobs, closing_jobs=closing_jobs)

    if not payloads or not subscriptions:
        logger.info(
            "Web Push skipped (payloads=%d, active_devices=%d).",
            len(payloads),
            len(subscriptions),
        )
        return {"push_sent": 0, "push_cleaned": 0}

    if dry_run:
        print("\n=== WEB PUSH DRY-RUN PREVIEW ===")
        print(f"Active devices: {len(subscriptions)}")
        for kind, raw_json in payloads.items():
            print(f"[{kind}] ({len(raw_json.encode('utf-8'))} bytes): {raw_json}")
        print("=== END WEB PUSH DRY-RUN PREVIEW ===\n")
        return {"push_sent": 0, "push_cleaned": 0}

    from pywebpush import WebPushException, webpush

    sent = 0
    cleaned = 0
    now_iso = datetime.now(timezone.utc).isoformat()

    for sub in subscriptions:
        sub_id = sub.get("id")
        endpoint = sub.get("endpoint")
        p256dh = sub.get("p256dh")
        auth = sub.get("auth")
        if not endpoint or not p256dh or not auth:
            continue

        chosen_payload = None
        if test_push and "new_jobs" in payloads:
            chosen_payload = payloads["new_jobs"]
        elif sub.get("wants_new_jobs") and "new_jobs" in payloads:
            chosen_payload = payloads["new_jobs"]
        elif sub.get("wants_closing_soon") and "closing_soon" in payloads:
            chosen_payload = payloads["closing_soon"]

        if not chosen_payload:
            continue

        try:
            resp = webpush(
                subscription_info={
                    "endpoint": endpoint,
                    "keys": {"p256dh": p256dh, "auth": auth},
                },
                data=chosen_payload,
                vapid_private_key=priv,
                vapid_claims={"sub": subject},
                ttl=86400,
                timeout=10,
            )
            status = getattr(resp, "status_code", 201)
            if status in (200, 201, 202):
                sent += 1
                if sub_id:
                    client.table("push_subscriptions").update(
                        {"last_success_at": now_iso}
                    ).eq("id", sub_id).execute()
        except WebPushException as exc:
            code = getattr(getattr(exc, "response", None), "status_code", None)
            if code in (404, 410) and sub_id:
                try:
                    client.table("push_subscriptions").delete().eq("id", sub_id).execute()
                    cleaned += 1
                except Exception:
                    pass
            else:
                logger.warning("Web Push transient failure (HTTP %s); continuing.", code)
        except Exception:
            logger.warning("Web Push send failed for one device; continuing.")

    logger.info("Web Push complete: sent=%d, cleaned=%d.", sent, cleaned)
    return {"push_sent": sent, "push_cleaned": cleaned}
