"use client";

import { ExternalLink, Play, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

type SyncMode = "full" | "jobs_only" | "dry_run";

interface WorkflowRun {
  id: number;
  status: string;
  conclusion: string | null;
  created_at: string;
  html_url: string;
}

export function AdminSyncCard() {
  const [mode, setMode] = useState<SyncMode>("full");
  const [triggering, setTriggering] = useState(false);
  const [loadingRuns, setLoadingRuns] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [runs, setRuns] = useState<WorkflowRun[]>([]);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const fetchRuns = useCallback(async () => {
    setLoadingRuns(true);
    try {
      const res = await fetch("/api/admin/sync", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        configured?: boolean;
        runs?: WorkflowRun[];
      };
      setConfigured(data.configured !== false);
      setRuns(data.runs || []);
    } catch {
      // Ignore transient refresh errors
    } finally {
      setLoadingRuns(false);
    }
  }, []);

  useEffect(() => {
    fetchRuns();
  }, [fetchRuns]);

  const handleRunSync = async () => {
    setTriggering(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        mode?: string;
        error?: string;
      };

      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data.error || "Unable to trigger workflow sync.",
        });
        return;
      }

      setFeedback({
        type: "success",
        text: `Workflow dispatched (${mode}). It may take a few seconds to appear below.`,
      });
      setTimeout(() => {
        fetchRuns();
      }, 2500);
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while triggering sync.",
      });
    } finally {
      setTriggering(false);
    }
  };

  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-serif text-lg font-bold text-stone-900 dark:text-zinc-100">
            Run Ingestion Sync Now
          </h2>
          <p className="mt-1 text-xs text-stone-500 dark:text-zinc-400">
            Manually dispatch GitHub Actions (`daily-ingest.yml`) with a 120-second cooldown.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as SyncMode)}
            aria-label="Sync mode"
            className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-semibold text-stone-800 focus:border-amber-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
          >
            <option value="full">Full Sync</option>
            <option value="jobs_only">Jobs Only</option>
            <option value="dry_run">Dry Run</option>
          </select>

          <button
            type="button"
            onClick={handleRunSync}
            disabled={triggering || !configured}
            className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-semibold text-stone-50 transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-amber-500 dark:text-zinc-950 dark:hover:bg-amber-400"
          >
            <Play className="h-3.5 w-3.5" />
            {triggering ? "Dispatching..." : "Run Sync Now"}
          </button>
        </div>
      </div>

      {!configured && (
        <p className="mt-3 rounded-xl border border-dashed border-stone-300 bg-stone-50 px-3 py-2 text-xs text-stone-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-400">
          Set `GITHUB_PAT_ACTIONS`, `GITHUB_REPO_OWNER`, and `GITHUB_REPO_NAME` in Vercel / `web/.env.local` to enable manual dispatch.
        </p>
      )}

      {feedback && (
        <p
          role={feedback.type === "error" ? "alert" : "status"}
          className={`mt-3 rounded-xl border px-3 py-2 text-xs font-medium ${
            feedback.type === "error"
              ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300"
              : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300"
          }`}
        >
          {feedback.text}
        </p>
      )}

      <div className="mt-4 border-t border-stone-100 pt-4 dark:border-zinc-800">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-stone-600 dark:text-zinc-400">
            Latest GitHub Actions Runs
          </span>
          <button
            type="button"
            onClick={fetchRuns}
            disabled={loadingRuns}
            className="inline-flex items-center gap-1 text-xs font-medium text-stone-500 hover:text-stone-800 dark:text-zinc-400 dark:hover:text-zinc-200"
          >
            <RefreshCw className={`h-3 w-3 ${loadingRuns ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {runs.length === 0 ? (
          <p className="text-xs text-stone-400 dark:text-zinc-500">
            No recent runs loaded.
          </p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-3">
            {runs.map((run) => {
              const badgeClass =
                run.conclusion === "success"
                  ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : run.status !== "completed"
                  ? "bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                  : "bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300";

              return (
                <a
                  key={run.id}
                  href={run.html_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs transition-colors hover:border-amber-500 dark:border-zinc-800 dark:bg-zinc-950"
                >
                  <div className="min-w-0">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${badgeClass}`}
                    >
                      {run.conclusion || run.status}
                    </span>
                    <p className="mt-1 truncate text-[11px] text-stone-500 dark:text-zinc-400">
                      {new Date(run.created_at).toLocaleString("en-IN", {
                        timeZone: "Asia/Kolkata",
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}{" "}
                      IST
                    </p>
                  </div>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-stone-400" />
                </a>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
