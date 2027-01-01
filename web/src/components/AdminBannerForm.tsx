"use client";

import { AlertTriangle, CheckCircle2, Info, Save, Siren } from "lucide-react";
import { useState, type FormEvent } from "react";

import type { BannerSeverity, BreakingBannerConfig } from "@/lib/breaking-banner";

interface AdminBannerFormProps {
  initial: BreakingBannerConfig;
}

const EXPIRY_OPTIONS = [
  { label: "Never expire", hours: 0 },
  { label: "6 hours", hours: 6 },
  { label: "12 hours", hours: 12 },
  { label: "24 hours", hours: 24 },
  { label: "48 hours", hours: 48 },
];

export function AdminBannerForm({ initial }: AdminBannerFormProps) {
  const [enabled, setEnabled] = useState(initial.enabled);
  const [messageEn, setMessageEn] = useState(initial.message_en);
  const [messageHi, setMessageHi] = useState(initial.message_hi);
  const [linkUrl, setLinkUrl] = useState(initial.link_url);
  const [severity, setSeverity] = useState<BannerSeverity>(initial.severity);
  const [expiryHours, setExpiryHours] = useState<number>(0);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);

    const expiresAt =
      expiryHours > 0
        ? new Date(Date.now() + expiryHours * 3600 * 1000).toISOString()
        : initial.expires_at;

    try {
      const res = await fetch("/api/admin/banner", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled,
          message_en: messageEn,
          message_hi: messageHi,
          link_url: linkUrl,
          severity,
          expires_at: expiryHours === 0 ? null : expiresAt,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };

      if (!res.ok) {
        setStatusMsg({
          type: "error",
          text: data.error || "Failed to save banner.",
        });
        return;
      }

      setStatusMsg({
        type: "success",
        text: "Breaking banner updated and public cache revalidated.",
      });
    } catch {
      setStatusMsg({
        type: "error",
        text: "Network error while saving banner.",
      });
    } finally {
      setSaving(false);
    }
  };

  const previewClass =
    severity === "urgent"
      ? "border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-100"
      : severity === "warning"
      ? "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-100"
      : "border-teal-200 bg-teal-50 text-teal-950 dark:border-teal-900/60 dark:bg-teal-950/50 dark:text-teal-100";

  const PreviewIcon =
    severity === "urgent"
      ? Siren
      : severity === "warning"
      ? AlertTriangle
      : Info;

  return (
    <div className="space-y-6">
      {/* Live Preview */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-zinc-400">
          Live Preview ({enabled ? "Enabled" : "Disabled"})
        </p>
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-sm font-medium ${previewClass}`}
        >
          <div className="flex items-center gap-2">
            <PreviewIcon className="h-4 w-4 shrink-0" />
            <span>
              {messageEn || messageHi || "Your breaking banner message will appear here."}
            </span>
          </div>
          {linkUrl && (
            <span className="shrink-0 text-xs font-semibold underline">
              Read more →
            </span>
          )}
        </div>
      </div>

      {/* Form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900"
      >
        <label className="inline-flex cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="h-4 w-4 rounded border-stone-300 text-amber-600 focus:ring-amber-500 dark:border-zinc-700"
          />
          <span className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
            Enable Breaking Banner on Public Site
          </span>
        </label>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-stone-700 dark:text-zinc-300">
            English Message
          </label>
          <input
            type="text"
            maxLength={240}
            value={messageEn}
            onChange={(e) => setMessageEn(e.target.value)}
            placeholder="e.g., IMD issues Orange Alert for Nainital & Chamoli for next 24h"
            className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 focus:border-amber-500 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-stone-700 dark:text-zinc-300">
            Hindi Message (हिंदी)
          </label>
          <input
            type="text"
            maxLength={240}
            value={messageHi}
            onChange={(e) => setMessageHi(e.target.value)}
            placeholder="e.g., नैनीताल और चमोली में अगले 24 घंटों के लिए ऑरेंज अलर्ट जारी"
            className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 focus:border-amber-500 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-stone-700 dark:text-zinc-300">
              Optional Link URL (`/` or `https://`)
            </label>
            <input
              type="text"
              maxLength={500}
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="/jobs or https://..."
              className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 focus:border-amber-500 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-stone-700 dark:text-zinc-300">
              Severity
            </label>
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value as BannerSeverity)}
              className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 focus:border-amber-500 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            >
              <option value="info">Info (Teal / Slate)</option>
              <option value="warning">Warning (Amber)</option>
              <option value="urgent">Urgent (Crimson)</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-stone-700 dark:text-zinc-300">
              Auto-Expiry
            </label>
            <select
              value={expiryHours}
              onChange={(e) => setExpiryHours(Number(e.target.value))}
              className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 focus:border-amber-500 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            >
              {EXPIRY_OPTIONS.map((opt) => (
                <option key={opt.hours} value={opt.hours}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {statusMsg && (
          <p
            role={statusMsg.type === "error" ? "alert" : "status"}
            className={`inline-flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
              statusMsg.type === "error"
                ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300"
                : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300"
            }`}
          >
            {statusMsg.type === "success" && (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            {statusMsg.text}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-stone-50 transition-colors hover:bg-zinc-800 disabled:opacity-60 dark:bg-amber-500 dark:text-zinc-950 dark:hover:bg-amber-400"
        >
          <Save className="h-4 w-4" />
          {saving ? "Saving..." : "Save Banner"}
        </button>
      </form>
    </div>
  );
}
