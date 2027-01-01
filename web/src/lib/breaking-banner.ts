import { createClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";

export type BannerSeverity = "info" | "warning" | "urgent";

export interface BreakingBannerConfig {
  enabled: boolean;
  message_en: string;
  message_hi: string;
  link_url: string;
  severity: BannerSeverity;
  expires_at: string | null;
  updated_at: string;
}

const DEFAULT_BANNER: BreakingBannerConfig = {
  enabled: false,
  message_en: "",
  message_hi: "",
  link_url: "",
  severity: "info",
  expires_at: null,
  updated_at: "init",
};

export function sanitizeBannerLinkUrl(raw: string | null | undefined): string {
  const val = String(raw || "").trim();
  if (!val) return "";
  if (val.startsWith("/") && !val.startsWith("//")) return val;
  try {
    const parsed = new URL(val);
    if (parsed.protocol === "https:") return parsed.toString();
  } catch {
    return "";
  }
  return "";
}

async function fetchBreakingBannerUncached(): Promise<BreakingBannerConfig> {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

  if (!url || !anonKey || !/^https?:\/\//i.test(url)) {
    return DEFAULT_BANNER;
  }

  try {
    const supabase = createClient(url, anonKey, {
      auth: { persistSession: false },
    });
    const { data, error } = await supabase
      .from("site_settings")
      .select("value,updated_at")
      .eq("key", "breaking_banner")
      .maybeSingle();

    if (error || !data) return DEFAULT_BANNER;

    const val = (data.value || {}) as Record<string, unknown>;
    const sev = val.severity;
    const severity: BannerSeverity =
      sev === "warning" || sev === "urgent" ? sev : "info";

    return {
      enabled: Boolean(val.enabled),
      message_en: String(val.message_en || "").trim(),
      message_hi: String(val.message_hi || "").trim(),
      link_url: sanitizeBannerLinkUrl(String(val.link_url || "")),
      severity,
      expires_at:
        typeof val.expires_at === "string" && val.expires_at
          ? val.expires_at
          : null,
      updated_at: String(data.updated_at || "init"),
    };
  } catch {
    return DEFAULT_BANNER;
  }
}

export const getBreakingBannerData = unstable_cache(
  fetchBreakingBannerUncached,
  ["breaking-banner"],
  {
    tags: ["breaking-banner"],
    revalidate: 300,
  }
);
