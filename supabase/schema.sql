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
    published_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for fast latest feed ordering and filtering
CREATE INDEX IF NOT EXISTS idx_articles_published_at_desc
    ON public.articles (published_at DESC);

CREATE INDEX IF NOT EXISTS idx_articles_category
    ON public.articles (category);

CREATE INDEX IF NOT EXISTS idx_articles_district
    ON public.articles (district);

-- Row Level Security: public read-only, writes restricted to service_role
ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read access to articles" ON public.articles;
CREATE POLICY "Allow public read access to articles"
    ON public.articles
    FOR SELECT
    TO anon, authenticated
    USING (true);
