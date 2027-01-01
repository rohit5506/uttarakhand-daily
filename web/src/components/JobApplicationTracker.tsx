"use client";

import { CheckCircle2, Lock } from "lucide-react";
import { useEffect, useState } from "react";

import { captureEvent } from "@/lib/analytics";
import {
  readTrackerMap,
  TRACKER_STATUSES,
  writeTrackerMap,
  type TrackerStatus,
} from "@/lib/jobs-utils";

interface JobApplicationTrackerProps {
  slug: string;
  organization: string;
  updateType: string;
}

const STATUS_STYLES: Record<TrackerStatus, string> = {
  None: "border-stone-200 bg-white text-stone-600 hover:bg-stone-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800",
  Saved:
    "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
  Applied:
    "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
  "Admit Card Out":
    "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
  "Exam Given":
    "border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300",
};

export function JobApplicationTracker({
  slug,
  organization,
  updateType,
}: JobApplicationTrackerProps) {
  const [status, setStatus] = useState<TrackerStatus>("None");
  const [note, setNote] = useState("");
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    const map = readTrackerMap();
    const entry = map[slug];
    if (entry) {
      setStatus(entry.status);
      setNote(entry.note ?? "");
    }
  }, [slug]);

  const persist = (nextStatus: TrackerStatus, nextNote: string) => {
    const map = readTrackerMap();
    if (nextStatus === "None") {
      delete map[slug];
    } else {
      map[slug] = {
        status: nextStatus,
        note: nextNote.slice(0, 200),
        updatedAt: new Date().toISOString(),
      };
    }
    writeTrackerMap(map);
  };

  const handleStatusChange = (nextStatus: TrackerStatus) => {
    setStatus(nextStatus);
    persist(nextStatus, note);
    captureEvent("job_tracker_status_changed", {
      status: nextStatus,
      organization,
      update_type: updateType,
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  const handleNoteChange = (nextNote: string) => {
    setNote(nextNote);
    if (status !== "None") {
      persist(status, nextNote);
    }
  };

  return (
    <section
      aria-label="Personal application tracker"
      className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm dark:border-zinc-800/80 dark:bg-zinc-900"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-serif text-lg font-bold text-stone-900 dark:text-zinc-50">
            My Application Tracker
          </h2>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-stone-500 dark:text-zinc-400">
            <Lock className="h-3 w-3 shrink-0" />
            Stored privately on this device only — never uploaded.
          </p>
        </div>
        {savedNotice && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            <CheckCircle2 className="h-3 w-3" />
            Saved
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {TRACKER_STATUSES.map((item) => {
          const active = status === item;
          return (
            <button
              key={item}
              type="button"
              onClick={() => handleStatusChange(item)}
              aria-pressed={active}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all ${
                active
                  ? `${STATUS_STYLES[item]} ring-2 ring-zinc-900/15 dark:ring-amber-400/30`
                  : "border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-400 dark:hover:bg-zinc-800"
              }`}
            >
              {item}
            </button>
          );
        })}
      </div>

      {status !== "None" && (
        <div className="mt-4">
          <label
            htmlFor="tracker-note"
            className="mb-1 block text-xs font-medium text-stone-600 dark:text-zinc-400"
          >
            Personal note (optional — e.g., exam center or application reminder)
          </label>
          <input
            id="tracker-note"
            type="text"
            maxLength={200}
            value={note}
            onChange={(e) => handleNoteChange(e.target.value)}
            placeholder="Saved locally in your browser only..."
            className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />
        </div>
      )}
    </section>
  );
}
