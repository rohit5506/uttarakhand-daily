-- Uttarakhand Daily - Supabase PostgreSQL Schema
-- Run this file in the Supabase SQL Editor to initialize the database.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.articles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    headline TEXT NOT NULL,
    summary TEXT NOT NULL,
    category TEXT NOT NULL CHECK (
        category IN ('Government', 'Good News', 'Alerts', 'Development', 'Local')
    ),
    district TEXT NOT NULL DEFAULT 'Statewide',
    source_name TEXT NOT NULL,
    author_name TEXT,
    original_url TEXT NOT NULL UNIQUE,
    slug TEXT NOT NULL UNIQUE,
    cluster_id TEXT,
    topic_slug TEXT,
    image_url TEXT,
    original_language TEXT NOT NULL CHECK (original_language IN ('en', 'hi')),
    headline_hi TEXT,
    summary_hi TEXT,
    importance_tier TEXT NOT NULL DEFAULT 'routine' CHECK (
        importance_tier IN ('developing', 'major', 'routine')
    ),
    is_local_haldwani BOOLEAN NOT NULL DEFAULT false,
    is_hidden BOOLEAN NOT NULL DEFAULT false,
    is_featured BOOLEAN NOT NULL DEFAULT false,
    expires_at TIMESTAMPTZ,
    published_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Migration helper for existing databases
ALTER TABLE public.articles
    ADD COLUMN IF NOT EXISTS importance_tier TEXT NOT NULL DEFAULT 'routine';
ALTER TABLE public.articles
    ADD COLUMN IF NOT EXISTS is_local_haldwani BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.articles
    ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.articles
    ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.articles
    ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
ALTER TABLE public.articles
    ADD COLUMN IF NOT EXISTS headline_hi TEXT;
ALTER TABLE public.articles
    ADD COLUMN IF NOT EXISTS summary_hi TEXT;
ALTER TABLE public.articles
    ADD COLUMN IF NOT EXISTS slug TEXT;
ALTER TABLE public.articles
    ADD COLUMN IF NOT EXISTS cluster_id TEXT;
ALTER TABLE public.articles
    ADD COLUMN IF NOT EXISTS topic_slug TEXT;
ALTER TABLE public.articles
    ADD COLUMN IF NOT EXISTS author_name TEXT;
ALTER TABLE public.articles
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

UPDATE public.articles
SET slug = COALESCE(
    NULLIF(
        trim(both '-' FROM regexp_replace(
            lower(left(coalesce(headline, 'news'), 72)),
            '[^a-z0-9]+',
            '-',
            'g'
        )),
        ''
    ),
    'uk-news'
) || '-' || left(md5(id::text), 8)
WHERE slug IS NULL OR slug = '';

ALTER TABLE public.articles
    ALTER COLUMN slug SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_articles_slug_unique
    ON public.articles (slug);

CREATE INDEX IF NOT EXISTS idx_articles_cluster_id
    ON public.articles (cluster_id)
    WHERE cluster_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_articles_topic_slug
    ON public.articles (topic_slug)
    WHERE topic_slug IS NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'articles_importance_tier_check'
    ) THEN
        ALTER TABLE public.articles
            ADD CONSTRAINT articles_importance_tier_check
            CHECK (importance_tier IN ('developing', 'major', 'routine'));
    END IF;
END $$;

-- Indexes for fast latest feed ordering and filtering
CREATE INDEX IF NOT EXISTS idx_articles_published_at_desc
    ON public.articles (published_at DESC);

CREATE INDEX IF NOT EXISTS idx_articles_category
    ON public.articles (category);

CREATE INDEX IF NOT EXISTS idx_articles_district
    ON public.articles (district);

CREATE INDEX IF NOT EXISTS idx_articles_expires_at
    ON public.articles (expires_at);

CREATE INDEX IF NOT EXISTS idx_articles_is_local_haldwani
    ON public.articles (is_local_haldwani)
    WHERE is_local_haldwani = true;

CREATE INDEX IF NOT EXISTS idx_articles_is_hidden
    ON public.articles (is_hidden)
    WHERE is_hidden = false;

CREATE INDEX IF NOT EXISTS idx_articles_is_featured
    ON public.articles (is_featured)
    WHERE is_featured = true;

-- Row Level Security: public read-only (non-hidden only), writes restricted to service_role
ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read access to articles" ON public.articles;
CREATE POLICY "Allow public read access to articles"
    ON public.articles
    FOR SELECT
    TO anon, authenticated
    USING (is_hidden = false);

-- Uttarakhand Govt Jobs & Exams
CREATE TABLE IF NOT EXISTS public.govt_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    organization TEXT NOT NULL DEFAULT 'Other',
    update_type TEXT NOT NULL CHECK (
        update_type IN (
            'Vacancy',
            'Admit Card',
            'Result',
            'Answer Key',
            'Syllabus / Notice'
        )
    ),
    vacancies TEXT,
    qualification TEXT,
    last_date DATE,
    summary TEXT NOT NULL,
    apply_url TEXT NOT NULL UNIQUE,
    slug TEXT NOT NULL UNIQUE,
    application_start_date DATE,
    admit_card_date DATE,
    exam_date DATE,
    answer_key_date DATE,
    result_date DATE,
    min_age INTEGER,
    max_age INTEGER,
    age_cutoff_date DATE,
    application_fee TEXT,
    mirrored_pdf_url TEXT,
    is_hidden BOOLEAN NOT NULL DEFAULT false,
    is_pinned BOOLEAN NOT NULL DEFAULT false,
    published_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Migration helper for existing databases
ALTER TABLE public.govt_jobs
    ADD COLUMN IF NOT EXISTS slug TEXT;
ALTER TABLE public.govt_jobs
    ADD COLUMN IF NOT EXISTS application_start_date DATE;
ALTER TABLE public.govt_jobs
    ADD COLUMN IF NOT EXISTS admit_card_date DATE;
ALTER TABLE public.govt_jobs
    ADD COLUMN IF NOT EXISTS exam_date DATE;
ALTER TABLE public.govt_jobs
    ADD COLUMN IF NOT EXISTS answer_key_date DATE;
ALTER TABLE public.govt_jobs
    ADD COLUMN IF NOT EXISTS result_date DATE;
ALTER TABLE public.govt_jobs
    ADD COLUMN IF NOT EXISTS min_age INTEGER;
ALTER TABLE public.govt_jobs
    ADD COLUMN IF NOT EXISTS max_age INTEGER;
ALTER TABLE public.govt_jobs
    ADD COLUMN IF NOT EXISTS age_cutoff_date DATE;
ALTER TABLE public.govt_jobs
    ADD COLUMN IF NOT EXISTS application_fee TEXT;
ALTER TABLE public.govt_jobs
    ADD COLUMN IF NOT EXISTS mirrored_pdf_url TEXT;
ALTER TABLE public.govt_jobs
    ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.govt_jobs
    ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.govt_jobs
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

UPDATE public.govt_jobs
SET slug = COALESCE(
    NULLIF(
        trim(both '-' FROM regexp_replace(
            lower(coalesce(organization, 'job') || '-' || left(coalesce(title, 'update'), 60)),
            '[^a-z0-9]+',
            '-',
            'g'
        )),
        ''
    ),
    'uk-job'
) || '-' || left(md5(id::text), 8)
WHERE slug IS NULL OR slug = '';

ALTER TABLE public.govt_jobs
    ALTER COLUMN slug SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_govt_jobs_slug_unique
    ON public.govt_jobs (slug);

CREATE INDEX IF NOT EXISTS idx_govt_jobs_published_at_desc
    ON public.govt_jobs (published_at DESC);

CREATE INDEX IF NOT EXISTS idx_govt_jobs_update_type
    ON public.govt_jobs (update_type);

CREATE INDEX IF NOT EXISTS idx_govt_jobs_organization
    ON public.govt_jobs (organization);

CREATE INDEX IF NOT EXISTS idx_govt_jobs_is_hidden
    ON public.govt_jobs (is_hidden)
    WHERE is_hidden = false;

CREATE INDEX IF NOT EXISTS idx_govt_jobs_is_pinned
    ON public.govt_jobs (is_pinned)
    WHERE is_pinned = true;

ALTER TABLE public.govt_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read access to govt_jobs" ON public.govt_jobs;
CREATE POLICY "Allow public read access to govt_jobs"
    ON public.govt_jobs
    FOR SELECT
    TO anon, authenticated
    USING (is_hidden = false);

-- Today in 60 Seconds bilingual daily brief
CREATE TABLE IF NOT EXISTS public.daily_briefs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    brief_date DATE NOT NULL UNIQUE,
    bullets_en JSONB NOT NULL DEFAULT '[]'::jsonb,
    bullets_hi JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_daily_briefs_brief_date_desc
    ON public.daily_briefs (brief_date DESC);

ALTER TABLE public.daily_briefs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read access to daily_briefs" ON public.daily_briefs;
CREATE POLICY "Allow public read access to daily_briefs"
    ON public.daily_briefs
    FOR SELECT
    TO anon, authenticated
    USING (true);

-- Pipeline Execution & Health Logs (Admin / Service Role ONLY)
CREATE TABLE IF NOT EXISTS public.pipeline_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    started_at TIMESTAMPTZ NOT NULL,
    finished_at TIMESTAMPTZ,
    duration_seconds INTEGER,
    status TEXT NOT NULL CHECK (status IN ('success', 'partial', 'failed')),
    trigger_source TEXT NOT NULL DEFAULT 'manual',
    articles_fetched INTEGER NOT NULL DEFAULT 0,
    articles_upserted INTEGER NOT NULL DEFAULT 0,
    jobs_fetched INTEGER NOT NULL DEFAULT 0,
    jobs_upserted INTEGER NOT NULL DEFAULT 0,
    r2_images_uploaded INTEGER NOT NULL DEFAULT 0,
    r2_pdfs_mirrored INTEGER NOT NULL DEFAULT 0,
    algolia_records_synced INTEGER NOT NULL DEFAULT 0,
    telegram_sent BOOLEAN NOT NULL DEFAULT false,
    emails_sent INTEGER NOT NULL DEFAULT 0,
    push_sent INTEGER NOT NULL DEFAULT 0,
    push_cleaned INTEGER NOT NULL DEFAULT 0,
    llm_usage JSONB NOT NULL DEFAULT '{}'::jsonb,
    failed_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
    error_summary TEXT
);

ALTER TABLE public.pipeline_runs
    ADD COLUMN IF NOT EXISTS emails_sent INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.pipeline_runs
    ADD COLUMN IF NOT EXISTS push_sent INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.pipeline_runs
    ADD COLUMN IF NOT EXISTS push_cleaned INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_pipeline_runs_started_at_desc
    ON public.pipeline_runs (started_at DESC);

ALTER TABLE public.pipeline_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.pipeline_runs FROM anon, authenticated;

-- Bot-protected Email Digest & Govt Job Alerts Subscribers (Admin / Service Role ONLY)
CREATE TABLE IF NOT EXISTS public.subscribers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL UNIQUE,
    wants_daily_brief BOOLEAN NOT NULL DEFAULT true,
    wants_govt_jobs BOOLEAN NOT NULL DEFAULT true,
    is_active BOOLEAN NOT NULL DEFAULT true,
    unsubscribe_token TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.subscribers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.subscribers FROM anon, authenticated;

-- PWA Web Push Subscriptions (Admin / Service Role ONLY — treat endpoints as private data)
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    wants_new_jobs BOOLEAN NOT NULL DEFAULT true,
    wants_closing_soon BOOLEAN NOT NULL DEFAULT true,
    is_active BOOLEAN NOT NULL DEFAULT true,
    expiration_time BIGINT,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_success_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_active
    ON public.push_subscriptions (is_active)
    WHERE is_active = true;

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.push_subscriptions FROM anon, authenticated;

-- Site Settings (Breaking Banner & public feature flags; writes restricted to service_role)
CREATE TABLE IF NOT EXISTS public.site_settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.site_settings (key, value)
VALUES (
    'breaking_banner',
    '{"enabled": false, "message_en": "", "message_hi": "", "link_url": "", "severity": "info", "expires_at": null}'::jsonb
)
ON CONFLICT (key) DO NOTHING;

ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read access to breaking_banner" ON public.site_settings;
CREATE POLICY "Allow public read access to breaking_banner"
    ON public.site_settings
    FOR SELECT
    TO anon, authenticated
    USING (key = 'breaking_banner');
