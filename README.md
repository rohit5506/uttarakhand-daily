# Uttarakhand Daily

**Uttarakhand Daily** is a fast, bilingual (English & Hindi), installable regional news portal and government job tracker covering all **13 districts of Uttarakhand** — with special focus on **Haldwani, Nainital, and nearby areas**.

- **Live Web App:** [https://uttarakhand-daily.vercel.app](https://uttarakhand-daily.vercel.app)
- **Telegram Alerts Bot:** `@uttarakhand_daily_alerts_bot`
- **Source Code:** [https://github.com/rohit5506/uttarakhand-daily](https://github.com/rohit5506/uttarakhand-daily)

---

## Documentation

| Guide | Who It's For | What's Inside |
| --- | --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Developers & Learning | Full Mermaid diagrams (System, Sequence, Cache Flow, ER), plain-English glossary with examples, folder map, security model, and `NEXT_PUBLIC_` explained |
| [docs/USER_GUIDE.md](docs/USER_GUIDE.md) | Readers & End Users | Step-by-step manual covering Weather, 60-Second Brief, EN/हिंदी toggle, 13-District Map, Instant Search (`Ctrl+K`), Govt Jobs, Bookmarks, Calendar View, PWA install, and Telegram alerts |

---

## High-Level Architecture

```mermaid
flowchart LR
    RSS["Google News RSS & UKSSSC Portal"] --> Worker["Python Worker (GitHub Actions)"]
    Worker --> Gemini["Gemini 3.5 Flash Lite"]
    Gemini --> R2["Cloudflare R2 (WebP & PDFs)"]
    R2 --> DB[("Supabase PostgreSQL")]
    DB --> Algolia["Algolia Instant Search"]
    Worker -->|"Invalidate Keys"| Redis[("Upstash Redis Cache")]
    Worker --> TG["Telegram Alert Bot"]
    Reader["Reader (Web / PWA)"] --> Web["Next.js App (Vercel)"]
    Web <-->|"Cache-Aside & Rate Limit"| Redis
    Web --> DB
    Web --> Algolia
    Web --> Weather["Open-Meteo Weather API"]
```

---

## Key Features

- **Curated Bilingual News (`/`)** — English & Hindi Google News RSS feeds covering Uttarakhand plus dedicated Haldwani/Nainital feeds, summarized into 2 neutral sentences with `headline_hi` and `summary_hi`.
- **Smart Editorial Tiers & Auto-Expiry** — Classifies stories as **`developing`** (auto-updated & extended 7 days), **`major`** (7 days), or **`routine`** (48 hours) and hides expired stories automatically.
- **Today in 60 Seconds** — Collapsible daily 4–5 bullet morning brief generated in both English and Hindi.
- **Live Weather Strip** — Real-time temperatures for **Haldwani**, **Nainital**, and **Dehradun** via Open-Meteo (cached 30 mins in Redis).
- **Interactive 13-District SVG Map** — Collapsible middle bar showing all 13 districts across Garhwal & Kumaon with live heat-map story counts (identical on desktop and mobile).
- **Uttarakhand Govt Jobs & Exams (`/jobs`)** — Tracks UKPSC, UKSSSC, Uttarakhand Police, High Court Nainital, and other state updates with **`Closes in X days`** countdown badges, Qualification & Organization filters, `localStorage` **Bookmarks**, **Cards ↔ Calendar View**, Verified Official Portals bar, and R2 **`Mirror PDF (Fast)`** links.
- **Instant Global Search (`Ctrl+K` / `⌘K`)** — Typo-tolerant **Algolia** search across both News and Govt Jobs with graceful Supabase fallback.
- **Installable PWA & Dark Mode** — `manifest.webmanifest`, 192px/512px PNG icons, dismissible install banner, and Light/Dark themes (`next-themes` `class` strategy).
- **Automated Daily Telegram Digest** — Sends the morning brief, top Haldwani headlines, new govt jobs, and site link every day at **7:00 AM IST**.
- **Security Hardening** — Upstash sliding-window rate limiting (`30 req/min/IP`), HTTP security headers + CSP, SSRF checks & byte caps on R2 downloads, `safeExternalUrl` link validation, and least-privilege GitHub Actions workflow.

---

## Tech Stack

| Layer | Technology | Role (with Example) |
| --- | --- | --- |
| Frontend & API | **Next.js 15 (App Router, TS, Tailwind CSS)** | Hosts UI pages (`/`, `/jobs`) and serverless API routes (`/api/articles`, `/api/jobs`, `/api/brief`, `/api/districts`, `/api/weather`). |
| Database | **Supabase (PostgreSQL)** | Stores `articles`, `govt_jobs`, and `daily_briefs` with Row Level Security (public read-only). |
| Cache & Rate Limit | **Upstash Redis (REST)** | Caches feeds (`feed:latest:*`, `jobs:latest:*`, `districts:counts`, `brief:latest`, `weather:current`) and rate-limits APIs (`30/min/IP`). |
| Ingestion Worker | **Python 3.11 + GitHub Actions** | Runs daily at `01:30 UTC` (`7:00 AM IST`) via [daily-ingest.yml](.github/workflows/daily-ingest.yml). |
| AI Processing | **Google Gemini (`gemini-3.5-flash-lite`)** | Deduplicates, translates EN/HI, summarizes, normalizes districts, extracts job deadlines, and writes daily briefs. |
| Media & PDF Storage | **Cloudflare R2 (`boto3` + `Pillow`)** | Compresses thumbnails to WebP (max 800px) and mirrors `.pdf` job notices (max 15 MB) with immutable 30-day caching. |
| Instant Search | **Algolia (`v4` + `react-instantsearch`)** | Indexes News and Govt Jobs into one typo-tolerant index (`uttarakhand_daily`). |
| Weather | **Open-Meteo API** | Free current weather for Haldwani, Nainital, and Dehradun (no API key needed). |
| Notifications | **Telegram Bot API** | Sends HTML-formatted daily digests with `disable_web_page_preview=true`. |

---

## Quick Start (Local Development)

### 1. Database Setup
Run [supabase/schema.sql](supabase/schema.sql) in the **Supabase SQL Editor** to create `articles`, `govt_jobs`, and `daily_briefs` with indexes and RLS policies.

### 2. Environment Variables
Copy [.env.example](.env.example) to:
- `.env` (repo root — used by Python backend)
- `web/.env.local` (frontend-safe keys only: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, and optional `NEXT_PUBLIC_ALGOLIA_*`)

> **Never** commit `.env` or `.env.local`, and **never** prefix admin/secret keys with `NEXT_PUBLIC_`.

### 3. Run the Python Ingestion Worker
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt

# Safe preview without writing to Supabase, Redis, R2, Algolia, or Telegram
python -m backend.main --dry-run

# Run only one pipeline
python -m backend.main --only news --dry-run
python -m backend.main --only jobs --dry-run

# Skip thumbnail downloads for a fast dry run
python -m backend.main --skip-images --dry-run

# Full live run
python -m backend.main

# Inspect Cloudflare R2 storage usage (dry-run by default)
python -m backend.cleanup_r2 --dry-run
```

### 4. Run the Next.js Web App
```powershell
cd web
npm install
npm run dev      # http://localhost:3000
npm run build    # production build check
```
*(If Supabase keys aren't set in `web/.env.local`, `/api/articles` and `/api/jobs` automatically serve realistic mock data so you can preview the UI right away.)*

---

## Repository Rules
See [AGENTS.md](AGENTS.md) for permanent workspace rules (monorepo layout, Light/Dark mode requirement, secret handling, and modular `backend/sources/` fetchers).
