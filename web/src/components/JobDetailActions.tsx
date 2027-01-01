"use client";

import {
  CalendarPlus,
  Check,
  ExternalLink,
  FileText,
  Share2,
} from "lucide-react";
import { useEffect, useState } from "react";

import { captureEvent } from "@/lib/analytics";
import { downloadJobIcs } from "@/lib/ics";
import { formatIndianDate, isPdfUrl, safeExternalUrl } from "@/lib/jobs-utils";
import type { GovtJob } from "@/lib/types";

interface JobDetailActionsProps {
  job: GovtJob;
  pageUrl: string;
}

export function JobDetailActions({ job, pageUrl }: JobDetailActionsProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    captureEvent("job_detail_viewed", {
      organization: job.organization,
      update_type: job.update_type,
    });
  }, [job.organization, job.update_type]);

  const applyHref = safeExternalUrl(job.apply_url);
  const mirrorHref = job.mirrored_pdf_url
    ? safeExternalUrl(job.mirrored_pdf_url)
    : null;
  const applyIsPdf = isPdfUrl(job.apply_url);
  const hasCalendarDate = Boolean(job.last_date || job.exam_date);

  const handleDownloadIcs = () => {
    const ok = downloadJobIcs(job, pageUrl);
    if (ok) {
      captureEvent("job_ics_exported", {
        organization: job.organization,
        update_type: job.update_type,
      });
    }
  };

  const handleCopyWhatsApp = async () => {
    const lines = [
      `*${job.title}*`,
      `Org: ${job.organization} (${job.update_type})`,
      job.vacancies ? `Vacancies: ${job.vacancies}` : null,
      job.qualification ? `Qualification: ${job.qualification}` : null,
      job.last_date
        ? `Last Date: ${formatIndianDate(job.last_date) ?? job.last_date}`
        : null,
      job.exam_date
        ? `Exam Date: ${formatIndianDate(job.exam_date) ?? job.exam_date}`
        : null,
      "",
      `Details & PDF: ${pageUrl}`,
      "— via ShikharSetu (शिखरसेतु)",
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      captureEvent("job_whatsapp_copied", {
        organization: job.organization,
        update_type: job.update_type,
      });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable; ignore silently
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      {applyHref !== "#" && (
        <a
          href={applyHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() =>
            captureEvent("job_apply_clicked", {
              organization: job.organization,
              update_type: job.update_type,
            })
          }
          className="inline-flex items-center gap-2 rounded-full bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-stone-50 transition-colors hover:bg-zinc-800 dark:bg-amber-500 dark:text-zinc-950 dark:hover:bg-amber-400"
        >
          <ExternalLink className="h-4 w-4" />
          {applyIsPdf ? "Official PDF" : "Official Apply Link"}
        </a>
      )}

      {mirrorHref && mirrorHref !== "#" && (
        <a
          href={mirrorHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() =>
            captureEvent("job_mirror_pdf_clicked", {
              organization: job.organization,
              update_type: job.update_type,
            })
          }
          className="inline-flex items-center gap-2 rounded-full border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
        >
          <FileText className="h-4 w-4" />
          Mirrored PDF (Fast)
        </a>
      )}

      {applyIsPdf && mirrorHref && (
        <a
          href={applyHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-4 py-2.5 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          <FileText className="h-4 w-4" />
          Official PDF
        </a>
      )}

      {hasCalendarDate && (
        <button
          type="button"
          onClick={handleDownloadIcs}
          className="inline-flex items-center gap-2 rounded-full border border-stone-200 bg-white px-4 py-2.5 text-sm font-semibold text-stone-800 transition-colors hover:bg-stone-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          <CalendarPlus className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          Add Deadline (.ics)
        </button>
      )}

      <button
        type="button"
        onClick={handleCopyWhatsApp}
        className="inline-flex items-center gap-2 rounded-full border border-stone-200 bg-white px-4 py-2.5 text-sm font-semibold text-stone-800 transition-colors hover:bg-stone-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
      >
        {copied ? (
          <>
            <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Copied!
          </>
        ) : (
          <>
            <Share2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            Copy WhatsApp Summary
          </>
        )}
      </button>
    </div>
  );
}
