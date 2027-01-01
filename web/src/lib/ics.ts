import type { GovtJob } from "./types";

const CRLF = "\r\n";

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

/**
 * RFC 5545 §3.1: fold lines longer than 75 UTF-8 octets using CRLF + single space.
 */
function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;

  const chunks: string[] = [];
  let current = "";
  let currentBytes = 0;

  for (const ch of line) {
    const chBytes = encoder.encode(ch).length;
    const limit = chunks.length === 0 ? 75 : 74;
    if (currentBytes + chBytes > limit) {
      chunks.push(current);
      current = ch;
      currentBytes = chBytes;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current) chunks.push(current);

  return chunks.join(`${CRLF} `);
}

function toIcsDate(dateStr: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  return `${match[1]}${match[2]}${match[3]}`;
}

function nextIcsDate(dateStr: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const dt = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + 1)
  );
  if (Number.isNaN(dt.getTime())) return null;
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

function formatUtcStamp(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mm = String(date.getUTCMinutes()).padStart(2, "0");
  const ss = String(date.getUTCSeconds()).padStart(2, "0");
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

function sanitizeUidPart(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "job";
}

function buildAllDayEvent(params: {
  uid: string;
  dtStamp: string;
  dateStr: string;
  summary: string;
  description: string;
  url: string;
}): string[] {
  const dtStart = toIcsDate(params.dateStr);
  const dtEnd = nextIcsDate(params.dateStr);
  if (!dtStart || !dtEnd) return [];

  return [
    "BEGIN:VEVENT",
    `UID:${params.uid}`,
    `DTSTAMP:${params.dtStamp}`,
    `DTSTART;VALUE=DATE:${dtStart}`,
    `DTEND;VALUE=DATE:${dtEnd}`,
    `SUMMARY:${escapeIcsText(params.summary)}`,
    `DESCRIPTION:${escapeIcsText(params.description)}`,
    `URL:${escapeIcsText(params.url)}`,
    "STATUS:CONFIRMED",
    "TRANSP:TRANSPARENT",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcsText(`Reminder (3 days left): ${params.summary}`)}`,
    "TRIGGER:-P3D",
    "END:VALARM",
    "END:VEVENT",
  ];
}

/**
 * Generates an RFC 5545 .ics calendar payload for a job's deadline (last_date)
 * and optional exam_date. Returns null when neither date is available.
 */
export function buildJobIcs(job: GovtJob, pageUrl: string): string | null {
  if (!job.last_date && !job.exam_date) return null;

  const dtStamp = formatUtcStamp();
  const slugKey = sanitizeUidPart(job.slug || job.id);
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "PRODID:-//ShikharSetu//Jobs Portal//EN",
    "VERSION:2.0",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];

  const baseDesc = [
    `${job.organization} — ${job.update_type}`,
    job.vacancies ? `Vacancies: ${job.vacancies}` : null,
    job.qualification ? `Qualification: ${job.qualification}` : null,
    job.application_fee ? `Fee: ${job.application_fee}` : null,
    `Details: ${pageUrl}`,
    "Verify final dates in the official notification PDF.",
  ]
    .filter(Boolean)
    .join("\n");

  if (job.last_date) {
    lines.push(
      ...buildAllDayEvent({
        uid: `${slugKey}-deadline@shikharsetu`,
        dtStamp,
        dateStr: job.last_date,
        summary: `Last Date: ${job.title}`,
        description: baseDesc,
        url: pageUrl,
      })
    );
  }

  if (job.exam_date) {
    lines.push(
      ...buildAllDayEvent({
        uid: `${slugKey}-exam@shikharsetu`,
        dtStamp,
        dateStr: job.exam_date,
        summary: `Exam Date: ${job.title}`,
        description: baseDesc,
        url: pageUrl,
      })
    );
  }

  if (!lines.includes("BEGIN:VEVENT")) return null;

  lines.push("END:VCALENDAR");
  return `${lines.map(foldIcsLine).join(CRLF)}${CRLF}`;
}

export function downloadJobIcs(job: GovtJob, pageUrl: string): boolean {
  if (typeof window === "undefined") return false;
  const ics = buildJobIcs(job, pageUrl);
  if (!ics) return false;

  const safeSlug = sanitizeUidPart(job.slug || job.id).slice(0, 80);
  const filename = `shikharsetu-${safeSlug}.ics`;
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);

  try {
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
}
