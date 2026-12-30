import type { Metadata } from "next";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Server,
  XCircle,
} from "lucide-react";

import { requireAdminOrRedirect } from "@/lib/admin-auth";
import { getAdminHealthSummary, type AdminHealthSummary } from "@/lib/admin-health";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pipeline Status | Uttarakhand Daily Admin",
  robots: {
    index: false,
    follow: false,
  },
};

function formatIstDateTime(iso: string | null): string {
  if (!iso) return "Never";
  try {
    return (
      new Date(iso).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }) + " IST"
    );
  } catch {
    return "Unknown";
  }
}

function formatRelative(iso: string | null): string {
  if (!iso) return "No runs recorded";
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function bannerStyle(state: AdminHealthSummary["overallState"]) {
  switch (state) {
    case "Operational":
      return {
        wrap: "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200",
        Icon: CheckCircle2,
      };
    case "Degraded":
    case "Stale":
      return {
        wrap: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200",
        Icon: AlertTriangle,
      };
    default:
      return {
        wrap: "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200",
        Icon: XCircle,
      };
  }
}

function runStatusPill(status: "success" | "partial" | "failed") {
  if (status === "success") {
    return "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300";
  }
  if (status === "partial") {
    return "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/60 dark:text-amber-300";
  }
  return "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300";
}

export default async function AdminStatusPage() {
  await requireAdminOrRedirect("/admin/status");
  const summary = await getAdminHealthSummary();
  const banner = bannerStyle(summary.overallState);
  const BannerIcon = banner.Icon;

  const serviceTiles = [
    { name: "Supabase DB", icon: Database, ...summary.services.supabase },
    { name: "Upstash Redis", icon: Server, ...summary.services.redis },
    { name: "Daily Pipeline", icon: Cpu, ...summary.services.pipeline },
    { name: "Telegram Alerts", icon: Bell, ...summary.services.telegram },
  ];

  const barColors: Record<string, string> = {
    Gemini: "bg-emerald-600 dark:bg-emerald-500",
    "NVIDIA NIM": "bg-teal-600 dark:bg-teal-400",
    Groq: "bg-sky-600 dark:bg-sky-400",
    "Keyword Fallback": "bg-amber-500 dark:bg-amber-400",
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-bold text-stone-900 dark:text-zinc-100">
            Pipeline Health &amp; Status
          </h1>
          <p className="mt-1 text-sm text-stone-600 dark:text-zinc-400">
            Last 14 ingestion runs, LLM failover distribution, and core services.
          </p>
        </div>
        {summary.previewMode && (
          <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-300">
            Preview Mode
          </span>
        )}
      </div>

      {/* Status Banner */}
      <div
        className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5 ${banner.wrap}`}
      >
        <div className="flex items-center gap-3">
          <BannerIcon className="h-6 w-6 shrink-0" />
          <div>
            <p className="text-base font-bold">
              System Status: {summary.overallState}
            </p>
            <p className="text-xs opacity-90">
              {summary.activeArticlesCount} active news articles &middot;{" "}
              {summary.activeJobsCount} govt jobs indexed
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs font-medium">
          <Clock className="h-4 w-4" />
          <span>
            Last Synced: {formatIstDateTime(summary.lastSyncedAt)} (
            {formatRelative(summary.lastSyncedAt)})
          </span>
        </div>
      </div>

      {/* Service Tiles */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {serviceTiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <div
              key={tile.name}
              className="rounded-2xl border border-stone-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
            >
              <div className="flex items-center justify-between text-xs font-medium text-stone-500 dark:text-zinc-400">
                <span>{tile.name}</span>
                <Icon className="h-4 w-4" />
              </div>
              <div className="mt-3 flex items-center gap-2">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    tile.ok
                      ? "bg-emerald-500"
                      : "bg-amber-500"
                  }`}
                />
                <span className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
                  {tile.label}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* AI Provider Breakdown */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="font-serif text-lg font-bold text-stone-900 dark:text-zinc-100">
          AI Provider Usage (Last 14 Runs)
        </h2>
        <div className="mt-4 space-y-3">
          {summary.llmBreakdown.map((item) => (
            <div key={item.provider}>
              <div className="mb-1 flex items-center justify-between text-xs font-medium">
                <span className="text-stone-700 dark:text-zinc-300">
                  {item.provider}
                </span>
                <span className="text-stone-500 dark:text-zinc-400">
                  {item.count} batches ({item.percent}%)
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-zinc-800">
                <div
                  className={`h-full rounded-full transition-all ${
                    barColors[item.provider] || "bg-emerald-600"
                  }`}
                  style={{ width: `${item.percent}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 14-Day Run History */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="font-serif text-lg font-bold text-stone-900 dark:text-zinc-100">
          Recent Pipeline Runs
        </h2>

        {summary.runs.length === 0 ? (
          <p className="mt-4 text-sm text-stone-500 dark:text-zinc-400">
            No pipeline runs logged yet.
          </p>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-stone-200 text-stone-500 dark:border-zinc-800 dark:text-zinc-400">
                    <th className="py-2.5 pr-4 font-semibold">Date (IST)</th>
                    <th className="py-2.5 pr-4 font-semibold">Trigger</th>
                    <th className="py-2.5 pr-4 font-semibold">Duration</th>
                    <th className="py-2.5 pr-4 font-semibold">Status</th>
                    <th className="py-2.5 pr-4 font-semibold">Articles</th>
                    <th className="py-2.5 pr-4 font-semibold">Jobs</th>
                    <th className="py-2.5 pr-4 font-semibold">R2 Uploads</th>
                    <th className="py-2.5 font-semibold">Failed Sources</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-zinc-800/80">
                  {summary.runs.map((run) => (
                    <tr key={run.id} className="text-stone-700 dark:text-zinc-300">
                      <td className="py-3 pr-4 whitespace-nowrap font-medium">
                        {formatIstDateTime(run.started_at)}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        {run.trigger_source}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        {run.duration_seconds !== null ? `${run.duration_seconds}s` : "-"}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase ${runStatusPill(
                            run.status
                          )}`}
                        >
                          {run.status}
                        </span>
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        {run.articles_upserted}/{run.articles_fetched}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        {run.jobs_upserted}/{run.jobs_fetched}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        {run.r2_images_uploaded} img / {run.r2_pdfs_mirrored} pdf
                      </td>
                      <td className="py-3">
                        {run.failed_sources && run.failed_sources.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {run.failed_sources.map((src) => (
                              <span
                                key={src}
                                className="rounded bg-rose-50 px-1.5 py-0.5 text-[11px] text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                              >
                                {src}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-stone-400 dark:text-zinc-600">None</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="mt-4 space-y-3 md:hidden">
              {summary.runs.map((run) => (
                <div
                  key={run.id}
                  className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-xs dark:border-zinc-800 dark:bg-zinc-950"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-stone-900 dark:text-zinc-100">
                      {formatIstDateTime(run.started_at)}
                    </span>
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${runStatusPill(
                        run.status
                      )}`}
                    >
                      {run.status}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5 text-stone-600 dark:text-zinc-400">
                    <span>Trigger: {run.trigger_source}</span>
                    <span>
                      Duration:{" "}
                      {run.duration_seconds !== null ? `${run.duration_seconds}s` : "-"}
                    </span>
                    <span>
                      Articles: {run.articles_upserted}/{run.articles_fetched}
                    </span>
                    <span>
                      Jobs: {run.jobs_upserted}/{run.jobs_fetched}
                    </span>
                  </div>
                  {run.failed_sources && run.failed_sources.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {run.failed_sources.map((src) => (
                        <span
                          key={src}
                          className="rounded bg-rose-50 px-1.5 py-0.5 text-[11px] text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                        >
                          {src}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
