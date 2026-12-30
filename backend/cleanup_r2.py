"""Safe Cloudflare R2 usage reporter and stale-object cleanup helper.

Usage:
    python -m backend.cleanup_r2 --dry-run
    python -m backend.cleanup_r2 --confirm-delete
"""

from __future__ import annotations

import argparse
import logging
import sys
from datetime import datetime, timedelta, timezone

from backend.config import get_r2_bucket_name
from backend.storage import _create_r2_client, is_r2_configured

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)

_FREE_TIER_MB = 10 * 1024  # 10 GB-month
_THUMBNAIL_MAX_AGE_DAYS = 30
_PDF_MAX_AGE_DAYS = 90


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Inspect and optionally prune stale objects in Cloudflare R2."
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        default=True,
        help="Report usage and stale objects without deleting (default).",
    )
    parser.add_argument(
        "--confirm-delete",
        action="store_true",
        help="Explicitly delete flagged stale objects (older than 30d thumbnails / 90d PDFs).",
    )
    args = parser.parse_args(argv)

    if not is_r2_configured():
        logger.info("Cloudflare R2 env vars not configured; nothing to inspect.")
        return 0

    bucket = get_r2_bucket_name()
    s3 = _create_r2_client()
    now = datetime.now(timezone.utc)
    thumb_cutoff = now - timedelta(days=_THUMBNAIL_MAX_AGE_DAYS)
    pdf_cutoff = now - timedelta(days=_PDF_MAX_AGE_DAYS)

    total_objects = 0
    total_bytes = 0
    stale_keys: list[tuple[str, int, str]] = []

    paginator = s3.get_paginator("list_objects_v2")
    for page in paginator.paginate(Bucket=bucket):
        for obj in page.get("Contents", []):
            key = str(obj["Key"])
            size = int(obj.get("Size", 0))
            last_modified = obj["LastModified"]
            if last_modified.tzinfo is None:
                last_modified = last_modified.replace(tzinfo=timezone.utc)

            total_objects += 1
            total_bytes += size

            if key.startswith("thumbnails/") and last_modified < thumb_cutoff:
                stale_keys.append((key, size, f">{_THUMBNAIL_MAX_AGE_DAYS}d"))
            elif key.startswith("job-pdfs/") and last_modified < pdf_cutoff:
                stale_keys.append((key, size, f">{_PDF_MAX_AGE_DAYS}d"))

    total_mb = total_bytes / (1024 * 1024)
    pct_free_tier = (total_mb / _FREE_TIER_MB) * 100.0
    stale_mb = sum(size for _, size, _ in stale_keys) / (1024 * 1024)

    print("=== CLOUDFLARE R2 USAGE REPORT ===")
    print(f"Bucket:          {bucket}")
    print(f"Total objects:   {total_objects}")
    print(f"Total size:      {total_mb:.2f} MB / {_FREE_TIER_MB} MB free tier ({pct_free_tier:.2f}%)")
    print(f"Stale objects:   {len(stale_keys)} ({stale_mb:.2f} MB)")

    if stale_keys:
        print("\nFlagged stale objects:")
        for key, size, reason in stale_keys[:25]:
            print(f"  - {key} ({size / 1024:.1f} KB, {reason})")
        if len(stale_keys) > 25:
            print(f"  ... and {len(stale_keys) - 25} more")

    if not args.confirm_delete:
        print("\nMode: DRY-RUN (no objects were deleted). Pass --confirm-delete to prune stale objects.")
        return 0

    if not stale_keys:
        print("\nNo stale objects to delete.")
        return 0

    deleted = 0
    for i in range(0, len(stale_keys), 1000):
        batch = [{"Key": key} for key, _, _ in stale_keys[i : i + 1000]]
        resp = s3.delete_objects(Bucket=bucket, Delete={"Objects": batch})
        deleted += len(resp.get("Deleted", []))

    print(f"\nDeleted {deleted} stale objects from bucket '{bucket}'.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
