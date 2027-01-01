"use client";

import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Pencil,
  Pin,
  Search,
  Star,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";

import {
  CATEGORIES,
  JOB_UPDATE_TYPES,
  UTTARAKHAND_DISTRICTS,
  type ArticleCategory,
  type JobUpdateType,
} from "@/lib/types";

type ContentTab = "articles" | "jobs";
type ContentFilter = "all" | "visible" | "hidden" | "featured";

interface AdminArticleRow {
  id: string;
  slug?: string | null;
  cluster_id?: string | null;
  topic_slug?: string | null;
  headline: string;
  headline_hi?: string | null;
  summary: string;
  summary_hi?: string | null;
  category: ArticleCategory;
  district: string;
  source_name: string;
  published_at: string;
  is_hidden: boolean;
  is_featured: boolean;
}

interface AdminJobRow {
  id: string;
  slug?: string | null;
  title: string;
  organization: string;
  update_type: JobUpdateType;
  vacancies?: string | null;
  qualification?: string | null;
  last_date?: string | null;
  application_start_date?: string | null;
  admit_card_date?: string | null;
  exam_date?: string | null;
  answer_key_date?: string | null;
  result_date?: string | null;
  min_age?: number | null;
  max_age?: number | null;
  age_cutoff_date?: string | null;
  application_fee?: string | null;
  summary: string;
  published_at: string;
  is_hidden: boolean;
  is_pinned: boolean;
}

type AdminRow = AdminArticleRow | AdminJobRow;

export function AdminContentManager() {
  const [tab, setTab] = useState<ContentTab>("articles");
  const [filter, setFilter] = useState<ContentFilter>("all");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<AdminRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [previewMode, setPreviewMode] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<AdminRow | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadItems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        type: tab,
        filter,
        page: String(page),
      });
      if (debouncedQuery) params.set("q", debouncedQuery);

      const res = await fetch(`/api/admin/content?${params.toString()}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as {
        items?: AdminRow[];
        total?: number;
        previewMode?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Unable to load content.");
        return;
      }
      setItems(data.items || []);
      setTotal(data.total ?? 0);
      setPreviewMode(Boolean(data.previewMode));
    } catch {
      setError("Network error while loading content.");
    } finally {
      setLoading(false);
    }
  }, [tab, filter, page, debouncedQuery]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const patchRow = async (id: string, payload: Record<string, unknown>) => {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/content/${tab}/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        item?: AdminRow;
        error?: string;
      };
      if (!res.ok || !data.item) {
        setError(data.error || "Failed to update item.");
        return false;
      }
      setItems((prev) => prev.map((r) => (r.id === id ? data.item! : r)));
      return true;
    } catch {
      setError("Network error while updating item.");
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / 25));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-stone-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900">
          {(["articles", "jobs"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setTab(t);
                setPage(1);
                setEditing(null);
              }}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                tab === t
                  ? "bg-zinc-900 text-stone-50 dark:bg-amber-500 dark:text-zinc-950"
                  : "text-stone-600 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              }`}
            >
              {t === "articles" ? "News Articles" : "Govt Jobs"}
            </button>
          ))}
        </div>

        {previewMode && (
          <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-300">
            Preview Mode (read-only)
          </span>
        )}
      </div>

      {/* Search + Filter bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={
              tab === "articles"
                ? "Search headline, district, source..."
                : "Search job title, organization..."
            }
            className="w-full rounded-xl border border-stone-200 bg-white py-2 pl-9 pr-3 text-xs text-stone-900 placeholder-stone-400 focus:border-amber-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["all", "All"],
              ["visible", "Visible"],
              ["hidden", "Hidden"],
              ["featured", tab === "jobs" ? "Pinned" : "Featured"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => {
                setFilter(val);
                setPage(1);
              }}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                filter === val
                  ? "border-amber-500 bg-amber-50 text-amber-900 dark:border-amber-500/70 dark:bg-amber-950/50 dark:text-amber-200"
                  : "border-stone-200 bg-white text-stone-600 hover:bg-stone-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      {/* Rows */}
      <div className="space-y-2.5">
        {loading ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center text-xs text-stone-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
            Loading {tab}...
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center text-xs text-stone-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
            No matching {tab} found.
          </div>
        ) : (
          items.map((row) => {
            const isArticle = tab === "articles";
            const a = row as AdminArticleRow;
            const j = row as AdminJobRow;
            const highlighted = isArticle ? a.is_featured : j.is_pinned;
            const titleText = isArticle ? a.headline : j.title;
            const metaText = isArticle
              ? `${a.category} · ${a.district} · ${a.source_name}`
              : `${j.organization} · ${j.update_type}${j.last_date ? ` · Due ${j.last_date}` : ""}`;

            return (
              <div
                key={row.id}
                className={`flex flex-col justify-between gap-3 rounded-2xl border bg-white p-4 dark:bg-zinc-900 sm:flex-row sm:items-center ${
                  row.is_hidden
                    ? "border-rose-200/80 opacity-75 dark:border-rose-900/50"
                    : highlighted
                    ? "border-amber-300 dark:border-amber-700/70"
                    : "border-stone-200 dark:border-zinc-800"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {row.is_hidden && (
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-rose-800 dark:bg-rose-950 dark:text-rose-300">
                        Hidden
                      </span>
                    )}
                    {highlighted && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-900 dark:bg-amber-950 dark:text-amber-300">
                        {isArticle ? "Featured" : "Pinned"}
                      </span>
                    )}
                    <span className="text-[11px] font-medium text-stone-500 dark:text-zinc-400">
                      {metaText}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-sm font-semibold text-stone-900 dark:text-zinc-100">
                    {titleText}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyId === row.id}
                    onClick={() =>
                      patchRow(row.id, { is_hidden: !row.is_hidden })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    {row.is_hidden ? (
                      <>
                        <Eye className="h-3.5 w-3.5" /> Unhide
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-3.5 w-3.5" /> Hide
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={busyId === row.id}
                    onClick={() =>
                      patchRow(
                        row.id,
                        isArticle
                          ? { is_featured: !a.is_featured }
                          : { is_pinned: !j.is_pinned }
                      )
                    }
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 ${
                      highlighted
                        ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                        : "border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {isArticle ? (
                      <>
                        <Star className="h-3.5 w-3.5" />
                        {a.is_featured ? "Unfeature" : "Feature"}
                      </>
                    ) : (
                      <>
                        <Pin className="h-3.5 w-3.5" />
                        {j.is_pinned ? "Unpin" : "Pin"}
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditing(row)}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between text-xs text-stone-500 dark:text-zinc-400">
        <span>
          Page {page} of {totalPages} ({total} total)
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 font-medium disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Prev
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 font-medium disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900"
          >
            Next <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Quick Edit Modal */}
      {editing && (
        <QuickEditModal
          tab={tab}
          row={editing}
          saving={busyId === editing.id}
          onClose={() => setEditing(null)}
          onSave={async (payload) => {
            const ok = await patchRow(editing.id, payload);
            if (ok) setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function QuickEditModal({
  tab,
  row,
  saving,
  onClose,
  onSave,
}: {
  tab: ContentTab;
  row: AdminRow;
  saving: boolean;
  onClose: () => void;
  onSave: (payload: Record<string, unknown>) => Promise<void>;
}) {
  const isArticle = tab === "articles";
  const a = row as AdminArticleRow;
  const j = row as AdminJobRow;

  const [headline, setHeadline] = useState(isArticle ? a.headline : j.title);
  const [headlineHi, setHeadlineHi] = useState(isArticle ? a.headline_hi || "" : "");
  const [summary, setSummary] = useState(row.summary);
  const [summaryHi, setSummaryHi] = useState(isArticle ? a.summary_hi || "" : "");
  const [category, setCategory] = useState<ArticleCategory>(
    isArticle ? a.category : "Local"
  );
  const [district, setDistrict] = useState(isArticle ? a.district : "Statewide");
  const [topicSlug, setTopicSlug] = useState(isArticle ? a.topic_slug || "" : "");
  const [clusterId, setClusterId] = useState(isArticle ? a.cluster_id || "" : "");
  const [organization, setOrganization] = useState(isArticle ? "" : j.organization);
  const [updateType, setUpdateType] = useState<JobUpdateType>(
    isArticle ? "Vacancy" : j.update_type
  );
  const [vacancies, setVacancies] = useState(isArticle ? "" : j.vacancies || "");
  const [qualification, setQualification] = useState(
    isArticle ? "" : j.qualification || ""
  );
  const [lastDate, setLastDate] = useState(isArticle ? "" : j.last_date || "");
  const [appStartDate, setAppStartDate] = useState(
    isArticle ? "" : j.application_start_date || ""
  );
  const [admitCardDate, setAdmitCardDate] = useState(
    isArticle ? "" : j.admit_card_date || ""
  );
  const [examDate, setExamDate] = useState(isArticle ? "" : j.exam_date || "");
  const [answerKeyDate, setAnswerKeyDate] = useState(
    isArticle ? "" : j.answer_key_date || ""
  );
  const [resultDate, setResultDate] = useState(
    isArticle ? "" : j.result_date || ""
  );
  const [minAge, setMinAge] = useState(
    isArticle || j.min_age == null ? "" : String(j.min_age)
  );
  const [maxAge, setMaxAge] = useState(
    isArticle || j.max_age == null ? "" : String(j.max_age)
  );
  const [ageCutoffDate, setAgeCutoffDate] = useState(
    isArticle ? "" : j.age_cutoff_date || ""
  );
  const [applicationFee, setApplicationFee] = useState(
    isArticle ? "" : j.application_fee || ""
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isArticle) {
      await onSave({
        headline,
        headline_hi: headlineHi.trim() || null,
        summary,
        summary_hi: summaryHi.trim() || null,
        category,
        district,
        topic_slug: topicSlug.trim().toLowerCase() || null,
        cluster_id: clusterId.trim() || null,
      });
    } else {
      const parseAge = (raw: string): number | null => {
        const trimmed = raw.trim();
        if (!trimmed) return null;
        const num = Number(trimmed);
        return Number.isInteger(num) ? num : null;
      };
      await onSave({
        title: headline,
        organization,
        update_type: updateType,
        vacancies: vacancies.trim() || null,
        qualification: qualification.trim() || null,
        last_date: lastDate.trim() || null,
        application_start_date: appStartDate.trim() || null,
        admit_card_date: admitCardDate.trim() || null,
        exam_date: examDate.trim() || null,
        answer_key_date: answerKeyDate.trim() || null,
        result_date: resultDate.trim() || null,
        min_age: parseAge(minAge),
        max_age: parseAge(maxAge),
        age_cutoff_date: ageCutoffDate.trim() || null,
        application_fee: applicationFee.trim() || null,
        summary,
      });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-stone-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-serif text-lg font-bold text-stone-900 dark:text-zinc-100">
            Quick Edit {isArticle ? "Article" : "Govt Job"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit modal"
            className="rounded-full p-1 text-stone-400 hover:bg-stone-100 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div>
            <label className="mb-1 block font-semibold text-stone-700 dark:text-zinc-300">
              {isArticle ? "Headline (EN)" : "Title"}
            </label>
            <input
              type="text"
              required
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>

          {isArticle && (
            <div>
              <label className="mb-1 block font-semibold text-stone-700 dark:text-zinc-300">
                Headline (Hindi)
              </label>
              <input
                type="text"
                value={headlineHi}
                onChange={(e) => setHeadlineHi(e.target.value)}
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block font-semibold text-stone-700 dark:text-zinc-300">
              Summary {isArticle ? "(EN)" : ""}
            </label>
            <textarea
              rows={3}
              required
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>

          {isArticle ? (
            <>
              <div>
                <label className="mb-1 block font-semibold text-stone-700 dark:text-zinc-300">
                  Summary (Hindi)
                </label>
                <textarea
                  rows={2}
                  value={summaryHi}
                  onChange={(e) => setSummaryHi(e.target.value)}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-stone-700 dark:text-zinc-300">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ArticleCategory)}
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-stone-700 dark:text-zinc-300">
                    District
                  </label>
                  <select
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  >
                    {[...UTTARAKHAND_DISTRICTS, "Statewide"].map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-stone-700 dark:text-zinc-300">
                    Topic Slug (optional)
                  </label>
                  <input
                    type="text"
                    placeholder="haldwani-monsoon-2027"
                    value={topicSlug}
                    onChange={(e) => setTopicSlug(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-stone-700 dark:text-zinc-300">
                    Cluster ID (optional)
                  </label>
                  <input
                    type="text"
                    placeholder="cls_..."
                    value={clusterId}
                    onChange={(e) => setClusterId(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-stone-700 dark:text-zinc-300">
                    Organization
                  </label>
                  <input
                    type="text"
                    required
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-stone-700 dark:text-zinc-300">
                    Update Type
                  </label>
                  <select
                    value={updateType}
                    onChange={(e) => setUpdateType(e.target.value as JobUpdateType)}
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  >
                    {JOB_UPDATE_TYPES.map((ut) => (
                      <option key={ut} value={ut}>
                        {ut}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-stone-700 dark:text-zinc-300">
                    Vacancies
                  </label>
                  <input
                    type="text"
                    value={vacancies}
                    onChange={(e) => setVacancies(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-stone-700 dark:text-zinc-300">
                    Qualification
                  </label>
                  <input
                    type="text"
                    value={qualification}
                    onChange={(e) => setQualification(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-stone-700 dark:text-zinc-300">
                    Last Date (YYYY-MM-DD)
                  </label>
                  <input
                    type="text"
                    placeholder="YYYY-MM-DD"
                    value={lastDate}
                    onChange={(e) => setLastDate(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
              </div>

              <div className="border-t border-stone-200 pt-3 dark:border-zinc-800">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-zinc-400">
                  Lifecycle Dates (YYYY-MM-DD)
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block font-semibold text-stone-700 dark:text-zinc-300">
                      Apply Start
                    </label>
                    <input
                      type="text"
                      placeholder="YYYY-MM-DD"
                      value={appStartDate}
                      onChange={(e) => setAppStartDate(e.target.value)}
                      className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-stone-700 dark:text-zinc-300">
                      Admit Card
                    </label>
                    <input
                      type="text"
                      placeholder="YYYY-MM-DD"
                      value={admitCardDate}
                      onChange={(e) => setAdmitCardDate(e.target.value)}
                      className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-stone-700 dark:text-zinc-300">
                      Exam Date
                    </label>
                    <input
                      type="text"
                      placeholder="YYYY-MM-DD"
                      value={examDate}
                      onChange={(e) => setExamDate(e.target.value)}
                      className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-stone-700 dark:text-zinc-300">
                      Answer Key
                    </label>
                    <input
                      type="text"
                      placeholder="YYYY-MM-DD"
                      value={answerKeyDate}
                      onChange={(e) => setAnswerKeyDate(e.target.value)}
                      className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-stone-700 dark:text-zinc-300">
                      Result Date
                    </label>
                    <input
                      type="text"
                      placeholder="YYYY-MM-DD"
                      value={resultDate}
                      onChange={(e) => setResultDate(e.target.value)}
                      className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-stone-700 dark:text-zinc-300">
                      Age Cutoff
                    </label>
                    <input
                      type="text"
                      placeholder="YYYY-MM-DD"
                      value={ageCutoffDate}
                      onChange={(e) => setAgeCutoffDate(e.target.value)}
                      className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-stone-700 dark:text-zinc-300">
                    Min Age
                  </label>
                  <input
                    type="number"
                    min={14}
                    max={80}
                    placeholder="18"
                    value={minAge}
                    onChange={(e) => setMinAge(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-stone-700 dark:text-zinc-300">
                    Max Age
                  </label>
                  <input
                    type="number"
                    min={14}
                    max={80}
                    placeholder="42"
                    value={maxAge}
                    onChange={(e) => setMaxAge(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-stone-700 dark:text-zinc-300">
                    Fee
                  </label>
                  <input
                    type="text"
                    placeholder="Rs. 300"
                    value={applicationFee}
                    onChange={(e) => setApplicationFee(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold text-stone-600 dark:border-zinc-700 dark:text-zinc-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-zinc-900 px-4 py-2 text-xs font-semibold text-stone-50 hover:bg-zinc-800 disabled:opacity-60 dark:bg-amber-500 dark:text-zinc-950 dark:hover:bg-amber-400"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
