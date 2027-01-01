import type { Metadata } from "next";
import {
  Activity,
  ArrowRight,
  Bell,
  Briefcase,
  Clock,
  FileEdit,
  Mail,
  Megaphone,
  Newspaper,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";

import { AdminSyncCard } from "@/components/AdminSyncCard";

import { requireAdminOrRedirect } from "@/lib/admin-auth";
import { getAdminHealthSummary } from "@/lib/admin-health";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin Overview",
  robots: {
    index: false,
    follow: false,
  },
};

function formatIst(iso: string | null): string {
  if (!iso) return "Never";
  try {
    return new Date(iso).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "medium",
      timeStyle: "short",
    }) + " IST";
  } catch {
    return "Unknown";
  }
}

export default async function AdminOverviewPage() {
  await requireAdminOrRedirect("/admin");
  const summary = await getAdminHealthSummary();

  const stateBadge =
    summary.overallState === "Operational"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300"
      : summary.overallState === "Degraded" || summary.overallState === "Stale"
      ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/60 dark:text-amber-300"
      : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-bold text-stone-900 dark:text-zinc-100">
            Operations Overview
          </h1>
          <p className="mt-1 text-sm text-stone-600 dark:text-zinc-400">
            Private portal for ShikharSetu pipeline health and owner tools.
          </p>
        </div>
        {summary.previewMode && (
          <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-300">
            Preview Mode
          </span>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <div className="rounded-2xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between text-xs font-medium text-stone-500 dark:text-zinc-400">
            <span>System State</span>
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div className="mt-3">
            <span
              className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${stateBadge}`}
            >
              {summary.overallState}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between text-xs font-medium text-stone-500 dark:text-zinc-400">
            <span>Last Synced</span>
            <Clock className="h-4 w-4" />
          </div>
          <p className="mt-3 text-sm font-semibold text-stone-900 dark:text-zinc-100">
            {formatIst(summary.lastSyncedAt)}
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between text-xs font-medium text-stone-500 dark:text-zinc-400">
            <span>Active Articles</span>
            <Newspaper className="h-4 w-4" />
          </div>
          <p className="mt-3 text-2xl font-bold text-stone-900 dark:text-zinc-100">
            {summary.activeArticlesCount}
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between text-xs font-medium text-stone-500 dark:text-zinc-400">
            <span>Active Govt Jobs</span>
            <Briefcase className="h-4 w-4" />
          </div>
          <p className="mt-3 text-2xl font-bold text-stone-900 dark:text-zinc-100">
            {summary.activeJobsCount}
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between text-xs font-medium text-stone-500 dark:text-zinc-400">
            <span>Active Subscribers</span>
            <Mail className="h-4 w-4" />
          </div>
          <p className="mt-3 text-2xl font-bold text-stone-900 dark:text-zinc-100">
            {summary.subscribersSummary.activeTotal}
          </p>
          <p className="mt-1 text-[11px] text-stone-500 dark:text-zinc-400">
            {summary.subscribersSummary.dailyBriefOptIns} brief &middot;{" "}
            {summary.subscribersSummary.govtJobsOptIns} jobs
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between text-xs font-medium text-stone-500 dark:text-zinc-400">
            <span>Active Push Devices</span>
            <Bell className="h-4 w-4" />
          </div>
          <p className="mt-3 text-2xl font-bold text-stone-900 dark:text-zinc-100">
            {summary.activePushDevicesCount}
          </p>
          <p className="mt-1 text-[11px] text-stone-500 dark:text-zinc-400">
            PWA Web Push opt-ins
          </p>
        </div>
      </div>

      <AdminSyncCard />

      <div className="grid gap-4 md:grid-cols-3">
        <Link
          href="/admin/status"
          className="group flex items-center justify-between rounded-2xl border border-stone-200 bg-white p-5 transition-colors hover:border-amber-500 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-amber-500"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-semibold text-stone-900 dark:text-zinc-100">
                Pipeline Health &amp; Status
              </h2>
              <p className="text-xs text-stone-500 dark:text-zinc-400">
                14-day run history, LLM failover breakdown, and service checks.
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-stone-400 transition-transform group-hover:translate-x-1 dark:text-zinc-500" />
        </Link>

        <Link
          href="/admin/banner"
          className="group flex items-center justify-between rounded-2xl border border-stone-200 bg-white p-5 transition-colors hover:border-amber-500 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-amber-500"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
              <Megaphone className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-semibold text-stone-900 dark:text-zinc-100">
                Pinned Breaking Banner
              </h2>
              <p className="text-xs text-stone-500 dark:text-zinc-400">
                Pin bilingual alerts below the navbar with auto-expiry.
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-stone-400 transition-transform group-hover:translate-x-1 dark:text-zinc-500" />
        </Link>

        <Link
          href="/admin/content"
          className="group flex items-center justify-between rounded-2xl border border-stone-200 bg-white p-5 transition-colors hover:border-amber-500 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-amber-500"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-stone-100 text-stone-800 dark:bg-zinc-800 dark:text-zinc-200">
              <FileEdit className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-semibold text-stone-900 dark:text-zinc-100">
                Content Moderation
              </h2>
              <p className="text-xs text-stone-500 dark:text-zinc-400">
                Hide, feature/pin, or quick-edit articles and govt jobs.
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-stone-400 transition-transform group-hover:translate-x-1 dark:text-zinc-500" />
        </Link>
      </div>
    </div>
  );
}
