"""Cloudflare R2 (S3-compatible) media & job PDF mirroring helpers."""

from __future__ import annotations

import hashlib
import io
import logging
from urllib.parse import urlparse

import boto3
import httpx
from botocore.exceptions import BotoCoreError, ClientError
from PIL import Image, UnidentifiedImageError

from backend.config import (
    HTTP_TIMEOUT_SECONDS,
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
_MAX_PDF_BYTES = 15 * 1024 * 1024  # 15 MB
_MAX_IMAGE_WIDTH = 800
_WEBP_QUALITY = 80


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


def upload_image_from_url(image_url: str | None, article_hash: str) -> str | None:
    """Download an image, resize/compress to WebP, and upload to Cloudflare R2.

    Falls back safely to the original `image_url` if R2 env vars are missing,
    if the URL is a local `/fallbacks/` asset, or if download/upload fails.
    """
    if not image_url or image_url.startswith("/"):
        return image_url

    parsed = urlparse(image_url)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        return image_url

    if not is_r2_configured():
        logger.debug("R2 not configured; keeping original image_url.")
        return image_url

    public_url = get_r2_public_url()
    if image_url.startswith(public_url):
        return image_url

    object_key = f"thumbnails/{article_hash}.webp"

    try:
        with httpx.Client(
            timeout=HTTP_TIMEOUT_SECONDS,
            follow_redirects=True,
            headers={"User-Agent": _USER_AGENT},
        ) as client:
            resp = client.get(image_url)
            resp.raise_for_status()
            raw_bytes = resp.content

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

        s3 = _create_r2_client()
        s3.put_object(
            Bucket=get_r2_bucket_name(),
            Key=object_key,
            Body=webp_bytes,
            ContentType="image/webp",
            CacheControl="public, max-age=604800",
        )
        uploaded_url = f"{public_url}/{object_key}"
        logger.info("Uploaded thumbnail to R2: %s (%d bytes)", object_key, len(webp_bytes))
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

    Returns the R2 public URL on success, or `None` if URL is not a PDF,
    R2 is unconfigured, the PDF exceeds 15 MB, or download/upload fails.
    """
    if not is_pdf_url(pdf_url):
        return None

    if not is_r2_configured():
        logger.debug("R2 not configured; skipping PDF mirroring.")
        return None

    assert pdf_url is not None
    object_key = f"job-pdfs/{job_hash}.pdf"
    public_url = get_r2_public_url()

    try:
        with httpx.Client(
            timeout=15.0,
            follow_redirects=True,
            headers={"User-Agent": _USER_AGENT},
        ) as client:
            with client.stream("GET", pdf_url) as resp:
                resp.raise_for_status()
                chunks: list[bytes] = []
                total = 0
                for chunk in resp.iter_bytes():
                    total += len(chunk)
                    if total > _MAX_PDF_BYTES:
                        logger.warning(
                            "Skipping PDF mirror for %s: exceeds 15 MB limit.",
                            pdf_url,
                        )
                        return None
                    chunks.append(chunk)
                pdf_bytes = b"".join(chunks)

        if not pdf_bytes.startswith(b"%PDF"):
            logger.warning("Skipping PDF mirror for %s: invalid PDF header.", pdf_url)
            return None

        s3 = _create_r2_client()
        s3.put_object(
            Bucket=get_r2_bucket_name(),
            Key=object_key,
            Body=pdf_bytes,
            ContentType="application/pdf",
            CacheControl="public, max-age=604800",
        )
        mirrored_url = f"{public_url}/{object_key}"
        logger.info("Mirrored job PDF to R2: %s (%d bytes)", object_key, len(pdf_bytes))
        return mirrored_url
    except (httpx.HTTPError, BotoCoreError, ClientError, OSError) as exc:
        logger.warning("R2 PDF mirror failed for %s: %s", pdf_url, exc)
        return None
