import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Calculator,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  GraduationCap,
  ImageDown,
  Pin,
  Users,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BreakingBanner } from "@/components/BreakingBanner";
import { JobApplicationTracker } from "@/components/JobApplicationTracker";
import { JobDetailActions } from "@/components/JobDetailActions";
import { Navbar } from "@/components/Navbar";
import { PushAlertsCard } from "@/components/PushAlertsCard";
import {
  formatIndianDate,
  getDeadlineCountdown,
  getJobHref,
  getLifecycleStages,
  getSiteBaseUrl,
  safeExternalUrl,
} from "@/lib/jobs-utils";
import { MOCK_JOBS } from "@/lib/mock-jobs";
import { getSupabaseClient } from "@/lib/supabase";
import type { GovtJob } from "@/lib/types";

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

async function fetchJobBySlug(slug: string): Promise<GovtJob | null> {
  if (!isSupabaseConfigured()) {
    return MOCK_JOBS.find((j) => j.slug === slug && !j.is_hidden) ?? null;
  }

  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("govt_jobs")
    .select("*")
    .eq("slug", slug)
    .eq("is_hidden", false)
    .maybeSingle();

  if (error || !data) return null;
  return data as GovtJob;
}

async function fetchRelatedJobs(job: GovtJob): Promise<GovtJob[]> {
  if (!isSupabaseConfigured()) {
    return MOCK_JOBS.filter(
      (j) =>
        j.id !== job.id &&
        (j.organization === job.organization ||
          j.update_type === job.update_type)
    ).slice(0, 3);
  }

  const supabase = getSupabaseClient();
  const { data } = await supabase
    .from("govt_jobs")
    .select("*")
    .eq("is_hidden", false)
    .neq("id", job.id)
    .or(`organization.eq.${job.organization},update_type.eq.${job.update_type}`)
    .order("published_at", { ascending: false })
    .limit(3);

  return (data ?? []) as GovtJob[];
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildJobPostingJsonLd(job: GovtJob, pageUrl: string) {
  const detailsList = [
    job.vacancies ? `<li><strong>Vacancies:</strong> ${escapeHtml(job.vacancies)}</li>` : "",
    job.qualification
      ? `<li><strong>Qualification:</strong> ${escapeHtml(job.qualification)}</li>`
      : "",
    job.application_fee
      ? `<li><strong>Application Fee:</strong> ${escapeHtml(job.application_fee)}</li>`
      : "",
  ]
    .filter(Boolean)
    .join("");

  const descriptionHtml = `<p>${escapeHtml(job.summary)}</p>${
    detailsList ? `<ul>${detailsList}</ul>` : ""
  }`;

  const safeApply = safeExternalUrl(job.apply_url);
  let orgSameAs: string | undefined;
  if (safeApply !== "#") {
    try {
      orgSameAs = new URL(safeApply).origin;
    } catch {
      orgSameAs = undefined;
    }
  }

  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: job.title,
    description: descriptionHtml,
    datePosted: job.published_at || job.created_at,
    identifier: {
      "@type": "PropertyValue",
      name: job.organization,
      value: job.slug || job.id,
    },
    hiringOrganization: {
      "@type": "Organization",
      name: job.organization,
      ...(orgSameAs ? { sameAs: orgSameAs } : {}),
    },
    jobLocation: {
      "@type": "Place",
      address: {
        "@type": "PostalAddress",
        addressRegion: "Uttarakhand",
        addressCountry: "IN",
      },
    },
    url: pageUrl,
  };

  if (job.last_date) {
    jsonLd.validThrough = `${job.last_date}T23:59:59+05:30`;
  }
  if (safeApply !== "#") {
    jsonLd.directApply = true;
  }

  return jsonLd;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const job = await fetchJobBySlug(slug);

  if (!job) {
    return {
      title: "Job Not Found | ShikharSetu",
      robots: { index: false, follow: false },
    };
  }

  const baseUrl = getSiteBaseUrl();
  const canonicalUrl = `${baseUrl}/jobs/${encodeURIComponent(slug)}`;
  const ogImageUrl = `${baseUrl}/api/og?type=job&slug=${encodeURIComponent(slug)}`;
  const description = `${job.organization} · ${job.update_type}${
    job.vacancies ? ` · ${job.vacancies}` : ""
  }. ${job.summary}`
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 155);

  return {
    title: job.title,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: job.title,
      description,
      url: canonicalUrl,
      type: "article",
      siteName: "ShikharSetu",
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          type: "image/png",
          alt: job.title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: job.title,
      description,
      images: [ogImageUrl],
    },
  };
}

export default async function JobDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const job = await fetchJobBySlug(slug);

  if (!job) {
    notFound();
  }

  const relatedJobs = await fetchRelatedJobs(job);
  const baseUrl = getSiteBaseUrl();
  const pageUrl = `${baseUrl}/jobs/${encodeURIComponent(slug)}`;
  const countdown = getDeadlineCountdown(job.last_date);
  const lifecycle = getLifecycleStages(job);
  const jsonLd = buildJobPostingJsonLd(job, pageUrl);

  const hasAgeInfo =
    job.min_age != null || job.max_age != null || Boolean(job.age_cutoff_date);
  const ageQuery = new URLSearchParams({ tab: "age", job: slug });
  if (job.age_cutoff_date) ageQuery.set("cutoff", job.age_cutoff_date);
  if (job.min_age != null) ageQuery.set("min", String(job.min_age));
  if (job.max_age != null) ageQuery.set("max", String(job.max_age));

  const ageText =
    job.min_age != null && job.max_age != null
      ? `${job.min_age} – ${job.max_age} yrs`
      : job.min_age != null
        ? `Min ${job.min_age} yrs`
        : job.max_age != null
          ? `Max ${job.max_age} yrs`
          : "As per notice";

  const appWindow =
    job.application_start_date && job.last_date
      ? `${formatIndianDate(job.application_start_date)} – ${formatIndianDate(job.last_date)}`
      : job.last_date
        ? `Closes ${formatIndianDate(job.last_date)}`
        : job.application_start_date
          ? `Opens ${formatIndianDate(job.application_start_date)}`
          : "Check official notice";

  return (
    <div className="flex min-h-screen flex-col bg-stone-50 text-stone-900 dark:bg-zinc-950 dark:text-zinc-100">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />

      <Navbar />
      <BreakingBanner />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {/* Breadcrumb */}
        <nav
          aria-label="Breadcrumb"
          className="mb-5 flex flex-wrap items-center gap-1.5 text-xs text-stone-500 dark:text-zinc-400"
        >
          <Link
            href="/"
            className="hover:text-stone-900 dark:hover:text-zinc-100"
          >
            Home
          </Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <Link
            href="/jobs"
            className="hover:text-stone-900 dark:hover:text-zinc-100"
          >
            Jobs
          </Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="truncate font-medium text-stone-700 dark:text-zinc-200">
            {job.title.length > 48 ? `${job.title.slice(0, 48)}…` : job.title}
          </span>
        </nav>

        <Link
          href="/jobs"
          className="mb-5 inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to all Uttarakhand jobs
        </Link>

        {/* Hero Card */}
        <article className="space-y-6 rounded-2xl border border-stone-200/80 bg-white p-6 shadow-sm dark:border-zinc-800/80 dark:bg-zinc-900 sm:p-8">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {job.is_pinned && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                  <Pin className="h-3 w-3" />
                  Pinned
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-stone-700 dark:bg-zinc-800 dark:text-zinc-200">
                <Building2 className="h-3 w-3" />
                {job.organization}
              </span>
              <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                {job.update_type}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                  countdown.status === "closing_soon"
                    ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-300"
                    : countdown.status === "closed"
                      ? "border-stone-200 bg-stone-100 text-stone-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400"
                      : countdown.status === "open"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                        : "border-stone-200 bg-stone-50 text-stone-600 dark:border-zinc-700 dark:bg-zinc-800/70 dark:text-zinc-300"
                }`}
              >
                <CalendarClock className="h-3 w-3" />
                {countdown.badgeText}
              </span>
            </div>

            <h1 className="font-serif text-2xl font-bold leading-tight tracking-tight text-stone-900 dark:text-zinc-50 sm:text-3xl">
              {job.title}
            </h1>

            <p className="text-sm leading-relaxed text-stone-600 dark:text-zinc-300 sm:text-base">
              {job.summary}
            </p>
          </div>

          {/* Primary Actions */}
          <div className="border-t border-stone-100 pt-5 dark:border-zinc-800">
            <JobDetailActions job={job} pageUrl={pageUrl} />
          </div>

          {/* 6-Step Visual Lifecycle Stepper */}
          <section
            aria-label="Job lifecycle progress"
            className="rounded-xl border border-stone-200/70 bg-stone-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-950/50"
          >
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-stone-500 dark:text-zinc-400">
              Exam Lifecycle
            </h2>
            <ol className="grid grid-cols-1 gap-3 sm:grid-cols-6 sm:gap-2">
              {lifecycle.map((step) => {
                const isDone = step.state === "done";
                const isCurrent = step.state === "current";
                return (
                  <li
                    key={step.key}
                    className="flex items-start gap-2.5 sm:flex-col sm:items-center sm:text-center"
                  >
                    <span
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold sm:mt-0 ${
                        isDone
                          ? "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-zinc-950"
                          : isCurrent
                            ? "bg-amber-500 text-zinc-950 ring-4 ring-amber-500/20"
                            : "border border-stone-300 bg-white text-stone-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-500"
                      }`}
                    >
                      {isDone ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <span className="h-2 w-2 rounded-full bg-current" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div
                        className={`text-xs font-semibold ${
                          isCurrent
                            ? "text-amber-700 dark:text-amber-400"
                            : isDone
                              ? "text-stone-900 dark:text-zinc-100"
                              : "text-stone-500 dark:text-zinc-500"
                        }`}
                      >
                        {step.label}
                      </div>
                      <div className="text-[11px] text-stone-500 dark:text-zinc-400">
                        {step.formattedDate ?? "TBA"}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          {/* Quick Facts Grid */}
          <section aria-label="Quick facts">
            <h2 className="mb-3 font-serif text-lg font-bold text-stone-900 dark:text-zinc-50">
              Quick Facts
            </h2>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-xl border border-stone-200/70 bg-stone-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/40">
                <dt className="mb-1 flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-zinc-400">
                  <Users className="h-3.5 w-3.5" />
                  Vacancies
                </dt>
                <dd className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
                  {job.vacancies || "Not Specified"}
                </dd>
              </div>

              <div className="rounded-xl border border-stone-200/70 bg-stone-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/40">
                <dt className="mb-1 flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-zinc-400">
                  <GraduationCap className="h-3.5 w-3.5" />
                  Qualification
                </dt>
                <dd className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
                  {job.qualification || "As per notification"}
                </dd>
              </div>

              <div className="rounded-xl border border-stone-200/70 bg-stone-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/40">
                <dt className="mb-1 flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-zinc-400">
                  <CalendarClock className="h-3.5 w-3.5" />
                  Application Window
                </dt>
                <dd className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
                  {appWindow}
                </dd>
              </div>

              <div className="rounded-xl border border-stone-200/70 bg-stone-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/40">
                <dt className="mb-1 flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-zinc-400">
                  <Calculator className="h-3.5 w-3.5" />
                  Age Limit
                </dt>
                <dd className="space-y-1.5">
                  <div className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
                    {ageText}
                  </div>
                  {job.age_cutoff_date && (
                    <div className="text-[11px] text-stone-500 dark:text-zinc-400">
                      Cutoff: {formatIndianDate(job.age_cutoff_date)}
                    </div>
                  )}
                  {hasAgeInfo && (
                    <Link
                      href={`/jobs/tools?${ageQuery.toString()}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline dark:text-amber-400"
                    >
                      Check My Eligibility →
                    </Link>
                  )}
                </dd>
              </div>

              <div className="rounded-xl border border-stone-200/70 bg-stone-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/40">
                <dt className="mb-1 flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-zinc-400">
                  <Wallet className="h-3.5 w-3.5" />
                  Application Fee
                </dt>
                <dd className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
                  {job.application_fee || "Check official notice"}
                </dd>
              </div>

              <div className="rounded-xl border border-stone-200/70 bg-stone-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/40">
                <dt className="mb-1 flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-zinc-400">
                  <CalendarClock className="h-3.5 w-3.5" />
                  Exam Date
                </dt>
                <dd className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
                  {formatIndianDate(job.exam_date) || "TBA"}
                </dd>
              </div>
            </dl>
          </section>

          {/* Disclaimer */}
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/70 p-3.5 text-xs leading-relaxed text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <p>
              <strong>Independent Information Notice:</strong> ShikharSetu is a
              private Uttarakhand portal, not a government website. Always verify
              final dates, fees, reservations, and eligibility rules directly in
              the official notification PDF before applying.
            </p>
          </div>
        </article>

        {/* Personal Tracker + Form Resizer Link Card */}
        <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
          <div className="space-y-5 md:col-span-2">
            <JobApplicationTracker
              slug={slug}
              organization={job.organization}
              updateType={job.update_type}
            />
            <PushAlertsCard compact />
          </div>

          <Link
            href="/jobs/tools?tab=resizer"
            className="group flex flex-col justify-between rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm transition-colors hover:border-amber-400 dark:border-zinc-800/80 dark:bg-zinc-900 dark:hover:border-amber-600"
          >
            <div>
              <span className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400">
                <ImageDown className="h-5 w-5" />
              </span>
              <h3 className="font-serif text-base font-bold text-stone-900 dark:text-zinc-50">
                Prepare Form Files
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-stone-600 dark:text-zinc-400">
                Resize passport photo &amp; signature to exact UKPSC/UKSSSC KB
                limits right in your browser.
              </p>
            </div>
            <span className="mt-4 text-xs font-semibold text-amber-700 group-hover:underline dark:text-amber-400">
              Open Photo &amp; Signature Resizer →
            </span>
          </Link>
        </div>

        {/* Related Open Jobs */}
        {relatedJobs.length > 0 && (
          <section className="mt-8" aria-label="Related job updates">
            <h2 className="mb-4 font-serif text-lg font-bold text-stone-900 dark:text-zinc-50">
              Related Open Updates
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {relatedJobs.map((rel) => {
                const relHref = getJobHref(rel);
                const relIsInternal = relHref.startsWith("/");
                const relCountdown = getDeadlineCountdown(rel.last_date);
                const content = (
                  <>
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-stone-500 dark:text-zinc-400">
                        {rel.organization}
                      </span>
                      <span className="rounded-full bg-stone-100 px-2 py-0.5 font-medium text-stone-600 dark:bg-zinc-800 dark:text-zinc-300">
                        {relCountdown.badgeText}
                      </span>
                    </div>
                    <h3 className="line-clamp-2 font-serif text-sm font-bold text-stone-900 group-hover:text-amber-700 dark:text-zinc-100 dark:group-hover:text-amber-400">
                      {rel.title}
                    </h3>
                    <p className="mt-2 text-xs text-stone-500 dark:text-zinc-400">
                      {rel.update_type}
                      {rel.vacancies ? ` · ${rel.vacancies}` : ""}
                    </p>
                  </>
                );

                return relIsInternal ? (
                  <Link
                    key={rel.id}
                    href={relHref}
                    className="group flex flex-col justify-between rounded-xl border border-stone-200/80 bg-white p-4 transition-colors hover:border-stone-300 dark:border-zinc-800/80 dark:bg-zinc-900 dark:hover:border-zinc-700"
                  >
                    {content}
                  </Link>
                ) : (
                  <a
                    key={rel.id}
                    href={relHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex flex-col justify-between rounded-xl border border-stone-200/80 bg-white p-4 transition-colors hover:border-stone-300 dark:border-zinc-800/80 dark:bg-zinc-900 dark:hover:border-zinc-700"
                  >
                    {content}
                  </a>
                );
              })}
            </div>
          </section>
        )}
      </main>

      <footer className="mt-14 border-t border-stone-200/80 py-8 text-center text-xs text-stone-500 dark:border-zinc-800/80 dark:text-zinc-500">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          ShikharSetu (शिखरसेतु) · Independent Uttarakhand job alerts &amp; exam
          tracker. Always verify final dates and eligibility on official portals.
        </div>
      </footer>
    </div>
  );
}
