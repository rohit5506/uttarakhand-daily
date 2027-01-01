"use client";

import { Bell, BellOff, BellRing, CheckCircle2, Smartphone } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { captureEvent } from "@/lib/analytics";

const VAPID_PUBLIC_KEY = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "").trim();

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

interface PushAlertsCardProps {
  compact?: boolean;
}

export function PushAlertsCard({ compact = false }: PushAlertsCardProps) {
  const [supported, setSupported] = useState(false);
  const [isIosNonStandalone, setIsIosNonStandalone] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [subscribed, setSubscribed] = useState(false);
  const [wantsNewJobs, setWantsNewJobs] = useState(true);
  const [wantsClosingSoon, setWantsClosingSoon] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [swReg, setSwReg] = useState<ServiceWorkerRegistration | null>(null);

  const syncSubscription = useCallback(
    async (
      sub: PushSubscription,
      newJobs: boolean,
      closingSoon: boolean
    ): Promise<boolean> => {
      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        return false;
      }
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: json.endpoint,
          expirationTime: json.expirationTime ?? null,
          keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
          wants_new_jobs: newJobs,
          wants_closing_soon: closingSoon,
        }),
      });
      return res.ok;
    },
    []
  );

  useEffect(() => {
    if (typeof window === "undefined") return;

    const ua = window.navigator.userAgent || "";
    const isIos =
      /iPad|iPhone|iPod/.test(ua) ||
      (window.navigator.platform === "MacIntel" &&
        window.navigator.maxTouchPoints > 1);
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);

    if (isIos && !isStandalone) {
      setIsIosNonStandalone(true);
      return;
    }

    if (
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window)
    ) {
      setSupported(false);
      return;
    }

    if (!VAPID_PUBLIC_KEY) {
      setSupported(false);
      return;
    }

    setSupported(true);
    setPermission(Notification.permission);

    navigator.serviceWorker
      .register("/sw.js")
      .then(async (reg) => {
        setSwReg(reg);
        const existing = await reg.pushManager.getSubscription();
        if (existing) {
          setSubscribed(true);
          // Silently re-sync last_seen_at to handle endpoint rotation
          void syncSubscription(existing, true, true);
        }
      })
      .catch(() => {
        setSupported(false);
      });
  }, [syncSubscription]);

  const handleEnable = async () => {
    if (!swReg || !VAPID_PUBLIC_KEY) return;
    setBusy(true);
    setMessage(null);
    try {
      // Request permission immediately inside user gesture handler
      const nextPermission =
        Notification.permission === "granted"
          ? "granted"
          : await Notification.requestPermission();
      setPermission(nextPermission);

      if (nextPermission !== "granted") {
        setMessage(
          "Permission was not granted. You can re-enable notifications from your browser's site settings."
        );
        return;
      }

      let sub = await swReg.pushManager.getSubscription();
      if (!sub) {
        sub = await swReg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
        });
      }

      const ok = await syncSubscription(sub, wantsNewJobs, wantsClosingSoon);
      if (ok) {
        setSubscribed(true);
        setMessage("Job alerts enabled on this device.");
        captureEvent("push_alerts_enabled");
      } else {
        setMessage("Could not save alert preference. Please try again.");
      }
    } catch {
      setMessage("Unable to enable browser alerts right now.");
    } finally {
      setBusy(false);
    }
  };

  const handleUpdatePrefs = async () => {
    if (!swReg) return;
    setBusy(true);
    setMessage(null);
    try {
      const sub = await swReg.pushManager.getSubscription();
      if (!sub) {
        setSubscribed(false);
        return;
      }
      const ok = await syncSubscription(sub, wantsNewJobs, wantsClosingSoon);
      setMessage(
        ok ? "Alert preferences updated." : "Failed to update preferences."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    if (!swReg) return;
    setBusy(true);
    setMessage(null);
    try {
      const sub = await swReg.pushManager.getSubscription();
      if (sub) {
        const endpoint = sub.endpoint;
        await fetch("/api/push/unsubscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint }),
        });
        await sub.unsubscribe();
      }
      setSubscribed(false);
      setMessage("Job alerts turned off on this device.");
      captureEvent("push_alerts_disabled");
    } catch {
      setMessage("Could not turn off alerts cleanly.");
    } finally {
      setBusy(false);
    }
  };

  if (isIosNonStandalone) {
    return (
      <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 p-4 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
        <div className="flex items-start gap-2.5">
          <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <p>
            <strong>On iPhone/iPad:</strong> tap{" "}
            <span className="font-semibold">Share → Add to Home Screen</span>{" "}
            first to enable instant job alerts.
          </p>
        </div>
      </div>
    );
  }

  if (!supported) return null;

  return (
    <section
      aria-label="Browser job alert notifications"
      className={`rounded-2xl border border-stone-200/80 bg-white shadow-sm dark:border-zinc-800/80 dark:bg-zinc-900 ${
        compact ? "p-4" : "p-5"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400">
            {subscribed ? (
              <BellRing className="h-4 w-4" />
            ) : (
              <Bell className="h-4 w-4" />
            )}
          </span>
          <div>
            <h3 className="font-serif text-base font-bold text-stone-900 dark:text-zinc-50">
              Instant Browser Job Alerts
            </h3>
            <p className="text-xs text-stone-500 dark:text-zinc-400">
              Free push notifications for urgent Uttarakhand vacancies &amp; deadlines.
            </p>
          </div>
        </div>

        {subscribed && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            <CheckCircle2 className="h-3 w-3" />
            Active
          </span>
        )}
        {!subscribed && permission === "denied" && (
          <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
            Blocked
          </span>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-4 text-xs text-stone-700 dark:text-zinc-300">
        <label className="inline-flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={wantsNewJobs}
            onChange={(e) => setWantsNewJobs(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-amber-500"
          />
          New Govt Jobs
        </label>
        <label className="inline-flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={wantsClosingSoon}
            onChange={(e) => setWantsClosingSoon(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-amber-500"
          />
          Deadlines Closing Soon (≤ 72 hrs)
        </label>
      </div>

      {permission === "denied" && !subscribed && (
        <p className="mt-2.5 text-[11px] text-rose-700 dark:text-rose-300">
          Notifications are blocked in your browser. Click the lock/settings icon
          in the address bar and allow Notifications to enable alerts.
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {!subscribed ? (
          <button
            type="button"
            disabled={busy || permission === "denied"}
            onClick={handleEnable}
            className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900 px-4 py-2 text-xs font-semibold text-stone-50 transition-colors hover:bg-zinc-800 disabled:opacity-50 dark:bg-amber-500 dark:text-zinc-950 dark:hover:bg-amber-400"
          >
            <Bell className="h-3.5 w-3.5" />
            {busy ? "Enabling..." : "Enable Alerts"}
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={handleUpdatePrefs}
              className="rounded-full bg-zinc-900 px-4 py-2 text-xs font-semibold text-stone-50 hover:bg-zinc-800 disabled:opacity-50 dark:bg-amber-500 dark:text-zinc-950 dark:hover:bg-amber-400"
            >
              Save Preferences
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleDisable}
              className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <BellOff className="h-3.5 w-3.5" />
              Turn Off Alerts
            </button>
          </>
        )}
      </div>

      {message && (
        <p className="mt-2.5 text-xs font-medium text-stone-600 dark:text-zinc-300">
          {message}
        </p>
      )}
    </section>
  );
}
