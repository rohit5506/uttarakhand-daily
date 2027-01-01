import {
  ArrowLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  GitBranch,
  Layers,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BreakingBanner } from "@/components/BreakingBanner";
import { CategoryEyebrow, ImportanceBadge } from "@/components/CategoryBadge";
import { Navbar } from "@/components/Navbar";
import { NewsStoryReader } from "@/components/NewsStoryReader";
import { getSiteBaseUrl } from "@/lib/jobs-utils";
import {
  estimateReadMinutes,
  formatIST,
  getArticleHref,
  groupArticlesByCluster,
  safeExternalUrl,
  toIsoIST,
} from "@/lib/news-utils";
import { getSupabaseClient } from "@/lib/supabase";
import type { Article } from "@/lib/types";

export const revalidate = 300;

function isPlaceholder(value: string): boolean {
  const trimmed = value.trim().toLowerCase();
  return !trimmed || trimmed.startsWith("your_") || trimmed.startsWith("your-");
}

function isSupabaseConfigured(): boolean {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  return (
    !isPlaceholder(url) &&
    !isPlaceholder(anonKey) &&
    /^https?:\/\//i.test(url.trim())
  );
}

async function fetchArticleBySlug(slug: string): Promise<Article | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("articles")
    .select("*")
    .eq("slug", slug)
    .eq("is_hidden", false)
    .maybeSingle();

  if (error || !data) return null;
  return data as Article;
}

async function fetchClusterSiblings(article: Article): Promise<Article[]> {
  if (!isSupabaseConfigured() || !article.cluster_id) return [];
  const supabase = getSupabaseClient();
  const { data } = await supabase
    .from("articles")
    .select("*")
    .eq("cluster_id", article.cluster_id)
    .eq("is_hidden", false)
    .order("published_at", { ascending: false })
    .limit(10);
  return (data ?? []) as Article[];
}

async function fetchTopicTimeline(article: Article): Promise<Article[]> {
  if (!isSupabaseConfigured() || !article.topic_slug) return [];
  const supabase = getSupabaseClient();
  const { data } = await supabase
    .from("articles")
    .select("id,slug,headline,source_name,published_at,original_url,district,category")
    .eq("topic_slug", article.topic_slug)
    .eq("is_hidden", false)
    .order("published_at", { ascending: true })
    .limit(12);
  return (data ?? []) as Article[];
}

async function fetchRelatedDistrictStories(
  article: Article
): Promise<Article[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = getSupabaseClient();
  const { data } = await supabase
    .from("articles")
    .select("*")
    .eq("district", article.district)
    .eq("is_hidden", false)
    .neq("id", article.id)
    .order("published_at", { ascending: false })
    .limit(10);

  const grouped = groupArticlesByCluster((data ?? []) as Article[]).filter(
    (item) =>
      !article.cluster_id || item.cluster_id !== article.cluster_id
  );
  return grouped.slice(0, 3);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const article = await fetchArticleBySlug(slug);

  if (!article) {
    return {
      title: "Story Not Found | ShikharSetu",
      robots: { index: false, follow: false },
    };
  }

  const baseUrl = getSiteBaseUrl();
  const canonicalUrl = `${baseUrl}/news/${encodeURIComponent(slug)}`;
  const ogImageUrl = `${baseUrl}/api/og?type=news&slug=${encodeURIComponent(slug)}`;
  const conciseDesc = article.summary.replace(/\s+/g, " ").trim().slice(0, 155);

  return {
    title: article.headline,
    description: conciseDesc,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      title: article.headline,
      description: conciseDesc,
      url: canonicalUrl,
      type: "article",
      publishedTime: toIsoIST(article.published_at) || undefined,
      modifiedTime:
        toIsoIST(article.updated_at || article.published_at) || undefined,
      siteName: "ShikharSetu",
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          type: "image/png",
          alt: article.headline,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: article.headline,
      description: conciseDesc,
      images: [ogImageUrl],
    },
  };
}

function buildNewsArticleJsonLd(
  article: Article,
  pageUrl: string,
  baseUrl: string,
  ogImageUrl: string
) {
  const realImage =
    article.image_url &&
    /^https?:\/\//i.test(article.image_url) &&
    !article.image_url.includes("/fallbacks/")
      ? article.image_url
      : ogImageUrl;

  const cleanAuthor = (article.author_name || "").trim();
  const author = cleanAuthor
    ? { "@type": "Person", name: cleanAuthor }
    : {
        "@type": "Organization",
        name: "ShikharSetu Editorial",
        url: baseUrl,
      };

  return {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: article.headline,
    image: [realImage],
    datePublished: toIsoIST(article.published_at) || article.published_at,
    dateModified:
      toIsoIST(article.updated_at || article.published_at) ||
      article.published_at,
    author,
    publisher: {
      "@type": "Organization",
      name: "ShikharSetu",
      url: baseUrl,
      logo: {
        "@type": "ImageObject",
        url: `${baseUrl}/icons/icon-512.png`,
      },
    },
    mainEntityOfPage: pageUrl,
  };
}

export default async function NewsStoryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const article = await fetchArticleBySlug(slug);

  if (!article) {
    notFound();
  }

  const [clusterSiblings, timeline, relatedDistrict] = await Promise.all([
    fetchClusterSiblings(article),
    fetchTopicTimeline(article),
    fetchRelatedDistrictStories(article),
  ]);

  const baseUrl = getSiteBaseUrl();
  const pageUrl = `${baseUrl}/news/${encodeURIComponent(slug)}`;
  const ogImageUrl = `${baseUrl}/api/og?type=news&slug=${encodeURIComponent(slug)}`;
  const newsJsonLd = buildNewsArticleJsonLd(article, pageUrl, baseUrl, ogImageUrl);
  const readTime = estimateReadMinutes(`${article.headline} ${article.summary}`);
  const originalHref = safeExternalUrl(article.original_url);

  return (
    <div className="flex min-h-screen flex-col bg-stone-50 text-stone-900 dark:bg-zinc-950 dark:text-zinc-100">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(newsJsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <Navbar />
      <BreakingBanner />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {/* Breadcrumb */}
        <nav
          aria-label="Breadcrumb"
          className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-stone-500 dark:text-zinc-400"
        >
          <Link href="/" className="hover:text-stone-900 dark:hover:text-zinc-100">
            Home
          </Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <Link href="/" className="hover:text-stone-900 dark:hover:text-zinc-100">
            News
          </Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="font-medium text-stone-700 dark:text-zinc-200">
            {article.district}
          </span>
        </nav>

        <Link
          href="/"
          className="mb-5 inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Uttarakhand News
        </Link>

        <article className="overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-sm dark:border-zinc-800/80 dark:bg-zinc-900">
          {/* Hero 16:9 Image */}
          <div className="relative aspect-[16/9] w-full overflow-hidden bg-zinc-900">
            {article.image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={article.image_url}
                alt={article.headline}
                loading="eager"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-zinc-900 via-zinc-800 to-zinc-900 p-6 text-amber-400">
                <span className="text-xs font-semibold uppercase tracking-[0.22em]">
                  {article.district}
                </span>
              </div>
            )}
          </div>

          <div className="space-y-5 p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CategoryEyebrow
                category={article.category}
                district={article.district}
              />
              <div className="flex items-center gap-2">
                <ImportanceBadge tier={article.importance_tier} />
                <span className="inline-flex items-center gap-1 text-xs font-medium text-stone-500 dark:text-zinc-400">
                  <Clock className="h-3.5 w-3.5" />
                  {readTime}
                </span>
              </div>
            </div>

            <h1 className="font-serif text-2xl font-bold leading-tight tracking-tight text-stone-900 dark:text-zinc-50 sm:text-3xl">
              {article.headline}
            </h1>

            <div className="flex flex-wrap items-center justify-between gap-2 border-y border-stone-100 py-3 text-xs text-stone-500 dark:border-zinc-800 dark:text-zinc-400">
              <span>
                Published {formatIST(article.published_at)}
                {article.author_name ? ` · ${article.author_name}` : ""}
              </span>
              {originalHref !== "#" && (
                <a
                  href={originalHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-amber-700 hover:underline dark:text-amber-400"
                >
                  Original report by {article.source_name}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>

            <NewsStoryReader
              headline={article.headline}
              headlineHi={article.headline_hi}
              summary={article.summary}
              summaryHi={article.summary_hi}
              district={article.district}
              category={article.category}
              pageUrl={pageUrl}
            />
          </div>
        </article>

        {/* Multi-Source Coverage Box */}
        {clusterSiblings.length >= 2 && (
          <section className="mt-6 rounded-2xl border border-amber-200/80 bg-amber-50/50 p-5 dark:border-amber-900/60 dark:bg-amber-950/20">
            <h2 className="mb-3 flex items-center gap-2 font-serif text-lg font-bold text-stone-900 dark:text-zinc-50">
              <Layers className="h-4 w-4 text-amber-700 dark:text-amber-400" />
              Multi-Source Coverage ({clusterSiblings.length} reports)
            </h2>
            <ul className="space-y-2.5">
              {clusterSiblings.map((sib) => (
                <li
                  key={sib.id}
                  className="flex flex-col justify-between gap-1 rounded-xl border border-amber-200/60 bg-white px-4 py-3 text-sm dark:border-zinc-800 dark:bg-zinc-900 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                      {sib.source_name} · {formatIST(sib.published_at)}
                    </span>
                    <div className="truncate font-medium text-stone-900 dark:text-zinc-100">
                      {sib.headline}
                    </div>
                  </div>
                  <a
                    href={safeExternalUrl(sib.original_url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-stone-700 hover:text-amber-700 dark:text-zinc-300 dark:hover:text-amber-400"
                  >
                    Read source
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Developing Story Timeline */}
        {timeline.length >= 2 && (
          <section className="mt-6 rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm dark:border-zinc-800/80 dark:bg-zinc-900">
            <h2 className="mb-4 flex items-center gap-2 font-serif text-lg font-bold text-stone-900 dark:text-zinc-50">
              <GitBranch className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              Developing Story Timeline
            </h2>
            <ol className="relative space-y-4 border-l-2 border-stone-200 pl-5 dark:border-zinc-800">
              {timeline.map((step) => {
                const isCurrent = step.id === article.id;
                const href = getArticleHref(step);
                return (
                  <li key={step.id} className="relative">
                    <span
                      className={`absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full ${
                        isCurrent
                          ? "bg-amber-500 ring-4 ring-amber-500/20"
                          : "bg-stone-400 dark:bg-zinc-600"
                      }`}
                      aria-hidden="true"
                    />
                    <div className="text-[11px] font-medium text-stone-500 dark:text-zinc-400">
                      {formatIST(step.published_at)} · {step.source_name}
                    </div>
                    {href.startsWith("/") ? (
                      <Link
                        href={href}
                        className={`text-sm font-semibold hover:text-amber-700 dark:hover:text-amber-400 ${
                          isCurrent
                            ? "text-amber-700 dark:text-amber-400"
                            : "text-stone-900 dark:text-zinc-100"
                        }`}
                      >
                        {step.headline}
                      </Link>
                    ) : (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm font-semibold text-stone-900 hover:underline dark:text-zinc-100"
                      >
                        {step.headline}
                      </a>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        {/* Related District Stories */}
        {relatedDistrict.length > 0 && (
          <section className="mt-8" aria-label="Related district stories">
            <h2 className="mb-4 font-serif text-lg font-bold text-stone-900 dark:text-zinc-50">
              More from {article.district}
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {relatedDistrict.map((rel) => {
                const href = getArticleHref(rel);
                const inner = (
                  <>
                    <div className="mb-1.5 text-[11px] font-semibold text-stone-500 dark:text-zinc-400">
                      {rel.source_name}
                    </div>
                    <h3 className="line-clamp-2 font-serif text-sm font-bold text-stone-900 group-hover:text-amber-700 dark:text-zinc-100 dark:group-hover:text-amber-400">
                      {rel.headline}
                    </h3>
                  </>
                );
                return href.startsWith("/") ? (
                  <Link
                    key={rel.id}
                    href={href}
                    className="group rounded-xl border border-stone-200/80 bg-white p-4 transition-colors hover:border-stone-300 dark:border-zinc-800/80 dark:bg-zinc-900 dark:hover:border-zinc-700"
                  >
                    {inner}
                  </Link>
                ) : (
                  <a
                    key={rel.id}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group rounded-xl border border-stone-200/80 bg-white p-4 transition-colors hover:border-stone-300 dark:border-zinc-800/80 dark:bg-zinc-900 dark:hover:border-zinc-700"
                  >
                    {inner}
                  </a>
                );
              })}
            </div>
          </section>
        )}
      </main>

      <footer className="mt-14 border-t border-stone-200/80 py-8 text-center text-xs text-stone-500 dark:border-zinc-800/80 dark:text-zinc-500">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          ShikharSetu (शिखरसेतु) · Curated summary linking transparently to
          original publishers across Uttarakhand.
        </div>
      </footer>
    </div>
  );
}
