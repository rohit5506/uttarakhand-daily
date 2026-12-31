"""Dual-mode email digest sender (Resend OR dedicated Gmail SMTP).

Controlled purely by `EMAIL_PROVIDER`:
  - "resend": uses `resend.Batch.send(...)` capped at 90 emails/run
  - "smtp": uses `smtplib.SMTP` + `starttls()` individually capped at 80 emails/run
  - unset / empty: skips gracefully without failing the pipeline
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from email.utils import formataddr
from html import escape
import logging
import smtplib
from typing import Any
from urllib.parse import quote, urlparse

from backend.config import (
    get_email_provider,
    get_resend_api_key,
    get_resend_from_email,
    get_site_url,
    get_smtp_from_name,
    get_smtp_host,
    get_smtp_password,
    get_smtp_port,
    get_smtp_user,
)
from backend.db import get_active_subscribers

logger = logging.getLogger(__name__)

MAX_RESEND_EMAILS_PER_RUN = 90
MAX_SMTP_EMAILS_PER_RUN = 80
_IST = timezone(timedelta(hours=5, minutes=30))


def _safe_http_url(url: Any) -> str | None:
    raw = str(url or "").strip()
    if not raw:
        return None
    parsed = urlparse(raw)
    if parsed.scheme in {"http", "https"} and parsed.netloc:
        return raw
    return None


def build_digest_subject() -> str:
    today_str = datetime.now(_IST).strftime("%d %b %Y")
    return f"Uttarakhand Daily — {today_str}: 60-Second Brief & Govt Jobs"


def build_unsubscribe_url(unsubscribe_token: str, site_url: str) -> str:
    base = site_url.rstrip("/") if site_url else ""
    encoded = quote(unsubscribe_token, safe="")
    return f"{base}/api/unsubscribe?token={encoded}"


def build_subscriber_email_bodies(
    *,
    daily_brief: dict[str, Any] | None,
    govt_jobs: list[dict[str, Any]],
    wants_daily_brief: bool,
    wants_govt_jobs: bool,
    unsubscribe_token: str,
    site_url: str,
) -> tuple[str, str] | None:
    """Build mobile-friendly HTML and plain-text bodies for one subscriber.

    Returns `None` if there is no matching content for this subscriber's preferences.
    """
    bullets = list((daily_brief or {}).get("bullets_en") or [])[:5]
    include_brief = wants_daily_brief and len(bullets) > 0
    include_jobs = wants_govt_jobs and len(govt_jobs) > 0

    if not include_brief and not include_jobs:
        return None

    today_str = datetime.now(_IST).strftime("%d %b %Y")
    unsub_url = build_unsubscribe_url(unsubscribe_token, site_url)
    portal_url = site_url or "https://uttarakhand-daily.vercel.app"

    # Plain-text version
    text_lines: list[str] = [f"Uttarakhand Daily — {today_str}", ""]
    if include_brief:
        text_lines.append("TODAY IN 60 SECONDS")
        for b in bullets:
            text_lines.append(f"- {b}")
        text_lines.append("")

    if include_jobs:
        text_lines.append("NEW GOVT JOBS & EXAMS (LAST 24H)")
        for job in govt_jobs[:8]:
            title = str(job.get("title") or "").strip()
            org = str(job.get("organization") or "Other").strip()
            utype = str(job.get("update_type") or "Notice").strip()
            last_date = str(job.get("last_date") or "").strip()
            deadline = f" · Last Date: {last_date}" if last_date else ""
            apply_url = _safe_http_url(job.get("apply_url")) or portal_url
            mirror_url = _safe_http_url(job.get("mirrored_pdf_url"))
            text_lines.append(f"* {title} ({org} | {utype}{deadline})")
            text_lines.append(f"  Apply/View: {apply_url}")
            if mirror_url:
                text_lines.append(f"  Mirror PDF: {mirror_url}")
        text_lines.append("")

    text_lines.extend(
        [
            f"Read full coverage: {portal_url}",
            f"Unsubscribe in 1 click: {unsub_url}",
        ]
    )

    # Mobile-friendly HTML version
    html_sections: list[str] = []
    if include_brief:
        bullet_items = "".join(
            f'<li style="margin:0 0 10px;line-height:1.55;color:#292524;">{escape(str(b))}</li>'
            for b in bullets
        )
        html_sections.append(
            f"""
            <div style="margin:0 0 22px;">
              <h2 style="margin:0 0 10px;font-size:16px;color:#065f46;">Today in 60 Seconds</h2>
              <ul style="margin:0;padding-left:18px;font-size:14px;">{bullet_items}</ul>
            </div>
            """
        )

    if include_jobs:
        job_cards: list[str] = []
        for job in govt_jobs[:8]:
            title = escape(str(job.get("title") or "").strip())
            org = escape(str(job.get("organization") or "Other").strip())
            utype = escape(str(job.get("update_type") or "Notice").strip())
            last_date = str(job.get("last_date") or "").strip()
            deadline_html = (
                f' &middot; <strong style="color:#b45309;">Last Date: {escape(last_date)}</strong>'
                if last_date
                else ""
            )
            apply_url = _safe_http_url(job.get("apply_url")) or portal_url
            mirror_url = _safe_http_url(job.get("mirrored_pdf_url"))
            mirror_link = (
                f' &nbsp;&middot;&nbsp; <a href="{escape(mirror_url)}" style="color:#065f46;text-decoration:underline;">Mirror PDF</a>'
                if mirror_url
                else ""
            )
            job_cards.append(
                f"""
                <div style="margin:0 0 12px;padding:12px 14px;border:1px solid #e7e5e4;border-radius:10px;background:#fafaf9;">
                  <div style="font-size:14px;font-weight:600;color:#1c1917;margin:0 0 4px;">{title}</div>
                  <div style="font-size:12px;color:#57534e;margin:0 0 8px;">{org} &middot; {utype}{deadline_html}</div>
                  <div style="font-size:12px;">
                    <a href="{escape(apply_url)}" style="color:#065f46;font-weight:600;text-decoration:none;">View / Apply &rarr;</a>{mirror_link}
                  </div>
                </div>
                """
            )
        html_sections.append(
            f"""
            <div style="margin:0 0 22px;">
              <h2 style="margin:0 0 10px;font-size:16px;color:#065f46;">New Govt Jobs &amp; Exams</h2>
              {"".join(job_cards)}
            </div>
            """
        )

    html_body = f"""<!doctype html>
<html lang="en">
  <body style="margin:0;padding:16px;background:#f5f5f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1c1917;">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e7e5e4;border-radius:14px;overflow:hidden;">
      <div style="padding:18px 22px;background:#065f46;color:#fafaf9;">
        <div style="font-size:18px;font-weight:700;">Uttarakhand Daily</div>
        <div style="font-size:12px;opacity:0.9;margin-top:2px;">{escape(today_str)} &middot; Morning Digest</div>
      </div>
      <div style="padding:20px 22px;">
        {"".join(html_sections)}
        <div style="margin-top:16px;text-align:center;">
          <a href="{escape(portal_url)}" style="display:inline-block;padding:10px 20px;border-radius:999px;background:#065f46;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;">Read Full Coverage &rarr;</a>
        </div>
      </div>
      <div style="padding:14px 22px;background:#fafaf9;border-top:1px solid #e7e5e4;font-size:11px;color:#78716c;text-align:center;">
        You received this because you subscribed on Uttarakhand Daily.<br />
        <a href="{escape(unsub_url)}" style="color:#57534e;text-decoration:underline;">Unsubscribe in 1 click</a>
      </div>
    </div>
  </body>
</html>"""

    return html_body, "\n".join(text_lines)


def _prepare_messages(
    *,
    subscribers: list[dict[str, Any]],
    daily_brief: dict[str, Any] | None,
    govt_jobs: list[dict[str, Any]],
    site_url: str,
    cap: int,
) -> list[dict[str, str]]:
    prepared: list[dict[str, str]] = []
    for sub in subscribers:
        if len(prepared) >= cap:
            break
        email_addr = str(sub.get("email") or "").strip()
        token = str(sub.get("unsubscribe_token") or "").strip()
        if not email_addr or not token:
            continue

        bodies = build_subscriber_email_bodies(
            daily_brief=daily_brief,
            govt_jobs=govt_jobs,
            wants_daily_brief=bool(sub.get("wants_daily_brief", True)),
            wants_govt_jobs=bool(sub.get("wants_govt_jobs", True)),
            unsubscribe_token=token,
            site_url=site_url,
        )
        if bodies is None:
            continue

        html_body, text_body = bodies
        prepared.append(
            {
                "to": email_addr,
                "html": html_body,
                "text": text_body,
            }
        )
    return prepared


def _send_via_resend(messages: list[dict[str, str]], subject: str) -> int:
    api_key = get_resend_api_key()
    from_email = get_resend_from_email()
    if not api_key:
        logger.warning("EMAIL_PROVIDER=resend but RESEND_API_KEY is missing; skipping.")
        return 0

    import resend

    resend.api_key = api_key
    sent_count = 0
    # Resend Batch supports up to 100 emails per call; keep batches clean
    for start in range(0, len(messages), 50):
        chunk = messages[start : start + 50]
        payload = [
            {
                "from": from_email,
                "to": [msg["to"]],
                "subject": subject,
                "html": msg["html"],
                "text": msg["text"],
            }
            for msg in chunk
        ]
        try:
            resend.Batch.send(payload)
            sent_count += len(chunk)
        except Exception as exc:
            logger.warning("Resend batch send failed (%s).", type(exc).__name__)
    return sent_count


def _send_via_smtp(messages: list[dict[str, str]], subject: str) -> int:
    host = get_smtp_host()
    port = get_smtp_port()
    user = get_smtp_user()
    password = get_smtp_password()
    from_name = get_smtp_from_name()

    if not user or not password:
        logger.warning("EMAIL_PROVIDER=smtp but SMTP_USER/SMTP_PASSWORD missing; skipping.")
        return 0

    sent_count = 0
    try:
        with smtplib.SMTP(host, port, timeout=20) as server:
            server.ehlo()
            server.starttls()
            server.ehlo()
            server.login(user, password)

            for msg_data in messages:
                try:
                    msg = EmailMessage()
                    msg["Subject"] = subject
                    msg["From"] = formataddr((from_name, user))
                    msg["To"] = msg_data["to"]
                    msg.set_content(msg_data["text"])
                    msg.add_alternative(msg_data["html"], subtype="html")
                    server.send_message(msg)
                    sent_count += 1
                except Exception as exc:
                    # Never log subscriber email addresses
                    logger.warning(
                        "SMTP delivery failed for one recipient (%s).",
                        type(exc).__name__,
                    )
    except Exception as exc:
        logger.warning("SMTP session error (%s).", type(exc).__name__)

    return sent_count


def format_email_dry_run_preview(
    *,
    daily_brief: dict[str, Any] | None,
    govt_jobs: list[dict[str, Any]],
) -> str:
    provider = get_email_provider() or "disabled"
    subject = build_digest_subject()
    site_url = get_site_url()
    bodies = build_subscriber_email_bodies(
        daily_brief=daily_brief,
        govt_jobs=govt_jobs,
        wants_daily_brief=True,
        wants_govt_jobs=True,
        unsubscribe_token="sample-unsubscribe-token",
        site_url=site_url,
    )
    if bodies is None:
        return (
            f"Mode: {provider} | Eligible: 0 (no brief or job content)\n"
            f"Subject: {subject}"
        )

    _, text_body = bodies
    return (
        f"Mode: {provider}\n"
        f"Subject: {subject}\n"
        f"--- Plain-Text Preview ---\n{text_body}"
    )


def send_email_digest(
    *,
    daily_brief: dict[str, Any] | None,
    govt_jobs: list[dict[str, Any]],
) -> int:
    """Send daily digest emails via Resend or SMTP. Returns number of emails sent."""
    provider = get_email_provider()
    if not provider:
        logger.info("EMAIL_PROVIDER not configured; skipping email digest.")
        return 0

    if provider not in ("resend", "smtp"):
        logger.warning("Unsupported EMAIL_PROVIDER=%r; skipping email digest.", provider)
        return 0

    subscribers = get_active_subscribers()
    if not subscribers:
        logger.info("No active email subscribers found; skipping email digest.")
        return 0

    cap = MAX_RESEND_EMAILS_PER_RUN if provider == "resend" else MAX_SMTP_EMAILS_PER_RUN
    site_url = get_site_url()
    subject = build_digest_subject()

    messages = _prepare_messages(
        subscribers=subscribers,
        daily_brief=daily_brief,
        govt_jobs=govt_jobs,
        site_url=site_url,
        cap=cap,
    )
    if not messages:
        logger.info("No eligible subscribers for today's email content.")
        return 0

    if provider == "resend":
        sent = _send_via_resend(messages, subject)
    else:
        sent = _send_via_smtp(messages, subject)

    logger.info("Sent %d email digest message(s) via %s.", sent, provider)
    return sent
