import { NextResponse, type NextRequest } from "next/server";

import { verifyAdminSession } from "@/lib/admin-auth";
import { getServiceSupabaseClient } from "@/lib/admin-supabase";
import { MOCK_ARTICLES } from "@/lib/mock-articles";
import { MOCK_JOBS } from "@/lib/mock-jobs";

const PAGE_SIZE = 25;

function sanitizeSearch(raw: string): string {
  return raw.replace(/[,()%*\\]/g, " ").trim().slice(0, 80);
}

export async function GET(request: NextRequest) {
  const session = await verifyAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = request.nextUrl;
  const type = searchParams.get("type") === "jobs" ? "jobs" : "articles";
  const filter = searchParams.get("filter") || "all";
  const query = sanitizeSearch(searchParams.get("q") || "");
  const page = Math.max(1, Number(searchParams.get("page") || "1") || 1);
  const from = (page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  const supabase = getServiceSupabaseClient();
  if (!supabase) {
    if (process.env.NODE_ENV !== "production") {
      const items =
        type === "jobs"
          ? MOCK_JOBS.slice(0, PAGE_SIZE).map((j) => ({
              ...j,
              is_hidden: false,
              is_pinned: false,
            }))
          : MOCK_ARTICLES.slice(0, PAGE_SIZE).map((a) => ({
              ...a,
              is_hidden: false,
              is_featured: false,
            }));
      return NextResponse.json({
        items,
        total: items.length,
        page,
        pageSize: PAGE_SIZE,
        previewMode: true,
      });
    }
    return NextResponse.json(
      { error: "Supabase service key not configured." },
      { status: 503 }
    );
  }

  const table = type === "jobs" ? "govt_jobs" : "articles";
  const highlightCol = type === "jobs" ? "is_pinned" : "is_featured";

  let dbQuery = supabase
    .from(table)
    .select("*", { count: "exact" })
    .order(highlightCol, { ascending: false })
    .order("published_at", { ascending: false })
    .range(from, to);

  if (filter === "visible") {
    dbQuery = dbQuery.eq("is_hidden", false);
  } else if (filter === "hidden") {
    dbQuery = dbQuery.eq("is_hidden", true);
  } else if (filter === "featured") {
    dbQuery = dbQuery.eq(highlightCol, true);
  }

  if (query) {
    const pattern = `%${query}%`;
    if (type === "jobs") {
      dbQuery = dbQuery.or(
        `title.ilike.${pattern},organization.ilike.${pattern},summary.ilike.${pattern}`
      );
    } else {
      dbQuery = dbQuery.or(
        `headline.ilike.${pattern},district.ilike.${pattern},source_name.ilike.${pattern},summary.ilike.${pattern}`
      );
    }
  }

  const { data, count, error } = await dbQuery;
  if (error) {
    return NextResponse.json(
      { error: "Failed to load content rows." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      items: data || [],
      total: count ?? 0,
      page,
      pageSize: PAGE_SIZE,
      previewMode: false,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
