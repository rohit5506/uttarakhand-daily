"""Cloudflare R2 (S3-compatible) media & job PDF mirroring with strict guardrails."""

from __future__ import annotations

import hashlib
import io
import ipaddress
import logging
import socket
from urllib.parse import urlparse

import boto3
import httpx
from botocore.exceptions import BotoCoreError, ClientError
from PIL import Image, UnidentifiedImageError

from backend.config import (
    HTTP_TIMEOUT_SECONDS,
    MAX_R2_IMAGE_UPLOADS_PER_RUN,
    MAX_R2_PDF_MIRRORS_PER_RUN,
    get_r2_access_key_id,
    get_r2_bucket_name,
    get_r2_endpoint_url,
    get_r2_public_url,
    get_r2_secret_access_key,
)

logger = logging.getLogger(__name__)

_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/128.0.0.0 Safari/537.36"
)
_MAX_IMAGE_BYTES = 5 * 1024 * 1024   # 5 MB hard cap
_MAX_PDF_BYTES = 15 * 1024 * 1024    # 15 MB hard cap
_MAX_IMAGE_WIDTH = 800
_WEBP_QUALITY = 80
_IMMUTABLE_CACHE_CONTROL = "public, max-age=2592000, immutable"

# Per-run Class A write operation budget counters
_image_uploads_used = 0
_pdf_uploads_used = 0


def reset_upload_budget() -> None:
    """Reset per-run R2 upload counters."""
    global _image_uploads_used, _pdf_uploads_used
    _image_uploads_used = 0
    _pdf_uploads_used = 0


def get_upload_budget_usage() -> dict[str, int]:
    """Return current per-run R2 upload counts and limits."""
    return {
        "image_uploads_used": _image_uploads_used,
        "image_uploads_limit": MAX_R2_IMAGE_UPLOADS_PER_RUN,
        "pdf_uploads_used": _pdf_uploads_used,
        "pdf_uploads_limit": MAX_R2_PDF_MIRRORS_PER_RUN,
    }


def url_hash(url: str) -> str:
    """Return a stable short SHA-256 hex digest for R2 object keys."""
    return hashlib.sha256(url.encode("utf-8")).hexdigest()[:16]


def is_r2_configured() -> bool:
    return all(
        (
            get_r2_endpoint_url(),
            get_r2_access_key_id(),
            get_r2_secret_access_key(),
            get_r2_bucket_name(),
            get_r2_public_url(),
        )
    )


def _create_r2_client():
    return boto3.client(
        "s3",
        endpoint_url=get_r2_endpoint_url(),
        aws_access_key_id=get_r2_access_key_id(),
        aws_secret_access_key=get_r2_secret_access_key(),
        region_name="auto",
    )


def _is_safe_ip(ip_str: str) -> bool:
    try:
        ip = ipaddress.ip_address(ip_str)
    except ValueError:
        return False
    return not (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_reserved
        or ip.is_multicast
        or ip.is_unspecified
    )


def _is_safe_external_url(url: str) -> bool:
    """Basic SSRF protection: require https:// and block private/localhost targets."""
    parsed = urlparse(url)
    if parsed.scheme.lower() != "https" or not parsed.hostname:
        return False

    hostname = parsed.hostname.lower().strip(".")
    if (
        hostname == "localhost"
        or hostname.endswith(".local")
        or hostname.endswith(".internal")
        or hostname.endswith(".localhost")
    ):
        return False

    # Reject literal private/loopback IP addresses directly
    try:
        ipaddress.ip_address(hostname)
        return _is_safe_ip(hostname)
    except ValueError:
        pass

    # Resolve DNS and reject any private/reserved target IP
    try:
        infos = socket.getaddrinfo(hostname, parsed.port or 443, proto=socket.IPPROTO_TCP)
    except socket.gaierror:
        return False

    if not infos:
        return False
    return all(_is_safe_ip(str(info[4][0])) for info in infos)


def _object_exists(s3_client, bucket: str, key: str) -> bool:
    """Return True if `key` already exists in R2 via head_object."""
    try:
        s3_client.head_object(Bucket=bucket, Key=key)
        return True
    except ClientError as exc:
        code = str(exc.response.get("Error", {}).get("Code", ""))
        if code in {"404", "NoSuchKey", "NotFound"}:
            return False
        logger.debug("head_object error for %s: %s", key, exc)
        return False
    except BotoCoreError as exc:
        logger.debug("head_object BotoCoreError for %s: %s", key, exc)
        return False


def _stream_download(
    url: str,
    *,
    max_bytes: int,
    timeout: float,
    allowed_content_prefixes: tuple[str, ...],
) -> bytes | None:
    """Stream-download a URL with Content-Type validation and hard byte cap."""
    with httpx.Client(
        timeout=timeout,
        follow_redirects=True,
        headers={"User-Agent": _USER_AGENT},
    ) as client:
        with client.stream("GET", url) as resp:
            resp.raise_for_status()
            if not _is_safe_external_url(str(resp.url)):
                logger.warning("Blocked unsafe redirect target: %s", resp.url)
                return None

            content_type = resp.headers.get("content-type", "").split(";", 1)[0].strip().lower()
            if not any(content_type.startswith(prefix) for prefix in allowed_content_prefixes):
                logger.warning(
                    "Skipping download for %s: unexpected Content-Type '%s'",
                    url,
                    content_type,
                )
                return None

            content_length = resp.headers.get("content-length")
            if content_length and content_length.isdigit() and int(content_length) > max_bytes:
                logger.warning(
                    "Skipping download for %s: Content-Length %s exceeds %d bytes",
                    url,
                    content_length,
                    max_bytes,
                )
                return None

            chunks: list[bytes] = []
            total = 0
            for chunk in resp.iter_bytes():
                total += len(chunk)
                if total > max_bytes:
                    logger.warning(
                        "Skipping download for %s: streamed bytes exceeded %d byte cap",
                        url,
                        max_bytes,
                    )
                    return None
                chunks.append(chunk)

            return b"".join(chunks)


def upload_image_from_url(image_url: str | None, article_hash: str) -> str | None:
    """Download, validate, compress to WebP, and upload a thumbnail to Cloudflare R2.

    Falls back safely to the original `image_url` if R2 env vars are missing,
    budget is exhausted, URL fails SSRF/MIME/size checks, or upload fails.
    """
    global _image_uploads_used

    if not image_url or image_url.startswith("/"):
        return image_url

    if not is_r2_configured():
        logger.debug("R2 not configured; keeping original image_url.")
        return image_url

    public_url = get_r2_public_url()
    if image_url.startswith(public_url):
        return image_url

    if not _is_safe_external_url(image_url):
        logger.warning("Rejected unsafe/non-HTTPS image URL: %s", image_url)
        return image_url

    object_key = f"thumbnails/{article_hash}.webp"
    bucket = get_r2_bucket_name()

    try:
        s3 = _create_r2_client()
        if _object_exists(s3, bucket, object_key):
            reused_url = f"{public_url}/{object_key}"
            logger.debug("Reusing existing R2 thumbnail: %s", object_key)
            return reused_url

        if _image_uploads_used >= MAX_R2_IMAGE_UPLOADS_PER_RUN:
            logger.warning(
                "R2 image upload budget (%d) reached; keeping original image_url.",
                MAX_R2_IMAGE_UPLOADS_PER_RUN,
            )
            return image_url

        raw_bytes = _stream_download(
            image_url,
            max_bytes=_MAX_IMAGE_BYTES,
            timeout=HTTP_TIMEOUT_SECONDS,
            allowed_content_prefixes=("image/",),
        )
        if not raw_bytes:
            return image_url

        with Image.open(io.BytesIO(raw_bytes)) as img:
            if img.mode in ("RGBA", "LA", "P"):
                img = img.convert("RGBA")
            else:
                img = img.convert("RGB")

            if img.width > _MAX_IMAGE_WIDTH:
                ratio = _MAX_IMAGE_WIDTH / float(img.width)
                new_height = max(1, int(round(img.height * ratio)))
                img = img.resize(
                    (_MAX_IMAGE_WIDTH, new_height),
                    Image.Resampling.LANCZOS,
                )

            buffer = io.BytesIO()
            img.save(buffer, format="WEBP", quality=_WEBP_QUALITY, method=6)
            webp_bytes = buffer.getvalue()

        s3.put_object(
            Bucket=bucket,
            Key=object_key,
            Body=webp_bytes,
            ContentType="image/webp",
            CacheControl=_IMMUTABLE_CACHE_CONTROL,
        )
        _image_uploads_used += 1
        uploaded_url = f"{public_url}/{object_key}"
        logger.info(
            "Uploaded thumbnail to R2 (%d/%d): %s (%d bytes)",
            _image_uploads_used,
            MAX_R2_IMAGE_UPLOADS_PER_RUN,
            object_key,
            len(webp_bytes),
        )
        return uploaded_url
    except (httpx.HTTPError, UnidentifiedImageError, OSError, BotoCoreError, ClientError) as exc:
        logger.warning(
            "R2 thumbnail upload failed for %s; falling back to original URL: %s",
            image_url,
            exc,
        )
        return image_url


def is_pdf_url(url: str | None) -> bool:
    if not url:
        return False
    path = urlparse(url).path.lower()
    return path.endswith(".pdf")


def mirror_pdf_from_url(pdf_url: str | None, job_hash: str) -> str | None:
    """Download a job PDF (max 15 MB) and mirror it to Cloudflare R2.

    Returns the R2 public URL on success, or `None` if URL is invalid/non-PDF,
    R2 is unconfigured, budget is exhausted, or download/upload fails.
    """
    global _pdf_uploads_used

    if not is_pdf_url(pdf_url):
        return None

    if not is_r2_configured():
        logger.debug("R2 not configured; skipping PDF mirroring.")
        return None

    assert pdf_url is not None
    if not _is_safe_external_url(pdf_url):
        logger.warning("Rejected unsafe/non-HTTPS PDF URL: %s", pdf_url)
        return None

    object_key = f"job-pdfs/{job_hash}.pdf"
    bucket = get_r2_bucket_name()
    public_url = get_r2_public_url()

    try:
        s3 = _create_r2_client()
        if _object_exists(s3, bucket, object_key):
            reused_url = f"{public_url}/{object_key}"
            logger.debug("Reusing existing R2 PDF: %s", object_key)
            return reused_url

        if _pdf_uploads_used >= MAX_R2_PDF_MIRRORS_PER_RUN:
            logger.warning(
                "R2 PDF mirror budget (%d) reached; skipping %s",
                MAX_R2_PDF_MIRRORS_PER_RUN,
                pdf_url,
            )
            return None

        pdf_bytes = _stream_download(
            pdf_url,
            max_bytes=_MAX_PDF_BYTES,
            timeout=15.0,
            allowed_content_prefixes=("application/pdf", "application/octet-stream"),
        )
        if not pdf_bytes or not pdf_bytes.startswith(b"%PDF"):
            logger.warning("Skipping PDF mirror for %s: invalid PDF payload.", pdf_url)
            return None

        s3.put_object(
            Bucket=bucket,
            Key=object_key,
            Body=pdf_bytes,
            ContentType="application/pdf",
            CacheControl=_IMMUTABLE_CACHE_CONTROL,
        )
        _pdf_uploads_used += 1
        mirrored_url = f"{public_url}/{object_key}"
        logger.info(
            "Mirrored job PDF to R2 (%d/%d): %s (%d bytes)",
            _pdf_uploads_used,
            MAX_R2_PDF_MIRRORS_PER_RUN,
            object_key,
            len(pdf_bytes),
        )
        return mirrored_url
    except (httpx.HTTPError, BotoCoreError, ClientError, OSError) as exc:
        logger.warning("R2 PDF mirror failed for %s: %s", pdf_url, exc)
        return None
