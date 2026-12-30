# Uttarakhand Daily — Architecture & Learning Guide

This guide explains **every component, data flow, database table, and security decision** in **Uttarakhand Daily** in plain English with Mermaid diagrams and real examples from this codebase.

---

## 1. Full System Architecture

```mermaid
flowchart TD
    subgraph Sources["External Data Sources"]
        EN["Google News RSS (Uttarakhand EN)"]
        HI["Google News RSS (Uttarakhand HI)"]
        HAL["Google News RSS (Haldwani/Nainital EN & HI)"]
        JOBS_RSS["Google News RSS (UKPSC / UKSSSC / Jobs)"]
        UKSSSC["sssc.uk.gov.in Recruitment Portal"]
        METEO["Open-Meteo Weather API"]
    end

    subgraph Backend["Python Ingestion Worker (GitHub Actions - 7:00 AM IST)"]
        RSS["sources/rss_fetcher.py"]
        JF["sources/jobs_fetcher.py"]
        PROC["processor.py (Gemini 3.5 Flash Lite)"]
        STORE["storage.py (Pillow WebP + SSRF Guards)"]
        MAIN["main.py (Orchestrator & Caps)"]
        SEARCH["search_sync.py (Algolia Sync)"]
        NOTIFY["notifier.py (Telegram Digest)"]
    end

    subgraph Cloud["Data, Media & Search Services"]
        R2[("Cloudflare R2 Bucket")]
        SB[("Supabase PostgreSQL + RLS")]
        REDIS[("Upstash Redis REST")]
        ALG[("Algolia Index: uttarakhand_daily")]
        TG["Telegram Bot API"]
    end

    subgraph Frontend["Next.js 15 App (Vercel)"]
        UI["Pages: / and /jobs (PWA + Dark Mode)"]
        API["API Routes: /api/articles, /jobs, /brief, /districts, /weather"]
        RL["lib/ratelimit.ts (30 req/min/IP)"]
    end

    EN & HI & HAL --> RSS
    JOBS_RSS & UKSSSC --> JF
    RSS & JF --> MAIN
    MAIN --> PROC
    PROC --> STORE
    STORE -->|"thumbnails/*.webp & job-pdfs/*.pdf"| R2
    STORE -->|"Upsert"| SB
    MAIN -->|"SCAN & DEL feed:*, districts:*, brief:latest, jobs:latest:*"| REDIS
    MAIN --> SEARCH --> ALG
    MAIN --> NOTIFY --> TG

    UI -->|"Ctrl+K Instant Search"| ALG
    UI --> API
    API --> RL <--> REDIS
    API <-->|"Cache-Aside (30m-1h TTL)"| REDIS
    API -->|"SELECT only (anon key)"| SB
    API --> METEO
```

---

## 2. Daily Ingestion Pipeline (Sequence Diagram)

Every morning at **01:30 UTC (7:00 AM IST)** — or whenever triggered manually via **Actions → Run workflow** — GitHub Actions executes `python backend/main.py`:

```mermaid
sequenceDiagram
    autonumber
    participant GHA as GitHub Actions
    participant Fetch as Fetchers (RSS + UKSSSC)
    participant DB as Supabase PostgreSQL
    participant AI as Gemini 3.5 Flash Lite
    participant R2 as Cloudflare R2
    participant Redis as Upstash Redis
    participant Alg as Algolia
    participant TG as Telegram Bot

    GHA->>Fetch: Fetch EN/HI news (last 48h) & job notices (last 7d)
    Fetch-->>GHA: Raw candidates (Google News URLs decoded)
    GHA->>DB: Fetch recent URLs & active developing stories
    DB-->>GHA: Existing URLs + developing IDs
    GHA->>GHA: Skip duplicates & apply caps (40 news / 25 jobs)
    GHA->>AI: Deduplicate, translate EN/HI, normalize 13 districts, tag tiers
    AI-->>GHA: Structured JSON (articles + developing_updates + jobs)
    GHA->>AI: Generate "Today in 60 Seconds" (EN + HI bullets)
    AI-->>GHA: DailyBrief JSON
    GHA->>R2: head_object check -> compress WebP / mirror PDF
    R2-->>GHA: Immutable public R2 URLs
    GHA->>DB: Upsert articles, update developing, upsert jobs & daily_brief
    GHA->>Redis: SCAN & DEL feed:*, districts:*, brief:latest, jobs:latest:*
    GHA->>Alg: save_objects (compact <10KB news & job records)
    GHA->>TG: Send HTML digest (disable_web_page_preview=true)
```

---

## 3. Database Schema (ER Diagram)

All 3 tables live in `public` schema in **Supabase PostgreSQL** (`supabase/schema.sql`) with **Row Level Security (RLS)** enabled and **`SELECT`-only** policies for public readers.

```mermaid
erDiagram
    ARTICLES {
        uuid id PK
        text headline
        text summary
        text headline_hi "nullable Devanagari"
        text summary_hi "nullable Devanagari"
        text category "Government | Good News | Alerts | Development | Local"
        text district "Exact 13 UK districts or Statewide"
        text source_name
        text original_url UK "prevents duplicates"
        text image_url "R2 WebP or /fallbacks/*.svg"
        text original_language "en | hi"
        text importance_tier "developing | major | routine"
        boolean is_local_haldwani
        timestamptz expires_at "48h routine / 7d major & developing"
        timestamptz published_at
        timestamptz created_at
    }

    GOVT_JOBS {
        uuid id PK
        text title
        text organization "UKSSSC | UKPSC | Police | High Court | Other"
        text update_type "Vacancy | Admit Card | Result | Answer Key | Syllabus / Notice"
        text vacancies "nullable e.g. 1694 Posts"
        text qualification "nullable e.g. Graduate"
        date last_date "nullable YYYY-MM-DD"
        text summary
        text apply_url UK "prevents duplicates"
        text mirrored_pdf_url "nullable R2 PDF mirror"
        timestamptz published_at
        timestamptz created_at
    }

    DAILY_BRIEFS {
        uuid id PK
        date brief_date UK "IST YYYY-MM-DD"
        jsonb bullets_en "4-5 English highlights"
        jsonb bullets_hi "4-5 Hindi highlights"
        timestamptz created_at
    }
```

---

## 4. Frontend API Request Flow (Cache-Aside + Rate Limit)

```mermaid
flowchart LR
    Req["Incoming GET /api/*"] --> RSC{"Is RSC prefetch? (rsc: 1)"}
    RSC -->|"Yes"| Cache
    RSC -->|"No"| RL{"Upstash Rate Limit (30/min/IP)"}
    RL -->|"Exceeded"| R429["HTTP 429 + Retry-After"]
    RL -->|"Allowed or Redis Error (Fail Open)"| Search{"Has ?q= search?"}
    Search -->|"Yes"| DB["Query Supabase directly (X-Cache: BYPASS)"]
    Search -->|"No"| Cache{"Check Upstash Redis"}
    Cache -->|"HIT"| Return["Return JSON (X-Cache: HIT)"]
    Cache -->|"MISS"| DB2["Query Supabase -> SET Redis TTL (30m-1h)"]
    DB2 --> Return2["Return JSON (X-Cache: MISS)"]
```

---

## 5. Plain-English Component Glossary (with Examples)

### Next.js App Router (`web/`)
- **What it is:** The React framework hosting both the UI pages users see (`/` and `/jobs`) and serverless backend API endpoints (`/api/*`).
- **Example:** `web/src/app/page.tsx` renders the homepage; `web/src/app/api/articles/route.ts` handles `GET /api/articles?district=Nainital`.

### Supabase (PostgreSQL + RLS)
- **What it is:** Our permanent cloud SQL database with built-in Row Level Security (RLS) so strangers can read news but can never modify or delete it.
- **Example:** Readers use the read-only `NEXT_PUBLIC_SUPABASE_ANON_KEY`; only Python uses `SUPABASE_SERVICE_ROLE_KEY` to upsert rows.

### Upstash Redis (REST API)
- **What it is:** A super-fast, serverless memory cache + rate-limit store accessed over HTTPS (no persistent TCP connection needed).
- **Example:** When 100 people open `/api/brief` in one hour, only the **1st visitor** hits Supabase (`X-Cache: MISS`); the other **99** get the instant Redis copy (`X-Cache: HIT`).
- **Cache Keys:**
  - `feed:latest:all`, `feed:latest:haldwani-local`, `feed:latest:<category>`, `feed:district:<slug>` (1h TTL)
  - `jobs:latest:all`, `jobs:latest:<update-type>` (1h TTL)
  - `brief:latest` (1h TTL)
  - `districts:counts` (30m TTL)
  - `weather:current` (30m TTL)
  - `rl:api:<ip>` (sliding window: 30 requests / 1 minute)

### Google Gemini (`gemini-3.5-flash-lite`)
- **What it is:** Google's fast AI model configured with **Structured JSON Output** (Pydantic schemas) so its answers are always clean, predictable fields.
- **Example:** Raw Hindi headline *"रामनगर-हल्द्वानी मार्ग पर बाइक के करीब पहुंचा जंगली हाथी"* → Gemini outputs:
  - `headline`: *"Motorcyclist Close Call with Wild Elephant on Ramnagar-Haldwani Highway"*
  - `district`: `"Nainital"` (mapped automatically from Ramnagar/Haldwani!)
  - `is_local_haldwani`: `true`
  - `importance_tier`: `"routine"` → `expires_at` = `published_at + 48 hours`

### Cloudflare R2 (`backend/storage.py`)
- **What it is:** S3-compatible object storage with zero egress fees (10 GB free tier).
- **Example:** An external publisher's 1.2 MB JPEG thumbnail is resized to 800px wide, compressed to a ~45 KB `.webp`, checked via `head_object` to avoid duplicate uploads, and saved at `thumbnails/<hash>.webp` with `Cache-Control: public, max-age=2592000, immutable`.

### Algolia Instant Search (`backend/search_sync.py` + `GlobalSearchModal.tsx`)
- **What it is:** A dedicated search engine that gives typo-tolerant, millisecond results as you type.
- **Example:** Typing `"haldwani"` or even `"haldwani"` with a typo immediately highlights matches across both **News** (`objectID: article_<uuid>`) and **Govt Jobs** (`objectID: job_<uuid>`).

### The "Kitchen vs. Dining Table" Rule for `NEXT_PUBLIC_`
In Next.js, environment variables stay **hidden on the server ("Kitchen")** by default:
- **No `NEXT_PUBLIC_` prefix** → Server/backend only (`SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `ALGOLIA_ADMIN_KEY`, `R2_SECRET_ACCESS_KEY`, `TELEGRAM_BOT_TOKEN`, `UPSTASH_REDIS_REST_TOKEN`).
- **With `NEXT_PUBLIC_` prefix** → Intentionally sent to the **browser ("Dining Table")** so client components can use them (`NEXT_PUBLIC_ALGOLIA_APP_ID`, `NEXT_PUBLIC_ALGOLIA_SEARCH_KEY` which is read-only).

### Open-Meteo API
- **What it is:** A free, no-API-key weather service powering `/api/weather` for **Haldwani** (`29.2183, 79.5130`), **Nainital** (`29.3919, 79.4542`), and **Dehradun** (`30.3165, 78.0322`).

### Telegram Bot API (`backend/notifier.py`)
- **What it is:** Sends a compact HTML morning digest directly to `@uttarakhand_daily_alerts_bot` at the end of every live ingestion run (with `disable_web_page_preview=true`).

### Progressive Web App (PWA)
- **What it is:** Lets Android & iOS visitors install **UK Daily** to their home screen like a native app using `web/src/app/manifest.ts`, PNG icons (`192x192`, `512x512`), Apple meta tags, and `InstallAppBanner.tsx`.

---

## 6. Repository Folder Map

```text
news-portal/
├── .github/workflows/daily-ingest.yml   # Cron (01:30 UTC / 7 AM IST) with least-privilege hardening
├── .env.example                         # Template of all backend & frontend env vars
├── .gitignore                           # Excludes .env*, .venv, node_modules, .next, *.pem, *.key
├── AGENTS.md                            # Permanent workspace rules
├── README.md                            # Project overview & quick start
├── docs/
│   ├── ARCHITECTURE.md                  # This developer & learning guide
│   └── USER_GUIDE.md                    # Reader manual
├── supabase/
│   └── schema.sql                       # Tables, indexes, constraints & RLS policies
├── backend/
│   ├── requirements.txt                 # Python dependencies
│   ├── config.py                        # Env getters, 13 districts, aliases, feeds & hard caps
│   ├── db.py                            # Supabase queries & upserts (service_role)
│   ├── cache.py                         # Upstash Redis SCAN + DEL cache invalidation
│   ├── processor.py                     # Gemini 3.5 Flash Lite (articles, jobs & daily brief)
│   ├── storage.py                       # Cloudflare R2 (WebP, PDFs, head_object, SSRF, budget)
│   ├── search_sync.py                   # Algolia v4 indexer
│   ├── notifier.py                      # Telegram HTML daily digest sender
│   ├── cleanup_r2.py                    # Safe R2 usage report & pruning (--dry-run default)
│   ├── main.py                          # CLI orchestrator (--dry-run, --only, --skip-images)
│   └── sources/
│       ├── __init__.py                  # Source registry (easy to add X API etc.)
│       ├── base.py                      # Abstract NewsSource & RawArticle dataclass
│       ├── rss_fetcher.py               # Google News RSS (EN/HI + Haldwani) + thumbnails
│       └── jobs_fetcher.py              # Jobs RSS + timeout-guarded sssc.uk.gov.in scraper
└── web/
    ├── next.config.ts                   # unoptimized images + HTTP security headers & CSP
    ├── public/
    │   ├── fallbacks/*.svg              # 5 category fallback thumbnails
    │   └── icons/icon-192.png, 512.png  # PWA app icons
    └── src/
        ├── lib/
        │   ├── types.ts                 # Shared TS types + safeExternalUrl()
        │   ├── supabase.ts              # Public read-only Supabase client
        │   ├── redis.ts                 # Upstash REST cache-aside helpers
        │   ├── ratelimit.ts             # Sliding-window limiter (30/min/IP, fail open)
        │   ├── mock-articles.ts         # Offline UI preview data
        │   └── mock-jobs.ts             # Offline govt jobs preview data
        ├── app/
        │   ├── layout.tsx               # Root layout, fonts, ThemeProvider, PWA meta, banner
        │   ├── manifest.ts              # Native /manifest.webmanifest
        │   ├── page.tsx                 # News homepage
        │   ├── jobs/page.tsx            # Govt Jobs & Exams page
        │   └── api/                     # articles, jobs, brief, districts, weather routes
        └── components/
            ├── Navbar.tsx               # Masthead, nav links, search + Ctrl+K, EN/हिंदी, theme
            ├── WeatherStrip.tsx         # Live Haldwani, Nainital & Dehradun weather
            ├── DailyBriefCard.tsx       # Collapsible "Today in 60 Seconds" brief
            ├── CategoryPills.tsx        # All, Haldwani Local & 5 category pills
            ├── UttarakhandMap.tsx       # Interactive 13-district SVG map (desktop & mobile)
            ├── HeroCard.tsx / ArticleCard.tsx / ArticleGrid.tsx / ArticleModal.tsx
            ├── GlobalSearchModal.tsx    # Algolia Instant / Supabase fallback modal
            ├── OfficialPortalsBar.tsx   # UKSSSC, UKPSC & Employment Portal quick links
            ├── JobFilterPills.tsx / JobCard.tsx / JobsCalendarView.tsx / JobsFeed.tsx
            ├── InstallAppBanner.tsx     # Dismissible PWA install prompt
            └── ThemeProvider.tsx / ThemeToggle.tsx
```

---

## 7. Security Guardrails Summary

- **No committed secrets:** Verified across git history and working tree; `.gitignore` blocks `.env*`, `*.pem`, and `*.key`.
- **Least-privilege DB access:** RLS enabled on all 3 tables with `SELECT`-only public policies.
- **Hardened CI/CD:** `daily-ingest.yml` sets `permissions: contents: read`, `concurrency` (no overlapping runs), and `timeout-minutes: 10`.
- **API Rate Limiting:** `30 req/min/IP` sliding window on all 5 public read routes (skips RSC prefetches, fails open on Redis blip).
- **HTTP Security Headers:** `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, and `Content-Security-Policy`.
- **SSRF & Cost Caps:** R2 downloader enforces `https://` only, rejects private/localhost IPs, validates MIME types, streams with 5 MB (image) / 15 MB (PDF) caps, deduplicates with `head_object`, and enforces per-run caps (`40` articles, `25` jobs, `60` image uploads, `15` PDF mirrors).
- **XSS-Safe Links:** `safeExternalUrl()` permits only `http://` and `https://` URLs on all external links with `target="_blank" rel="noopener noreferrer"`.
