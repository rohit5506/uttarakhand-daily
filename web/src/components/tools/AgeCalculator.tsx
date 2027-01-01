"use client";

import {
  AlertCircle,
  ArrowLeft,
  Calculator,
  Calendar,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";

import {
  calculateExamAge,
  formatBreakdown,
  formatDisplayDate,
} from "@/lib/age-calc";
import { captureEvent } from "@/lib/analytics";
import { getTodayIstIso } from "@/lib/jobs-utils";

type RelaxationPreset = "general" | "obc" | "sc_st" | "custom";

const RELAXATION_YEARS: Record<Exclude<RelaxationPreset, "custom">, number> = {
  general: 0,
  obc: 3,
  sc_st: 5,
};

function sanitizePositiveIntParam(raw: string | null): string {
  if (!raw) return "";
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 0 || num > 100) return "";
  return String(num);
}

function sanitizeDateParam(raw: string | null): string {
  if (!raw) return "";
  return /^\d{4}-\d{2}-\d{2}$/.test(raw.trim()) ? raw.trim() : "";
}

export function AgeCalculator() {
  const searchParams = useSearchParams();
  const jobSlug = searchParams.get("job")?.trim() || "";
  const prefillCutoff = sanitizeDateParam(searchParams.get("cutoff"));
  const prefillMin = sanitizePositiveIntParam(searchParams.get("min"));
  const prefillMax = sanitizePositiveIntParam(searchParams.get("max"));

  const [dob, setDob] = useState("");
  const [cutoffDate, setCutoffDate] = useState(
    () => prefillCutoff || getTodayIstIso()
  );
  const [minAge, setMinAge] = useState(prefillMin);
  const [maxAge, setMaxAge] = useState(prefillMax);
  const [relaxationPreset, setRelaxationPreset] =
    useState<RelaxationPreset>("general");
  const [customRelaxation, setCustomRelaxation] = useState("0");
  const [submitted, setSubmitted] = useState(false);

  const trackedOnce = useRef(false);

  const relaxationYears =
    relaxationPreset === "custom"
      ? Math.max(0, Math.min(25, Number(customRelaxation) || 0))
      : RELAXATION_YEARS[relaxationPreset];

  const result = useMemo(() => {
    if (!dob || !cutoffDate) return null;
    const minNum = minAge.trim() ? Number(minAge) : null;
    const maxNum = maxAge.trim() ? Number(maxAge) : null;
    return calculateExamAge({
      dob,
      cutoffDate,
      minAge: minNum,
      maxAge: maxNum,
      relaxationYears,
    });
  }, [dob, cutoffDate, minAge, maxAge, relaxationYears]);

  const handleCalculateClick = () => {
    setSubmitted(true);
    if (dob && cutoffDate && !trackedOnce.current) {
      trackedOnce.current = true;
      // Privacy-safe: never send DOB, age, or category
      captureEvent("age_calculator_used");
    }
  };

  return (
    <div className="space-y-6">
      {jobSlug && (
        <Link
          href={`/jobs/${encodeURIComponent(jobSlug)}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 hover:underline dark:text-amber-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Job Notice
        </Link>
      )}

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {/* Form Card */}
        <section className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm dark:border-zinc-800/80 dark:bg-zinc-900 sm:p-6">
          <div className="mb-4 flex items-center gap-2">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400">
              <Calculator className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-serif text-lg font-bold text-stone-900 dark:text-zinc-50">
                Enter Dates &amp; Limits
              </h2>
              <p className="text-xs text-stone-500 dark:text-zinc-400">
                Exact Gregorian calendar calculation
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="age-dob"
                  className="mb-1 block text-xs font-semibold text-stone-700 dark:text-zinc-300"
                >
                  Date of Birth <span className="text-rose-600">*</span>
                </label>
                <input
                  id="age-dob"
                  type="date"
                  value={dob}
                  onChange={(e) => {
                    setDob(e.target.value);
                    setSubmitted(true);
                  }}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-sm text-stone-900 focus:border-amber-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>

              <div>
                <label
                  htmlFor="age-cutoff"
                  className="mb-1 block text-xs font-semibold text-stone-700 dark:text-zinc-300"
                >
                  Cut-Off Date <span className="text-rose-600">*</span>
                </label>
                <input
                  id="age-cutoff"
                  type="date"
                  value={cutoffDate}
                  onChange={(e) => setCutoffDate(e.target.value)}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-sm text-stone-900 focus:border-amber-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="age-min"
                  className="mb-1 block text-xs font-semibold text-stone-700 dark:text-zinc-300"
                >
                  Minimum Age (Optional)
                </label>
                <input
                  id="age-min"
                  type="number"
                  min={0}
                  max={80}
                  placeholder="e.g. 18"
                  value={minAge}
                  onChange={(e) => setMinAge(e.target.value)}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </div>

              <div>
                <label
                  htmlFor="age-max"
                  className="mb-1 block text-xs font-semibold text-stone-700 dark:text-zinc-300"
                >
                  Maximum Age (Optional)
                </label>
                <input
                  id="age-max"
                  type="number"
                  min={0}
                  max={80}
                  placeholder="e.g. 42"
                  value={maxAge}
                  onChange={(e) => setMaxAge(e.target.value)}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="age-relaxation"
                className="mb-1 block text-xs font-semibold text-stone-700 dark:text-zinc-300"
              >
                Indicative Category Relaxation (Optional)
              </label>
              <select
                id="age-relaxation"
                value={relaxationPreset}
                onChange={(e) =>
                  setRelaxationPreset(e.target.value as RelaxationPreset)
                }
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-sm text-stone-900 focus:border-amber-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              >
                <option value="general">General (+0 years)</option>
                <option value="obc">OBC (Non-Creamy) (+3 years)</option>
                <option value="sc_st">SC / ST (+5 years)</option>
                <option value="custom">Custom years…</option>
              </select>
              {relaxationPreset === "custom" && (
                <div className="mt-2">
                  <label
                    htmlFor="age-custom-relax"
                    className="mb-1 block text-[11px] font-medium text-stone-600 dark:text-zinc-400"
                  >
                    Custom relaxation years (0–25)
                  </label>
                  <input
                    id="age-custom-relax"
                    type="number"
                    min={0}
                    max={25}
                    value={customRelaxation}
                    onChange={(e) => setCustomRelaxation(e.target.value)}
                    className="w-32 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 focus:border-amber-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
              )}
              <p className="mt-1.5 text-[11px] leading-relaxed text-stone-500 dark:text-zinc-400">
                Common reference only — confirm exact relaxation, domicile, and
                sub-category rules in the official PDF.
              </p>
            </div>

            <button
              type="button"
              onClick={handleCalculateClick}
              disabled={!dob || !cutoffDate}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-stone-50 transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-amber-500 dark:text-zinc-950 dark:hover:bg-amber-400"
            >
              <Calculator className="h-4 w-4" />
              Calculate Eligibility
            </button>
          </div>
        </section>

        {/* Result Card */}
        <section
          aria-live="polite"
          className="flex flex-col justify-between rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm dark:border-zinc-800/80 dark:bg-zinc-900 sm:p-6"
        >
          {!dob ? (
            <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
              <Calendar className="mb-3 h-10 w-10 text-stone-300 dark:text-zinc-600" />
              <h3 className="font-serif text-base font-bold text-stone-800 dark:text-zinc-200">
                Enter your Date of Birth
              </h3>
              <p className="mt-1 max-w-xs text-xs text-stone-500 dark:text-zinc-400">
                Your exact age on the cut-off date and eligible DOB window will
                appear here instantly.
              </p>
            </div>
          ) : result && !result.valid ? (
            <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50/80 p-4 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="font-semibold">Invalid Date Range</p>
                <p className="mt-0.5 text-xs">{result.error}</p>
              </div>
            </div>
          ) : result && result.valid ? (
            <div className="space-y-5">
              {/* Age Readout */}
              <div className="rounded-xl border border-stone-200/70 bg-stone-50/80 p-4 dark:border-zinc-800 dark:bg-zinc-950/50">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-stone-500 dark:text-zinc-400">
                  Exact Age on {formatDisplayDate(cutoffDate)}
                </p>
                <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-white p-2.5 shadow-sm dark:bg-zinc-900">
                    <div className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">
                      {result.age.years}
                    </div>
                    <div className="text-[11px] font-medium text-stone-500 dark:text-zinc-400">
                      Years
                    </div>
                  </div>
                  <div className="rounded-lg bg-white p-2.5 shadow-sm dark:bg-zinc-900">
                    <div className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">
                      {result.age.months}
                    </div>
                    <div className="text-[11px] font-medium text-stone-500 dark:text-zinc-400">
                      Months
                    </div>
                  </div>
                  <div className="rounded-lg bg-white p-2.5 shadow-sm dark:bg-zinc-900">
                    <div className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">
                      {result.age.days}
                    </div>
                    <div className="text-[11px] font-medium text-stone-500 dark:text-zinc-400">
                      Days
                    </div>
                  </div>
                </div>
              </div>

              {/* Eligibility Status */}
              {result.status === "eligible" && (
                <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 dark:border-emerald-800/80 dark:bg-emerald-950/40">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <div className="text-sm text-emerald-900 dark:text-emerald-100">
                    <p className="font-bold">Eligible by Age</p>
                    <p className="mt-0.5 text-xs text-emerald-800 dark:text-emerald-300">
                      You meet the specified age limit
                      {result.effectiveMaxAge !== null
                        ? ` (effective max: ${result.effectiveMaxAge} years)`
                        : ""}
                      .
                    </p>
                  </div>
                </div>
              )}

              {result.status === "underage" && (
                <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-4 dark:border-amber-800/80 dark:bg-amber-950/40">
                  <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" />
                  <div className="text-sm text-amber-900 dark:text-amber-100">
                    <p className="font-bold">Underage</p>
                    {result.difference && (
                      <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-300">
                        Short by {formatBreakdown(result.difference)} for the
                        minimum age of {minAge} years.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {result.status === "overage" && (
                <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50/80 p-4 dark:border-rose-900/70 dark:bg-rose-950/40">
                  <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-700 dark:text-rose-400" />
                  <div className="text-sm text-rose-900 dark:text-rose-100">
                    <p className="font-bold">Overage</p>
                    {result.difference && (
                      <p className="mt-0.5 text-xs text-rose-800 dark:text-rose-300">
                        Exceeds effective maximum age ({result.effectiveMaxAge}{" "}
                        years) by {formatBreakdown(result.difference)}.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {result.status === "no_limit" && submitted && (
                <p className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs text-stone-600 dark:border-zinc-800 dark:bg-zinc-950/40 dark:text-zinc-400">
                  Add Minimum or Maximum age limits to check eligibility and see
                  the eligible Date of Birth window.
                </p>
              )}

              {/* Eligible DOB Window */}
              {(result.eligibleDobStart || result.eligibleDobEnd) && (
                <div className="rounded-xl border border-stone-200/70 bg-stone-50/60 p-3.5 text-xs dark:border-zinc-800 dark:bg-zinc-950/40">
                  <p className="font-semibold text-stone-700 dark:text-zinc-300">
                    Eligible Date of Birth Window
                  </p>
                  <p className="mt-1 text-stone-600 dark:text-zinc-400">
                    {result.eligibleDobStart && result.eligibleDobEnd ? (
                      <>
                        Born between{" "}
                        <strong className="text-stone-900 dark:text-zinc-100">
                          {formatDisplayDate(result.eligibleDobStart)}
                        </strong>{" "}
                        and{" "}
                        <strong className="text-stone-900 dark:text-zinc-100">
                          {formatDisplayDate(result.eligibleDobEnd)}
                        </strong>
                      </>
                    ) : result.eligibleDobStart ? (
                      <>
                        Born on or after{" "}
                        <strong className="text-stone-900 dark:text-zinc-100">
                          {formatDisplayDate(result.eligibleDobStart)}
                        </strong>
                      </>
                    ) : (
                      <>
                        Born on or before{" "}
                        <strong className="text-stone-900 dark:text-zinc-100">
                          {formatDisplayDate(result.eligibleDobEnd!)}
                        </strong>
                      </>
                    )}
                  </p>
                </div>
              )}
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
