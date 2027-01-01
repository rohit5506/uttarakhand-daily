import { algoliasearch } from "algoliasearch";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";

import { verifyAdminSession } from "@/lib/admin-auth";
import {
  getServiceSupabaseClient,
  invalidatePublicFeedCaches,
} from "@/lib/admin-supabase";
import { CATEGORIES, JOB_UPDATE_TYPES } from "@/lib/types";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const articlePatchSchema = z
  .object({
    is_hidden: z.boolean().optional(),
    is_featured: z.boolean().optional(),
    headline: z.string().trim().min(1).max(300).optional(),
    headline_hi: z.string().trim().max(350).nullable().optional(),
    summary: z.string().trim().min(1).max(1200).optional(),
    summary_hi: z.string().trim().max(1200).nullable().optional(),
    category: z.enum(CATEGORIES).optional(),
    district: z.string().trim().min(1).max(60).optional(),
    topic_slug: z
      .string()
      .trim()
      .regex(/^[a-z0-9-]+$/)
      .max(60)
      .nullable()
      .optional(),
    cluster_id: z.string().trim().max(60).nullable().optional(),
  })
  .strict();

const jobPatchSchema = z
  .object({
    is_hidden: z.boolean().optional(),
    is_pinned: z.boolean().optional(),
    title: z.string().trim().min(1).max(300).optional(),
    organization: z.string().trim().min(1).max(80).optional(),
    update_type: z.enum(JOB_UPDATE_TYPES).optional(),
    vacancies: z.string().trim().max(100).nullable().optional(),
    qualification: z.string().trim().max(120).nullable().optional(),
    last_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    application_start_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    admit_card_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    exam_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    answer_key_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    result_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    min_age: z.number().int().min(14).max(80).nullable().optional(),
    max_age: z.number().int().min(14).max(80).nullable().optional(),
    age_cutoff_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    application_fee: z.string().trim().max(250).nullable().optional(),
    summary: z.string().trim().min(1).max(1200).optional(),
  })
  .strict();

async function syncAlgoliaChange(
  type: "articles" | "jobs",
  row: Record<string, unknown>
): Promise<void> {
  const appId = (
    process.env.ALGOLIA_APP_ID ||
    process.env.NEXT_PUBLIC_ALGOLIA_APP_ID ||
    ""
  ).trim();
  const adminKey = (process.env.ALGOLIA_ADMIN_KEY || "").trim();
  const indexName = (
    process.env.ALGOLIA_INDEX_NAME ||
    process.env.NEXT_PUBLIC_ALGOLIA_INDEX_NAME ||
    "uttarakhand_daily"
  ).trim();

  if (!appId || !adminKey) {
    console.warn("[admin/content] Algolia admin credentials unset; skipping sync.");
    return;
  }

  const objectID =
    type === "jobs" ? `job_${String(row.id)}` : `article_${String(row.id)}`;

  try {
    const client = algoliasearch(appId, adminKey);
    if (row.is_hidden === true) {
      await client.deleteObject({ indexName, objectID });
      return;
    }

    const body =
      type === "jobs"
        ? {
            objectID,
            record_type: "job",
            slug: row.slug ?? null,
            title: String(row.title || "").slice(0, 260),
            summary: String(row.summary || "").slice(0, 500),
            organization: row.organization ?? null,
            update_type: row.update_type ?? null,
            vacancies: row.vacancies ?? null,
            qualification: row.qualification ?? null,
            last_date: row.last_date ?? null,
            url: row.apply_url ?? null,
            mirrored_pdf_url: row.mirrored_pdf_url ?? null,
            published_at: row.published_at ?? null,
          }
        : {
            objectID,
            record_type: "news",
            slug: row.slug ?? null,
            cluster_id: row.cluster_id ?? null,
            topic_slug: row.topic_slug ?? null,
            headline: String(row.headline || "").slice(0, 260),
            headline_hi: row.headline_hi
              ? String(row.headline_hi).slice(0, 300)
              : null,
            summary: String(row.summary || "").slice(0, 500),
            category: row.category ?? null,
            district: row.district ?? null,
            source_name: row.source_name ?? null,
            url: row.original_url ?? null,
            image_url: row.image_url ?? null,
            published_at: row.published_at ?? null,
          };

    await client.saveObject({ indexName, body });
  } catch (err) {
    console.warn("[admin/content] Algolia sync failed (DB update preserved):", err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ type: string; id: string }> }
) {
  const session = await verifyAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { type, id } = await context.params;
  if ((type !== "articles" && type !== "jobs") || !UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid content target." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed =
    type === "jobs"
      ? jobPatchSchema.safeParse(rawBody)
      : articlePatchSchema.safeParse(rawBody);

  if (!parsed.success || Object.keys(parsed.data).length === 0) {
    return NextResponse.json(
      { error: "Invalid or empty update fields." },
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

  const table = type === "jobs" ? "govt_jobs" : "articles";
  const updatePayload = {
    ...parsed.data,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from(table)
    .update(updatePayload)
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (error || !data) {
    return NextResponse.json(
      { error: "Failed to update record." },
      { status: error ? 500 : 404 }
    );
  }

  await syncAlgoliaChange(type, data as Record<string, unknown>);
  await invalidatePublicFeedCaches();
  revalidatePath("/");
  revalidatePath("/jobs");
  if (type === "jobs" && typeof data.slug === "string" && data.slug) {
    revalidatePath(`/jobs/${data.slug}`);
  }
  if (type === "articles" && typeof data.slug === "string" && data.slug) {
    revalidatePath(`/news/${data.slug}`);
  }
  revalidatePath("/sitemap.xml");

  return NextResponse.json({ ok: true, item: data });
}
