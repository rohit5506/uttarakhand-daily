"""Configuration and constants for the Uttarakhand Daily ingestion worker."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Literal

from dotenv import load_dotenv

# Load .env from workspace root (never hardcode secrets)
ROOT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(ROOT_DIR / ".env")
load_dotenv(ROOT_DIR / ".env.local")

Category = Literal["Government", "Good News", "Alerts", "Development", "Local"]

CATEGORIES: tuple[str, ...] = (
    "Government",
    "Good News",
    "Alerts",
    "Development",
    "Local",
)


def category_to_slug(category: str) -> str:
    """Convert a display category/type name to its Redis cache key slug."""
    cleaned = category.strip().lower().replace("/", " ")
    return "-".join(part for part in cleaned.split() if part)


CACHE_KEY_PREFIX = "feed:latest"
CACHE_KEYS: tuple[str, ...] = (
    f"{CACHE_KEY_PREFIX}:all",
    f"{CACHE_KEY_PREFIX}:haldwani-local",
    *(f"{CACHE_KEY_PREFIX}:{category_to_slug(cat)}" for cat in CATEGORIES),
)

JOB_UPDATE_TYPES: tuple[str, ...] = (
    "Vacancy",
    "Admit Card",
    "Result",
    "Answer Key",
    "Syllabus / Notice",
)

JOB_ORGANIZATIONS: tuple[str, ...] = (
    "UKSSSC",
    "UKPSC",
    "Uttarakhand Police",
    "High Court Nainital",
    "Other",
)

JOBS_CACHE_KEY_PREFIX = "jobs:latest"
JOBS_CACHE_KEYS: tuple[str, ...] = (
    f"{JOBS_CACHE_KEY_PREFIX}:all",
    *(f"{JOBS_CACHE_KEY_PREFIX}:{category_to_slug(jtype)}" for jtype in JOB_UPDATE_TYPES),
)

JOB_RSS_FEEDS: tuple[dict[str, str], ...] = (
    {
        "name": "Google News Jobs RSS (UKPSC/UKSSSC)",
        "language": "en",
        "url": "https://news.google.com/rss/search?q=(UKPSC+OR+UKSSSC+OR+%22Uttarakhand+govt+jobs%22)+when:7d&hl=en-IN&gl=IN&ceid=IN:en",
    },
    {
        "name": "Google News Jobs RSS (Admit Card/Result)",
        "language": "en",
        "url": "https://news.google.com/rss/search?q=Uttarakhand+(recruitment+OR+%22admit+card%22+OR+result+OR+%22answer+key%22)+when:7d&hl=en-IN&gl=IN&ceid=IN:en",
    },
)

UKSSSC_NOTIFICATIONS_URL = "https://sssc.uk.gov.in/recruitment-notification/"
MAX_JOB_ITEMS_PER_FEED = 15

UTTARAKHAND_DISTRICTS: tuple[str, ...] = (
    "Almora",
    "Bageshwar",
    "Chamoli",
    "Champawat",
    "Dehradun",
    "Haridwar",
    "Nainital",
    "Pauri Garhwal",
    "Pithoragarh",
    "Rudraprayag",
    "Tehri Garhwal",
    "Udham Singh Nagar",
    "Uttarkashi",
    "Statewide",
)

DISTRICT_ALIASES: dict[str, str] = {
    "haldwani": "Nainital",
    "kathgodam": "Nainital",
    "bhimtal": "Nainital",
    "ramnagar": "Nainital",
    "kaladhungi": "Nainital",
    "lalkuan": "Nainital",
    "bhowali": "Nainital",
    "mukteshwar": "Nainital",
    "rudrapur": "Udham Singh Nagar",
    "kashipur": "Udham Singh Nagar",
    "khatima": "Udham Singh Nagar",
    "sitarganj": "Udham Singh Nagar",
    "jaspur": "Udham Singh Nagar",
    "bazpur": "Udham Singh Nagar",
    "gadarpur": "Udham Singh Nagar",
    "rishikesh": "Dehradun",
    "mussoorie": "Dehradun",
    "vikasnagar": "Dehradun",
    "doiwala": "Dehradun",
    "roorkee": "Haridwar",
    "laksar": "Haridwar",
    "pauri": "Pauri Garhwal",
    "kotdwar": "Pauri Garhwal",
    "srinagar": "Pauri Garhwal",
    "tehri": "Tehri Garhwal",
    "new tehri": "Tehri Garhwal",
    "devprayag": "Tehri Garhwal",
    "joshimath": "Chamoli",
    "gopeshwar": "Chamoli",
    "karnaprayag": "Chamoli",
    "badrinath": "Chamoli",
    "kedarnath": "Rudraprayag",
    "ranikhet": "Almora",
    "dharchula": "Pithoragarh",
    "munsiyari": "Pithoragarh",
    "gangotri": "Uttarkashi",
    "yamunotri": "Uttarkashi",
    "tanakpur": "Champawat",
    "lohaghat": "Champawat",
}

BRIEF_CACHE_KEY = "brief:latest"

RSS_FEEDS: tuple[dict[str, str], ...] = (
    {
        "name": "Google News RSS (Uttarakhand EN)",
        "language": "en",
        "url": "https://news.google.com/rss/search?q=Uttarakhand+when:1d&hl=en-IN&gl=IN&ceid=IN:en",
    },
    {
        "name": "Google News RSS (Uttarakhand HI)",
        "language": "hi",
        "url": "https://news.google.com/rss/search?q=%E0%A4%89%E0%A4%A4%E0%A5%8D%E0%A4%A4%E0%A4%B0%E0%A4%BE%E0%A4%96%E0%A4%82%E0%A4%A1+when:1d&hl=hi&gl=IN&ceid=IN:hi",
    },
    {
        "name": "Google News RSS (Haldwani & Nearby EN)",
        "language": "en",
        "url": "https://news.google.com/rss/search?q=Haldwani+OR+Kathgodam+OR+Nainital+OR+Kaladhungi+OR+Bhimtal+OR+Rudrapur+when:2d&hl=en-IN&gl=IN&ceid=IN:en",
    },
    {
        "name": "Google News RSS (Haldwani & Nainital HI)",
        "language": "hi",
        "url": "https://news.google.com/rss/search?q=%E0%A4%B9%E0%A4%B2%E0%A5%8D%E0%A4%A6%E0%A5%8D%E0%A4%B5%E0%A4%BE%E0%A4%A8%E0%A5%80+OR+%E0%A4%A8%E0%A5%88%E0%A4%A8%E0%A5%80%E0%A4%A4%E0%A4%BE%E0%A4%B2+%E0%A4%B8%E0%A4%AE%E0%A4%BE%E0%A4%9A%E0%A4%BE%E0%A4%B0+when:2d&hl=hi&gl=IN&ceid=IN:hi",
    },
)

IMPORTANCE_TIERS: tuple[str, ...] = ("developing", "major", "routine")

HALDWANI_LOCAL_AREAS: tuple[str, ...] = (
    "Haldwani",
    "Nainital",
    "Kathgodam",
    "Kaladhungi",
    "Bhimtal",
    "Ramnagar",
    "Rudrapur",
)

GEMINI_MODEL = "gemini-3.5-flash-lite"
GEMINI_BATCH_SIZE = 7
LLM_BATCH_PAUSE_SECONDS = 4.5
MAX_GEMINI_CALLS_PER_RUN = 6
MAX_ARTICLES_PER_RUN = 40
MAX_JOBS_PER_RUN = 25
MAX_R2_IMAGE_UPLOADS_PER_RUN = 60
MAX_R2_PDF_MIRRORS_PER_RUN = 15
HTTP_TIMEOUT_SECONDS = 8.0
MAX_ITEMS_PER_FEED = 20
IMAGE_FETCH_WORKERS = 3


def get_supabase_url() -> str:
    return os.getenv("SUPABASE_URL") or os.getenv("NEXT_PUBLIC_SUPABASE_URL") or ""


def get_supabase_service_key() -> str:
    return os.getenv("SUPABASE_SERVICE_ROLE_KEY") or ""


def get_upstash_redis_url() -> str:
    return (os.getenv("UPSTASH_REDIS_REST_URL") or "").rstrip("/")


def get_upstash_redis_token() -> str:
    return os.getenv("UPSTASH_REDIS_REST_TOKEN") or ""


def get_gemini_api_key() -> str:
    return os.getenv("GEMINI_API_KEY") or ""


def get_telegram_bot_token() -> str:
    return (os.getenv("TELEGRAM_BOT_TOKEN") or "").strip()


def get_telegram_chat_id() -> str:
    return (os.getenv("TELEGRAM_CHAT_ID") or "").strip()


def get_site_url() -> str:
    return (os.getenv("SITE_URL") or "").strip().rstrip("/")


def get_r2_endpoint_url() -> str:
    return (os.getenv("R2_ENDPOINT_URL") or "").strip().rstrip("/")


def get_r2_access_key_id() -> str:
    return (os.getenv("R2_ACCESS_KEY_ID") or "").strip()


def get_r2_secret_access_key() -> str:
    return (os.getenv("R2_SECRET_ACCESS_KEY") or "").strip()


def get_r2_bucket_name() -> str:
    return (os.getenv("R2_BUCKET_NAME") or "").strip()


def get_r2_public_url() -> str:
    return (os.getenv("R2_PUBLIC_URL") or "").strip().rstrip("/")


def get_algolia_app_id() -> str:
    return (os.getenv("ALGOLIA_APP_ID") or "").strip()


def get_algolia_admin_key() -> str:
    return (os.getenv("ALGOLIA_ADMIN_KEY") or "").strip()


def get_algolia_index_name() -> str:
    return (os.getenv("ALGOLIA_INDEX_NAME") or "uttarakhand_daily").strip()


def get_sentry_dsn() -> str:
    return (os.getenv("SENTRY_DSN") or "").strip()


def get_gemini_primary_model() -> str:
    return (os.getenv("GEMINI_PRIMARY_MODEL") or "gemini-3.5-flash-lite").strip()


def get_gemini_backup_model() -> str:
    return (os.getenv("GEMINI_BACKUP_MODEL") or "gemini-3.8-flash").strip()


def get_nvidia_api_key() -> str:
    return (os.getenv("NVIDIA_API_KEY") or "").strip()


def get_nvidia_primary_model() -> str:
    return (
        os.getenv("NVIDIA_PRIMARY_MODEL") or "nvidia/nemotron-3-ultra-550b-a55b"
    ).strip()


def get_nvidia_backup_model() -> str:
    return (
        os.getenv("NVIDIA_BACKUP_MODEL") or "nvidia/nemotron-3.5-lightning-30b-a3b"
    ).strip()


def get_groq_api_key() -> str:
    return (os.getenv("GROQ_API_KEY") or "").strip()


def get_groq_primary_model() -> str:
    return (os.getenv("GROQ_PRIMARY_MODEL") or "openai/gpt-oss-120b").strip()


def get_groq_backup_model() -> str:
    return (os.getenv("GROQ_BACKUP_MODEL") or "openai/gpt-oss-20b").strip()


def get_email_provider() -> str:
    return (os.getenv("EMAIL_PROVIDER") or "").strip().lower()


def get_resend_api_key() -> str:
    return (os.getenv("RESEND_API_KEY") or "").strip()


def get_resend_from_email() -> str:
    return (os.getenv("RESEND_FROM_EMAIL") or "ShikharSetu <onboarding@resend.dev>").strip()


def get_smtp_host() -> str:
    return (os.getenv("SMTP_HOST") or "smtp.gmail.com").strip()


def get_smtp_port() -> int:
    raw = (os.getenv("SMTP_PORT") or "587").strip()
    try:
        return int(raw)
    except ValueError:
        return 587


def get_smtp_user() -> str:
    return (os.getenv("SMTP_USER") or "").strip()


def get_smtp_password() -> str:
    # Strip spaces from 16-char Gmail App Passwords
    return (os.getenv("SMTP_PASSWORD") or "").replace(" ", "").strip()


def get_smtp_from_name() -> str:
    return (os.getenv("SMTP_FROM_NAME") or "ShikharSetu").strip()
