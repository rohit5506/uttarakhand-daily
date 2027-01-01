import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";

import { verifyAdminSession } from "@/lib/admin-auth";
import { getServiceSupabaseClient } from "@/lib/admin-supabase";
import { sanitizeBannerLinkUrl } from "@/lib/breaking-banner";

const bannerSchema = z.object({
  enabled: z.boolean(),
  message_en: z.string().trim().max(240),
  message_hi: z.string().trim().max(240),
  link_url: z.string().trim().max(500).optional().default(""),
  severity: z.enum(["info", "warning", "urgent"]),
  expires_at: z.string().datetime().nullable().optional().default(null),
});

export async function GET() {
  const session = await verifyAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getServiceSupabaseClient();
  if (!supabase) {
    return NextResponse.json({
      banner: {
        enabled: false,
        message_en: "",
        message_hi: "",
        link_url: "",
        severity: "info",
        expires_at: null,
      },
      previewMode: true,
    });
  }

  const { data, error } = await supabase
    .from("site_settings")
    .select("value,updated_at")
    .eq("key", "breaking_banner")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: "Failed to load breaking banner settings." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    banner: data?.value || {
      enabled: false,
      message_en: "",
      message_hi: "",
      link_url: "",
      severity: "info",
      expires_at: null,
    },
    updated_at: data?.updated_at || null,
  });
}

export async function PUT(request: Request) {
  const session = await verifyAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = bannerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid banner fields." },
      { status: 400 }
    );
  }

  const { enabled, message_en, message_hi, link_url, severity, expires_at } =
    parsed.data;

  const cleanLink = sanitizeBannerLinkUrl(link_url);
  if (link_url && !cleanLink) {
    return NextResponse.json(
      { error: "Link URL must start with '/' or 'https://'." },
      { status: 400 }
    );
  }

  if (enabled && !message_en && !message_hi) {
    return NextResponse.json(
      { error: "Enter at least an English or Hindi message before enabling." },
      { status: 400 }
    );
  }

  const supabase = getServiceSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase service key is not configured." },
      { status: 503 }
    );
  }

  const value = {
    enabled,
    message_en,
    message_hi,
    link_url: cleanLink,
    severity,
    expires_at: expires_at ?? null,
  };

  const { error } = await supabase.from("site_settings").upsert(
    {
      key: "breaking_banner",
      value,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" }
  );

  if (error) {
    return NextResponse.json(
      { error: "Failed to save breaking banner." },
      { status: 500 }
    );
  }

  revalidateTag("breaking-banner");
  revalidatePath("/");
  revalidatePath("/jobs");

  return NextResponse.json({ ok: true, banner: value });
}
