# ShikharSetu (शिखरसेतु) — Architecture & Learning Guide

This guide explains **every component, data flow, database table, failover chain, and security decision** in **ShikharSetu** in plain English with Mermaid diagrams and real examples from this codebase.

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

    subgraph Backend["Python Ingestion & Ops (GitHub Actions)"]
        RSS["sources/rss_fetcher.py"]
        JF["sources/jobs_fetcher.py"]
        PROC["processor.py (Gemini -> NVIDIA NIM -> Groq -> Keyword)"]
        STORE["storage.py (Pillow WebP + SSRF Guards)"]
        MAIN["main.py (Orchestrator, Caps & pipeline_runs)"]
        SEARCH["search_sync.py (Algolia Sync & Hide Delete)"]
        NOTIFY["notifier.py (Telegram Digest & Failure Alert)"]
        EMAIL["email_notifier.py (Resend / Gmail SMTP)"]
        SENTRY_BE["Sentry Crons & before_send Filter"]
    end

    subgraph Cloud["Data, Media & Search Services"]
        R2[("Cloudflare R2 Bucket")]
        SB[("Supabase PostgreSQL + RLS")]
        REDIS[("Upstash Redis REST")]
        ALG[("Algolia Index: uttarakhand_daily")]
        TG["Telegram Bot API"]
    end

    subgraph Frontend["Next.js 15 App (Vercel)"]
        UI["Public: /, /jobs + BreakingBanner + SubscribeCard"]
        ADMIN["Owner Portal: /admin, /status, /banner, /content"]
        MW["middleware.ts (Edge JWT Guard)"]
        API["API Routes: /api/* & /api/admin/*"]
        RL["Upstash Ratelimit (Public, Subscribe, Login, Sync)"]
        OBS["Sentry Browser/Server + PostHog EU + Turnstile"]
    end

    EN & HI & HAL --> RSS
    JOBS_RSS & UKSSSC --> JF
    RSS & JF --> MAIN
    MAIN --> PROC
    PROC --> STORE
    STORE -->|"thumbnails/*.webp & job-pdfs/*.pdf"| R2
    MAIN -->|"Upsert & Log"| SB
    MAIN -->|"Invalidate feed:*, jobs:*, districts:*, brief:*"| REDIS
    MAIN --> SEARCH --> ALG
    MAIN --> NOTIFY --> TG
    MAIN --> EMAIL
    MAIN --> SENTRY_BE

    UI -->|"Ctrl+K Instant Search"| ALG
    UI --> OBS
    UI --> API
    ADMIN --> MW --> API
    API --> RL <--> REDIS
    API <-->|"Cache-Aside & Tags"| REDIS
    API -->|"Anon (is_hidden=false) / Service Role"| SB
    API --> METEO
```

---

## 2. Daily Ingestion & LLM Failover (Sequence Diagram)

Every morning at **01:30 UTC (7:00 AM IST)** — or whenever dispatched manually from `/admin` or GitHub Actions (`mode`: `full` | `jobs_only` | `dry_run`) — `python backend/main.py` runs:

```mermaid
sequenceDiagram
    autonumber
    participant GHA as GitHub Actions
    participant Fetch as Fetchers (RSS + UKSSSC)
    participant DB as Supabase PostgreSQL
    participant LLM as Gemini -> NVIDIA NIM -> Groq
    participant R2 as Cloudflare R2
    participant Redis as Upstash Redis
    participant Alg as Algolia
    participant Notify as Telegram & Email

    GHA->>Fetch: Fetch 4 News RSS feeds + 2 Jobs RSS + UKSSSC portal
    Fetch-->>GHA: Raw candidates + failed_sources[]
    GHA->>DB: Query existing URLs & active developing stories
    GHA->>LLM: Send 7-item batches (4.5s pause) with Pydantic schemas
    alt Primary & Backup Gemini succeed
        LLM-->>GHA: Validated EN/HI JSON + districts + tiers
    else Gemini 429/503/504
        LLM-->>GHA: Failover to NVIDIA NIM -> Groq -> Keyword Fallback
    end
    GHA->>R2: Mirror thumbnails (WebP <= 800px) & job PDFs (<= 15 MB)
    GHA->>DB: Upsert articles, govt_jobs, daily_briefs (preserves admin flags!)
    GHA->>Redis: Delete feed:latest:*, jobs:latest:*, districts:counts, brief:latest
    GHA->>Alg: Save visible records & delete is_hidden=true objects
    GHA->>Notify: Send Telegram digest + Resend/SMTP subscriber emails
    GHA->>DB: Write pipeline_runs row & prune rows > 90 days
    opt status == "failed"
        GHA->>Notify: Send $0 Telegram Pipeline FAILED alert
    end
```

---

## 3. Admin Auth & Moderation Flow

```mermaid
flowchart LR
    User["Owner Browser"] --> MW["middleware.ts (Edge jose jwtVerify)"]
    MW -->|"No/Invalid ukd_admin_session"| Login["/admin/login"]
    Login -->|"POST /api/admin/login (5/15m RL)"| Auth["admin-auth.ts (scrypt + timingSafeEqual)"]
    Auth -->|"Set httpOnly HS256 Cookie"| MW
    MW -->|"Valid Cookie"| Pages["/admin, /status, /banner, /content"]
    Pages -->|"Re-verify session"| Handler["/api/admin/*"]
    Handler -->|"Service Role Key"| SB[("Supabase")]
    Handler -->|"Invalidate"| Cache["Redis + Next.js revalidateTag/Path"]
    Handler -->|"Sync Hide/Edit"| Algolia["Algolia Index"]
    Handler -->|"Workflow Dispatch (1/120s RL)"| GHA["GitHub Actions API"]
```

---

## 4. Database Schema (Entity-Relationship Diagram)

```mermaid
erDiagram
    ARTICLES {
        uuid id PK
        text headline
        text headline_hi
        text summary
        text summary_hi
        text category
        text district
        text original_url UK
        text image_url
        text importance_tier
        boolean is_local_haldwani
        boolean is_hidden
        boolean is_featured
        timestamptz expires_at
        timestamptz published_at
        timestamptz updated_at
    }

    GOVT_JOBS {
        uuid id PK
        text title
        text organization
        text update_type
        text vacancies
        text qualification
        date last_date
        text apply_url UK
        text mirrored_pdf_url
        boolean is_hidden
        boolean is_pinned
        timestamptz published_at
        timestamptz updated_at
    }

    DAILY_BRIEFS {
        uuid id PK
        date brief_date UK
        jsonb bullets_en
        jsonb bullets_hi
        timestamptz created_at
    }

    SITE_SETTINGS {
        text key PK
        jsonb value
        timestamptz updated_at
    }

    SUBSCRIBERS {
        uuid id PK
        text email UK
        boolean wants_daily_brief
        boolean wants_govt_jobs
        boolean is_active
        text unsubscribe_token UK
        timestamptz created_at
    }

    PIPELINE_RUNS {
        uuid id PK
        timestamptz started_at
        timestamptz finished_at
        int duration_seconds
        text status
        text trigger_source
        int articles_upserted
        int jobs_upserted
        int emails_sent
        jsonb llm_usage
        jsonb failed_sources
    }
```

### RLS Security Summary
- **`articles` & `govt_jobs`**: Public `SELECT` allowed **only where `is_hidden = false`**. Daily ingestion omits `is_hidden`, `is_featured`, and `is_pinned` so `/admin` overrides are never overwritten.
- **`daily_briefs`**: Public `SELECT` allowed; writes restricted to `service_role`.
- **`site_settings`**: Public `SELECT` allowed **only where `key = 'breaking_banner'`**; writes restricted to `service_role`.
- **`subscribers` & `pipeline_runs`**: **Zero** public access (`REVOKE ALL ... FROM anon, authenticated`). Strictly server-only via `SUPABASE_SERVICE_ROLE_KEY`.

---

## 5. Folder Map

```text
news-portal/
├── .github/workflows/
│   ├── daily-ingest.yml         # 7:00 AM IST ingestion (supports full/jobs_only/dry_run)
│   ├── model-health-check.yml   # Sun & Wed 9:00 AM IST check across all 6 LLM models
│   └── weekly-backup.yml        # Sun 8:00 AM IST encrypted pg_dump (GPG AES-256)
├── .vscode/mcp.json             # Optional free OAuth Sentry MCP config
├── backend/
│   ├── config.py                # Env getters, feeds, district aliases, model defaults
│   ├── db.py                    # Supabase helpers, pipeline_runs logging, subscriber fetch
│   ├── processor.py             # 3-provider LLM failover + Pydantic validation + keyword fallback
│   ├── storage.py               # Cloudflare R2 WebP & PDF mirroring with SSRF & byte caps
│   ├── search_sync.py           # Algolia indexer (skips/deletes is_hidden rows)
│   ├── notifier.py              # Telegram morning digest + $0 critical failure alerts
│   ├── email_notifier.py        # Dual-mode Resend / Gmail SMTP digest sender
│   ├── check_models.py          # Multi-provider LLM health checker
│   ├── cleanup_r2.py            # Dry-run R2 usage & age reporter
│   └── main.py                  # Pipeline entrypoint, Sentry Crons & before_send filter
├── docs/
│   ├── ARCHITECTURE.md          # This file
│   ├── BACKUP_RESTORE.md        # Step-by-step encrypted backup restore guide
│   └── USER_GUIDE.md            # End-user manual
├── supabase/schema.sql          # Full PostgreSQL schema, indexes, and RLS policies
└── web/
    ├── next.config.ts           # Security headers, CSP (Turnstile, PostHog, Sentry, Algolia), Sentry wrapper
    ├── scripts/generate-admin-secrets.mjs
    └── src/
        ├── middleware.ts        # Edge JWT guard for /admin/* & /api/admin/*
        ├── instrumentation.ts & instrumentation-client.ts  # Sentry + PostHog EU
        ├── app/
        │   ├── page.tsx, jobs/page.tsx, manifest.ts, icon.svg, apple-icon.png, favicon.ico
        │   ├── admin/           # /admin, /admin/login, /admin/status, /admin/banner, /admin/content
        │   └── api/             # Public (/articles, /jobs, /brief, /districts, /weather, /subscribe, /unsubscribe)
        │                        # & Admin (/api/admin/login, /logout, /health, /sync, /banner, /content)
        ├── components/          # ShikharSetuLogo, Navbar, BreakingBanner, UttarakhandMap, SubscribeCard, Admin*
        └── lib/                 # admin-auth, admin-health, admin-supabase, breaking-banner, ratelimit, redis, analytics
```

---

## 6. Security Model & Guardrails

1. **`NEXT_PUBLIC_` vs Server Secrets**:
   - Browser-bundled keys (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_ALGOLIA_APP_ID`, `NEXT_PUBLIC_ALGOLIA_SEARCH_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `NEXT_PUBLIC_POSTHOG_*`, `NEXT_PUBLIC_SENTRY_DSN`) are strictly public/read-only.
   - Server secrets (`SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET`, `TURNSTILE_SECRET_KEY`, `GITHUB_PAT_ACTIONS`, `UPSTASH_REDIS_REST_TOKEN`, `ALGOLIA_ADMIN_KEY`, `RESEND_API_KEY`, `SMTP_PASSWORD`) are **never** prefixed with `NEXT_PUBLIC_` and never imported in `"use client"` components.
2. **Defense-in-Depth Auth**: `middleware.ts` checks the `ukd_admin_session` JWT at the edge, and **every** `/admin/*` Server Component and `/api/admin/*` Route Handler re-verifies `verifyAdminSession()` directly on the server.
3. **Rate Limiting**: Upstash sliding-window limits protect public APIs (`30/min`), `/api/subscribe` (`5/10m`), `/api/admin/login` (`5/15m`), and `/api/admin/sync` (`1/120s`).
4. **Weekly Encrypted Backups**: `weekly-backup.yml` passes Postgres credentials via `PG*` env vars (never CLI args), encrypts with GPG AES-256, deletes plaintext immediately, and stores `.dump.gpg` artifacts for 30 days.
