# ShikharSetu (शिखरसेतु)

**ShikharSetu (शिखरसेतु)** is a fast, bilingual (English & Hindi), installable regional news portal and government job tracker covering all **13 districts of Uttarakhand** — with special focus on **Haldwani, Nainital, and nearby areas**.

- **Live Web App:** [https://uttarakhand-daily.vercel.app](https://uttarakhand-daily.vercel.app)
- **Telegram Alerts Bot:** `@uttarakhand_daily_alerts_bot`
- **Source Code:** [https://github.com/rohit5506/uttarakhand-daily](https://github.com/rohit5506/uttarakhand-daily)

---

## Documentation

| Guide | Who It's For | What's Inside |
| --- | --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Developers & Learning | Full Mermaid diagrams (System, Ingestion & Failover Sequence, Admin & Auth Flow, ER Schema), plain-English glossary, security model, and observability stack |
| [docs/USER_GUIDE.md](docs/USER_GUIDE.md) | Readers & End Users | Step-by-step manual covering Breaking Banner, Weather, 60-Second Brief, EN/हिंदी toggle, 13-District Map, Instant Search (`Ctrl+K`), Govt Jobs, Email Digest signup, PWA install, and Telegram alerts |
| [docs/BACKUP_RESTORE.md](docs/BACKUP_RESTORE.md) | Maintainers & Ops | How to download, GPG-decrypt, inspect, and restore weekly encrypted PostgreSQL backups |

---

## High-Level Architecture

```mermaid
flowchart LR
    RSS["Google News RSS & UKSSSC Portal"] --> Worker["Python Worker (GitHub Actions)"]
    Worker --> LLM["3-Provider LLM Failover (Gemini -> NVIDIA NIM -> Groq)"]
    LLM --> R2["Cloudflare R2 (WebP & PDFs)"]
    R2 --> DB[("Supabase PostgreSQL + RLS")]
    DB --> Algolia["Algolia Instant Search"]
    Worker -->|"Invalidate Keys"| Redis[("Upstash Redis Cache")]
    Worker --> TG["Telegram Bot (Digest & Failure Alerts)"]
    Worker --> Email["Email Digest (Resend / Gmail SMTP)"]
    Worker --> Sentry["Sentry (Errors & Cron Monitor)"]

    Reader["Reader (Web / PWA)"] --> Web["Next.js 15 App (Vercel)"]
    Admin["Owner (/admin)"] --> Web
    Web <-->|"Cache-Aside & Rate Limit"| Redis
    Web --> DB
    Web --> Algolia
    Web --> Turnstile["Cloudflare Turnstile"]
    Web --> PostHog["PostHog EU Analytics"]
    Web --> Weather["Open-Meteo Weather API"]
```

---

## Key Features

- **Curated Bilingual News (`/`)** — English & Hindi Google News RSS feeds covering Uttarakhand plus dedicated Haldwani/Nainital feeds, summarized into 2 neutral sentences with `headline_hi` and `summary_hi`.
- **3-Provider Free LLM Failover Chain** — `Google Gemini` (`gemini-3.5-flash-lite` → `gemini-3.8-flash`) → `NVIDIA NIM` (`nemotron-3-ultra-550b` / `nemotron-3.5-lightning-30b`) → `Groq` (`gpt-oss-120b` / `gpt-oss-20b`) → deterministic keyword fallback, all validated with Pydantic schemas and checked twice a week via [model-health-check.yml](.github/workflows/model-health-check.yml).
- **Smart Editorial Tiers & Auto-Expiry** — Classifies stories as **`developing`** (auto-updated & extended 7 days), **`major`** (7 days), or **`routine`** (48 hours) and hides expired stories automatically.
- **Today in 60 Seconds & Live Weather** — Collapsible bilingual 4–5 bullet morning brief plus Open-Meteo temperatures for **Haldwani**, **Nainital**, and **Dehradun** (cached 30 mins in Redis).
- **Interactive 13-District SVG Map** — Collapsible middle bar showing all 13 districts across Garhwal & Kumaon with live heat-map story counts (identical on desktop and mobile).
- **Uttarakhand Govt Jobs & Exams (`/jobs`)** — Tracks UKPSC, UKSSSC, Uttarakhand Police, High Court Nainital, and state updates with **`Closes in X days`** countdown badges, Qualification & Organization filters, `localStorage` **Bookmarks**, **Cards ↔ Calendar View**, Verified Official Portals bar, and R2 **`Mirror PDF (Fast)`** links.
- **Instant Global Search (`Ctrl+K` / `⌘K`)** — Typo-tolerant **Algolia** search across News and Govt Jobs with graceful Supabase fallback.
- **Bot-Protected Email Digest & Job Alerts** — Cloudflare Turnstile-protected signup card on `/` and `/jobs`, stored in RLS-locked `subscribers`, delivered via **Resend** (`Batch.send`) or **Gmail SMTP** with 1-click `/api/unsubscribe`.
- **Password-Protected `/admin` Portal** — `scrypt` password hashing + `jose` HS256 `httpOnly` cookie (`ukd_admin_session`) + `middleware.ts`, featuring:
  - **Overview (`/admin`)**: System state, active counts (articles, jobs, subscribers), and **Run Sync Now** (`POST /api/admin/sync` dispatching GitHub Actions with 120s cooldown).
  - **Pipeline Status (`/admin/status`)**: 14-day `pipeline_runs` history, service tiles, and AI provider usage bars.
  - **Pinned Breaking Banner (`/admin/banner`)**: Bilingual sitewide banner below the navbar with severity (`info` / `warning` / `urgent`), auto-expiry, and instant cache revalidation.
  - **Content Moderation (`/admin/content`)**: Hide/Unhide, Feature/Pin, and Quick Edit articles & govt jobs with immediate Supabase + Redis + Algolia sync.
- **Installable PWA & Dark Mode** — Custom **ShikharSetu** circular charcoal/saffron/white SVG mark, maskable & Apple icons, `manifest.webmanifest`, dismissible install banner, and Light/Dark themes (`next-themes` `class` strategy).
- **Observability & Encrypted Backups** — Sentry error/cron/uptime monitoring (`before_send` noise filter), PostHog EU product analytics (excluded on `/admin/*`), Telegram failure alerts, and weekly GPG AES-256 database backups via [weekly-backup.yml](.github/workflows/weekly-backup.yml).

---

## Tech Stack

| Layer | Technology | Role |
| --- | --- | --- |
| Frontend & API | **Next.js 15 (App Router, TS, Tailwind CSS)** | Hosts public pages (`/`, `/jobs`), `/admin/*` portal, and serverless API routes. |
| Database | **Supabase (PostgreSQL + RLS)** | Stores `articles`, `govt_jobs`, `daily_briefs`, `site_settings`, `subscribers`, and `pipeline_runs`. |
| Cache & Rate Limit | **Upstash Redis (REST)** | Caches feeds/briefs/weather and enforces sliding-window rate limits (`rl:api`, `rl:admin-login`, `rl:admin-sync`, `rl:subscribe`). |
| Ingestion & Ops | **Python 3.11 + GitHub Actions** | Daily ingestion ([daily-ingest.yml](.github/workflows/daily-ingest.yml)), twice-weekly model check ([model-health-check.yml](.github/workflows/model-health-check.yml)), weekly encrypted backup ([weekly-backup.yml](.github/workflows/weekly-backup.yml)). |
| AI Processing | **Gemini + NVIDIA NIM + Groq** | 6-model failover chain with Pydantic JSON validation and keyword fallback. |
| Media & PDF Storage | **Cloudflare R2 (`boto3` + `Pillow`)** | Compresses thumbnails to WebP (max 800px) and mirrors `.pdf` job notices (max 15 MB). |
| Instant Search | **Algolia (`v4` + `react-instantsearch`)** | Indexes non-hidden News and Govt Jobs into `uttarakhand_daily`. |
| Bot & Auth Security | **Cloudflare Turnstile + `jose` + `scrypt`** | Bot protection on `/api/subscribe` and timing-safe admin session auth. |
| Monitoring & Analytics | **Sentry + PostHog EU + Telegram** | Error/cron/uptime alerts, privacy-safe product analytics, and `$0` Telegram digests & failure pings. |

---

## Quick Start (Local Development)

### 1. Database Setup
Run [supabase/schema.sql](supabase/schema.sql) in the **Supabase SQL Editor** to initialize all tables (`articles`, `govt_jobs`, `daily_briefs`, `pipeline_runs`, `subscribers`, `site_settings`), indexes, and RLS policies.

### 2. Environment Variables
Copy [.env.example](.env.example) to:
- `.env` (repo root — used by Python backend)
- `web/.env.local` (used by Next.js)

Generate admin credentials locally with:
```powershell
node web/scripts/generate-admin-secrets.mjs
```

> **Never** commit `.env` or `.env.local`, and **never** prefix server secrets (`SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_*`, `TURNSTILE_SECRET_KEY`, `GITHUB_PAT_ACTIONS`, `GEMINI_API_KEY`, etc.) with `NEXT_PUBLIC_`.

### 3. Run the Python Ingestion Worker
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt

# Safe preview without writing to Supabase, Redis, R2, Algolia, Telegram, or Email
python -m backend.main --dry-run

# Test NVIDIA/Groq failover locally
python -m backend.main --only jobs --dry-run --simulate-gemini-fail

# Check all 6 LLM models
python -m backend.check_models --dry-run

# Full live run
python -m backend.main
```

### 4. Run the Next.js Web App
```powershell
cd web
npm install
npm run dev      # http://localhost:3000
npm run build    # production build check
```

---

## Repository Rules
See [AGENTS.md](AGENTS.md) for permanent workspace rules (monorepo layout, Light/Dark mode requirement, secret handling, and modular `backend/sources/` fetchers).
