"use client";

import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { BellRing, CheckCircle2, Mail } from "lucide-react";
import { useTheme } from "next-themes";
import { useRef, useState, type FormEvent } from "react";

import { captureEvent } from "@/lib/analytics";

const TURNSTILE_SITE_KEY =
  (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "").trim();

export function SubscribeCard() {
  const { resolvedTheme } = useTheme();
  const turnstileRef = useRef<TurnstileInstance | null>(null);

  const [email, setEmail] = useState("");
  const [wantsDailyBrief, setWantsDailyBrief] = useState(true);
  const [wantsGovtJobs, setWantsGovtJobs] = useState(true);
  const [token, setToken] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || submitting) return;

    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          wants_daily_brief: wantsDailyBrief,
          wants_govt_jobs: wantsGovtJobs,
          token,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };

      if (!res.ok) {
        setError(data.error || "Unable to subscribe right now. Please try again.");
        return;
      }

      captureEvent("newsletter_subscribed", {
        wants_daily_brief: wantsDailyBrief,
        wants_govt_jobs: wantsGovtJobs,
      });
      setSuccessMsg(
        data.message || "Subscribed! You are all set for Uttarakhand Daily updates."
      );
      setEmail("");
    } catch {
      setError("Network error while subscribing. Please try again.");
    } finally {
      setSubmitting(false);
      setToken("");
      turnstileRef.current?.reset();
    }
  };

  return (
    <section
      aria-label="Email Digest and Govt Job Alerts"
      className="mt-12 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-7"
    >
      <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-lg">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300">
            <BellRing className="h-3.5 w-3.5" />
            Free Morning Digest
          </div>
          <h2 className="mt-3 font-serif text-xl font-bold text-stone-900 dark:text-zinc-100 sm:text-2xl">
            Get Uttarakhand&apos;s 60-Second Brief &amp; Govt Job Alerts
          </h2>
          <p className="mt-1.5 text-sm text-stone-600 dark:text-zinc-400">
            Zero spam. One crisp daily morning email covering top district news
            and verified UKPSC/UKSSSC deadlines. Unsubscribe anytime in one click.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="w-full max-w-md space-y-3.5">
          <div className="relative">
            <Mail
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400 dark:text-zinc-500"
              aria-hidden="true"
            />
            <input
              type="email"
              required
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              aria-label="Email address for alerts"
              className="ph-no-capture w-full rounded-xl border border-stone-200 bg-stone-50 py-2.5 pl-10 pr-3.5 text-sm text-stone-900 placeholder-stone-400 focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder-zinc-500 dark:focus:border-emerald-500 dark:focus:bg-zinc-900"
            />
          </div>

          <div className="flex flex-wrap gap-4 text-xs font-medium text-stone-700 dark:text-zinc-300">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={wantsDailyBrief}
                onChange={(e) => setWantsDailyBrief(e.target.checked)}
                className="h-4 w-4 rounded border-stone-300 text-emerald-700 focus:ring-emerald-600 dark:border-zinc-700 dark:bg-zinc-950"
              />
              Daily 60-Second Brief
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={wantsGovtJobs}
                onChange={(e) => setWantsGovtJobs(e.target.checked)}
                className="h-4 w-4 rounded border-stone-300 text-emerald-700 focus:ring-emerald-600 dark:border-zinc-700 dark:bg-zinc-950"
              />
              New Govt Job Alerts
            </label>
          </div>

          {TURNSTILE_SITE_KEY ? (
            <div className="min-h-[65px]">
              <Turnstile
                ref={turnstileRef}
                siteKey={TURNSTILE_SITE_KEY}
                options={{
                  theme: resolvedTheme === "dark" ? "dark" : "light",
                }}
                onSuccess={(t) => {
                  setToken(t);
                  setError(null);
                }}
                onExpire={() => setToken("")}
                onError={() => {
                  setToken("");
                  setError("Verification widget failed to load. Please refresh.");
                }}
              />
            </div>
          ) : (
            <p className="rounded-lg border border-dashed border-stone-300 bg-stone-50 px-3 py-2 text-xs text-stone-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-400">
              Email alerts signup will be enabled once Cloudflare Turnstile is configured.
            </p>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300"
            >
              {error}
            </p>
          )}

          {successMsg && (
            <p
              role="status"
              className="inline-flex w-full items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {successMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={
              !TURNSTILE_SITE_KEY ||
              !token ||
              submitting ||
              (!wantsDailyBrief && !wantsGovtJobs)
            }
            className="inline-flex w-full items-center justify-center rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-stone-50 transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-600 dark:text-zinc-950 dark:hover:bg-emerald-500"
          >
            {submitting ? "Subscribing..." : "Subscribe Free"}
          </button>
        </form>
      </div>
    </section>
  );
}
