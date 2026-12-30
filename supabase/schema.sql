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
    original_url TEXT NOT NULL UNIQUE,
    image_url TEXT,
    original_language TEXT NOT NULL CHECK (original_language IN ('en', 'hi')),
    headline_hi TEXT,
    summary_hi TEXT,
    importance_tier TEXT NOT NULL DEFAULT 'routine' CHECK (
        importance_tier IN ('developing', 'major', 'routine')
    ),
    is_local_haldwani BOOLEAN NOT NULL DEFAULT false,
    expires_at TIMESTAMPTZ,
    published_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Migration helper for existing databases
ALTER TABLE public.articles
    ADD COLUMN IF NOT EXISTS importance_tier TEXT NOT NULL DEFAULT 'routine';
ALTER TABLE public.articles
    ADD COLUMN IF NOT EXISTS is_local_haldwani BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.articles
    ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
ALTER TABLE public.articles
    ADD COLUMN IF NOT EXISTS headline_hi TEXT;
ALTER TABLE public.articles
    ADD COLUMN IF NOT EXISTS summary_hi TEXT;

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

-- Row Level Security: public read-only, writes restricted to service_role
ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read access to articles" ON public.articles;
CREATE POLICY "Allow public read access to articles"
    ON public.articles
    FOR SELECT
    TO anon, authenticated
    USING (true);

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
    mirrored_pdf_url TEXT,
    published_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Migration helper for existing databases
ALTER TABLE public.govt_jobs
    ADD COLUMN IF NOT EXISTS mirrored_pdf_url TEXT;

CREATE INDEX IF NOT EXISTS idx_govt_jobs_published_at_desc
    ON public.govt_jobs (published_at DESC);

CREATE INDEX IF NOT EXISTS idx_govt_jobs_update_type
    ON public.govt_jobs (update_type);

CREATE INDEX IF NOT EXISTS idx_govt_jobs_organization
    ON public.govt_jobs (organization);

ALTER TABLE public.govt_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read access to govt_jobs" ON public.govt_jobs;
CREATE POLICY "Allow public read access to govt_jobs"
    ON public.govt_jobs
    FOR SELECT
    TO anon, authenticated
    USING (true);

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
