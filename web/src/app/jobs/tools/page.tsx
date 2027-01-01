import { ArrowLeft, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { BreakingBanner } from "@/components/BreakingBanner";
import { Navbar } from "@/components/Navbar";
import { JobsToolsShell } from "@/components/tools/JobsToolsShell";
import { getSiteBaseUrl } from "@/lib/jobs-utils";

const canonicalUrl = `${getSiteBaseUrl()}/jobs/tools`;

export const metadata: Metadata = {
  title: "Candidate Tools: Age Calculator & Photo Resizer | ShikharSetu",
  description:
    "Free, 100% browser-side utilities for Uttarakhand govt exam candidates: exact Gregorian age eligibility calculator and JPG photo/signature KB resizer.",
  alternates: {
    canonical: canonicalUrl,
  },
  openGraph: {
    title: "Candidate Tools: Age Calculator & Photo Resizer | ShikharSetu",
    description:
      "Calculate exact exam age eligibility and resize passport photos or signatures privately in your browser.",
    url: canonicalUrl,
    type: "website",
    siteName: "ShikharSetu",
  },
};

export default function JobsToolsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-stone-50 text-stone-900 dark:bg-zinc-950 dark:text-zinc-100">
      <Navbar />
      <BreakingBanner />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <Link
          href="/jobs"
          className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Uttarakhand Jobs
        </Link>

        <header className="mb-6 space-y-3">
          <h1 className="font-serif text-2xl font-bold tracking-tight text-stone-900 dark:text-zinc-50 sm:text-3xl">
            Candidate Tools
          </h1>
          <p className="max-w-2xl text-sm text-stone-600 dark:text-zinc-400">
            Zero-cost exam preparation utilities for UKPSC, UKSSSC, Police, and
            state recruitment forms.
          </p>

          <div className="inline-flex items-start gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/35 dark:text-emerald-200">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            <span>
              Everything runs privately inside your browser — your birth date,
              photos, and signatures are never uploaded to any server.
            </span>
          </div>
        </header>

        <Suspense
          fallback={
            <div className="h-64 animate-pulse rounded-2xl border border-stone-200 bg-white dark:border-zinc-800 dark:bg-zinc-900" />
          }
        >
          <JobsToolsShell />
        </Suspense>
      </main>

      <footer className="mt-14 border-t border-stone-200/80 py-8 text-center text-xs text-stone-500 dark:border-zinc-800/80 dark:text-zinc-500">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          ShikharSetu (शिखरसेतु) · Private, browser-only utilities. Always verify
          final eligibility, dimensions, and KB limits in your official notice.
        </div>
      </footer>
    </div>
  );
}
