import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";

import { formatIST } from "@/lib/news-utils";
import { getSupabaseClient } from "@/lib/supabase";

export const runtime = "nodejs";

const WIDTH = 1200;
const HEIGHT = 630;
const MAX_TITLE_CHARS = 92;

function isPlaceholder(value: string): boolean {
  const trimmed = value.trim().toLowerCase();
  return !trimmed || trimmed.startsWith("your_") || trimmed.startsWith("your-");
}

function isSupabaseConfigured(): boolean {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  return (
    !isPlaceholder(url) &&
    !isPlaceholder(anonKey) &&
    /^https?:\/\//i.test(url.trim())
  );
}

function truncateByWord(text: string, maxChars: number): string {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  const sliced = clean.slice(0, maxChars);
  const lastSpace = sliced.lastIndexOf(" ");
  const cut = lastSpace > maxChars * 0.5 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.trimEnd()}…`;
}

function getHeadlineFontSize(len: number): number {
  if (len <= 48) return 54;
  if (len <= 70) return 46;
  return 40;
}

function sanitizeSlug(raw: string | null): string {
  if (!raw) return "";
  const trimmed = raw.trim().toLowerCase();
  return /^[a-z0-9-]{2,140}$/.test(trimmed) ? trimmed : "";
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const rawType = (searchParams.get("type") || "default").toLowerCase();
  const type =
    rawType === "news" || rawType === "job" ? rawType : "default";
  const slug = sanitizeSlug(searchParams.get("slug"));

  let kicker = "UTTARAKHAND PORTAL";
  let title = "Uttarakhand News, Govt Jobs, Travel & Education";
  let subLabel = "13 Districts · Verified Summaries";

  if (type !== "default" && slug && isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseClient();
      if (type === "news") {
        const { data } = await supabase
          .from("articles")
          .select("headline, category, district, published_at")
          .eq("slug", slug)
          .eq("is_hidden", false)
          .maybeSingle();

        if (data?.headline) {
          kicker = `${String(data.district || "Uttarakhand").toUpperCase()} · ${String(data.category || "NEWS").toUpperCase()}`;
          title = truncateByWord(String(data.headline), MAX_TITLE_CHARS);
          subLabel = data.published_at
            ? formatIST(String(data.published_at))
            : "ShikharSetu News";
        }
      } else if (type === "job") {
        const { data } = await supabase
          .from("govt_jobs")
          .select("title, organization, update_type, last_date")
          .eq("slug", slug)
          .eq("is_hidden", false)
          .maybeSingle();

        if (data?.title) {
          kicker = `${String(data.organization || "UTTARAKHAND").toUpperCase()} · ${String(data.update_type || "GOVT JOB").toUpperCase()}`;
          title = truncateByWord(String(data.title), MAX_TITLE_CHARS);
          subLabel = data.last_date
            ? `Last Date: ${String(data.last_date)}`
            : "ShikharSetu Jobs Alert";
        }
      }
    } catch {
      // Fall back cleanly to ShikharSetu brand card
    }
  }

  const fontSize = getHeadlineFontSize(title.length);

  return new ImageResponse(
    (
      <div
        style={{
          width: WIDTH,
          height: HEIGHT,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#18181B",
          padding: "56px 64px",
          color: "#FAFAFA",
          fontFamily: "sans-serif",
          borderTop: "12px solid #F59E0B",
        }}
      >
        {/* Top Row: Logo + Kicker Pill */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
            <svg
              width="58"
              height="58"
              viewBox="0 0 100 100"
              fill="none"
            >
              <circle cx="50" cy="50" r="48" fill="#18181B" stroke="#3F3F46" strokeWidth="3" />
              <circle cx="50" cy="40" r="18" fill="#F59E0B" />
              <polygon points="18,62 50,24 82,62" fill="#FFFFFF" />
              <polygon points="12,62 32,38 52,62" fill="#FFFFFF" />
              <polygon points="48,62 68,38 88,62" fill="#FFFFFF" />
              <rect x="10" y="60" width="80" height="5" fill="#18181B" />
              <rect x="12" y="65" width="76" height="14" rx="4" fill="#FFFFFF" />
              <circle cx="50" cy="83" r="15" fill="#18181B" />
            </svg>
            <div style={{ display: "flex", fontSize: 30, fontWeight: 700 }}>
              <span style={{ color: "#FFFFFF" }}>Shikhar</span>
              <span style={{ color: "#F59E0B" }}>Setu</span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              backgroundColor: "#27272A",
              border: "1px solid #3F3F46",
              borderRadius: "9999px",
              padding: "10px 22px",
              fontSize: 18,
              fontWeight: 700,
              color: "#F59E0B",
              letterSpacing: "1.2px",
            }}
          >
            {kicker}
          </div>
        </div>

        {/* Center Headline */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "20px",
            marginTop: "20px",
            marginBottom: "20px",
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize,
              fontWeight: 700,
              lineHeight: 1.22,
              color: "#FFFFFF",
              letterSpacing: "-0.5px",
            }}
          >
            {title}
          </div>
        </div>

        {/* Footer Rule + Date & Attribution */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "2px solid #27272A",
            paddingTop: "24px",
            fontSize: 21,
            color: "#A1A1AA",
          }}
        >
          <div style={{ display: "flex", color: "#D4D4D8" }}>{subLabel}</div>
          <div style={{ display: "flex", color: "#F59E0B", fontWeight: 700 }}>
            Independent Uttarakhand Portal
          </div>
        </div>
      </div>
    ),
    {
      width: WIDTH,
      height: HEIGHT,
      headers: {
        "Cache-Control":
          "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
      },
    }
  );
}
