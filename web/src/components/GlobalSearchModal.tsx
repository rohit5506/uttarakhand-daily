"use client";

import { liteClient as algoliasearch } from "algoliasearch/lite";
import {
  ArrowUpRight,
  BriefcaseBusiness,
  Newspaper,
  Search,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Configure,
  Highlight,
  InstantSearch,
  useHits,
  useSearchBox,
} from "react-instantsearch";

import {
  safeExternalUrl,
  type ArticlesApiResponse,
  type JobsApiResponse,
} from "@/lib/types";

type SearchScope = "all" | "news" | "job";

interface AlgoliaHitRecord {
  objectID: string;
  record_type?: "news" | "job";
  slug?: string | null;
  headline?: string;
  headline_hi?: string | null;
  title?: string;
  summary?: string;
  category?: string;
  district?: string;
  organization?: string;
  update_type?: string;
  url?: string;
  mirrored_pdf_url?: string | null;
}

interface FallbackResult {
  id: string;
  record_type: "news" | "job";
  slug?: string | null;
  title: string;
  summary: string;
  tag: string;
  url: string;
}

const ALGOLIA_APP_ID = process.env.NEXT_PUBLIC_ALGOLIA_APP_ID || "";
const ALGOLIA_SEARCH_KEY = process.env.NEXT_PUBLIC_ALGOLIA_SEARCH_KEY || "";
const ALGOLIA_INDEX_NAME =
  process.env.NEXT_PUBLIC_ALGOLIA_INDEX_NAME || "uttarakhand_daily";

const IS_ALGOLIA_ENABLED = Boolean(ALGOLIA_APP_ID && ALGOLIA_SEARCH_KEY);

function AlgoliaSearchInput({
  inputRef,
}: {
  inputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const { query, refine } = useSearchBox();
  return (
    <input
      ref={inputRef}
      id="global-search-input"
      name="global_q"
      type="text"
      value={query}
      onChange={(e) => refine(e.target.value)}
      placeholder="Search Uttarakhand news, districts, UKPSC, UKSSSC..."
      aria-label="Global instant search"
      className="w-full bg-transparent text-sm text-stone-900 placeholder-stone-400 focus:outline-none dark:text-zinc-100 dark:placeholder-zinc-500"
    />
  );
}

function AlgoliaHitList({ onClose }: { onClose: () => void }) {
  const { items } = useHits<AlgoliaHitRecord>();

  if (items.length === 0) {
    return (
      <div className="px-6 py-12 text-center text-sm text-stone-500 dark:text-zinc-400">
        No matching results found. Try a different keyword.
      </div>
    );
  }

  return (
    <ul className="divide-y divide-stone-100 dark:divide-zinc-800">
      {items.map((hit) => {
        const isJob = hit.record_type === "job";
        const tag = isJob
          ? hit.organization || hit.update_type || "Govt Job"
          : hit.district || hit.category || "Uttarakhand";
        const internalHref = isJob
          ? hit.slug
            ? `/jobs/${encodeURIComponent(hit.slug)}`
            : null
          : hit.slug
            ? `/news/${encodeURIComponent(hit.slug)}`
            : null;
        const href = internalHref || safeExternalUrl(hit.url);

        const rowBody = (
          <>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
                    isJob
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                      : "bg-sky-50 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300"
                  }`}
                >
                  {isJob ? (
                    <BriefcaseBusiness className="h-3 w-3" />
                  ) : (
                    <Newspaper className="h-3 w-3" />
                  )}
                  {isJob ? "Govt Job" : "News"}
                </span>
                <span className="font-medium text-stone-500 dark:text-zinc-400">
                  {tag}
                </span>
              </div>
              <div className="font-serif text-sm font-bold text-stone-900 group-hover:text-emerald-800 dark:text-zinc-100 dark:group-hover:text-emerald-400 [&_mark]:rounded [&_mark]:bg-emerald-200/70 [&_mark]:px-0.5 [&_mark]:text-inherit dark:[&_mark]:bg-emerald-700/50">
                {isJob ? (
                  <Highlight attribute="title" hit={hit} />
                ) : (
                  <Highlight attribute="headline" hit={hit} />
                )}
              </div>
              {hit.summary && (
                <p className="line-clamp-1 text-xs text-stone-500 dark:text-zinc-400 [&_mark]:bg-emerald-200/60 [&_mark]:text-inherit dark:[&_mark]:bg-emerald-700/40">
                  <Highlight attribute="summary" hit={hit} />
                </p>
              )}
            </div>
            <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-stone-400 group-hover:text-emerald-700 dark:text-zinc-500 dark:group-hover:text-emerald-400" />
          </>
        );

        return (
          <li key={hit.objectID}>
            {internalHref ? (
              <Link
                href={internalHref}
                onClick={onClose}
                className="group flex items-start justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-stone-50 dark:hover:bg-zinc-800/60"
              >
                {rowBody}
              </Link>
            ) : (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onClose}
                className="group flex items-start justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-stone-50 dark:hover:bg-zinc-800/60"
              >
                {rowBody}
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function SupabaseFallbackSearch({
  scope,
  inputRef,
  onClose,
}: {
  scope: SearchScope;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<FallbackResult[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const qParam = trimmed ? `?q=${encodeURIComponent(trimmed)}` : "";
        const [articlesRes, jobsRes] = await Promise.all([
          scope === "job"
            ? Promise.resolve(null)
            : fetch(`/api/articles${qParam}`).then((r) =>
                r.ok ? (r.json() as Promise<ArticlesApiResponse>) : null
              ),
          scope === "news"
            ? Promise.resolve(null)
            : fetch(`/api/jobs${qParam}`).then((r) =>
                r.ok ? (r.json() as Promise<JobsApiResponse>) : null
              ),
        ]);

        const combined: FallbackResult[] = [];
        for (const a of (articlesRes?.articles ?? []).slice(0, 6)) {
          combined.push({
            id: `article_${a.id}`,
            record_type: "news",
            slug: a.slug ?? null,
            title: a.headline,
            summary: a.summary,
            tag: a.district,
            url: a.original_url,
          });
        }
        for (const j of (jobsRes?.jobs ?? []).slice(0, 6)) {
          combined.push({
            id: `job_${j.id}`,
            record_type: "job",
            slug: j.slug ?? null,
            title: j.title,
            summary: j.summary,
            tag: j.organization,
            url: j.apply_url,
          });
        }
        setResults(combined);
      } finally {
        setLoading(false);
      }
    }, 200);

    return () => clearTimeout(timer);
  }, [query, scope]);

  return (
    <>
      <div className="flex items-center gap-3 border-b border-stone-200 px-5 py-3.5 dark:border-zinc-800">
        <Search className="h-4 w-4 shrink-0 text-stone-400 dark:text-zinc-500" />
        <input
          ref={inputRef}
          id="global-search-fallback"
          name="global_q"
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search Uttarakhand news, districts, UKPSC, UKSSSC..."
          aria-label="Global search"
          className="w-full bg-transparent text-sm text-stone-900 placeholder-stone-400 focus:outline-none dark:text-zinc-100 dark:placeholder-zinc-500"
        />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close search"
          className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="max-h-[60vh] overflow-y-auto">
        {loading && (
          <div className="px-6 py-10 text-center text-sm text-stone-500 dark:text-zinc-400">
            Searching...
          </div>
        )}
        {!loading && results.length === 0 && (
          <div className="px-6 py-12 text-center text-sm text-stone-500 dark:text-zinc-400">
            No matching results found.
          </div>
        )}
        {!loading && results.length > 0 && (
          <ul className="divide-y divide-stone-100 dark:divide-zinc-800">
            {results.map((item) => {
              const isJob = item.record_type === "job";
              const internalHref = isJob
                ? item.slug
                  ? `/jobs/${encodeURIComponent(item.slug)}`
                  : null
                : item.slug
                  ? `/news/${encodeURIComponent(item.slug)}`
                  : null;
              const rowBody = (
                <>
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-[11px]">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
                          isJob
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                            : "bg-sky-50 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300"
                        }`}
                      >
                        {isJob ? (
                          <BriefcaseBusiness className="h-3 w-3" />
                        ) : (
                          <Newspaper className="h-3 w-3" />
                        )}
                        {isJob ? "Govt Job" : "News"}
                      </span>
                      <span className="font-medium text-stone-500 dark:text-zinc-400">
                        {item.tag}
                      </span>
                    </div>
                    <div className="font-serif text-sm font-bold text-stone-900 group-hover:text-emerald-800 dark:text-zinc-100 dark:group-hover:text-emerald-400">
                      {item.title}
                    </div>
                    <p className="line-clamp-1 text-xs text-stone-500 dark:text-zinc-400">
                      {item.summary}
                    </p>
                  </div>
                  <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-stone-400 group-hover:text-emerald-700 dark:text-zinc-500 dark:group-hover:text-emerald-400" />
                </>
              );
              return (
                <li key={item.id}>
                  {internalHref ? (
                    <Link
                      href={internalHref}
                      onClick={onClose}
                      className="group flex items-start justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-stone-50 dark:hover:bg-zinc-800/60"
                    >
                      {rowBody}
                    </Link>
                  ) : (
                    <a
                      href={safeExternalUrl(item.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={onClose}
                      className="group flex items-start justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-stone-50 dark:hover:bg-zinc-800/60"
                    >
                      {rowBody}
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
}

export function GlobalSearchModal({ open, onClose }: GlobalSearchModalProps) {
  const [scope, setScope] = useState<SearchScope>("all");
  const inputRef = useRef<HTMLInputElement>(null);

  const searchClient = useMemo(() => {
    if (!IS_ALGOLIA_ENABLED) return null;
    return algoliasearch(ALGOLIA_APP_ID, ALGOLIA_SEARCH_KEY);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const id = requestAnimationFrame(() => inputRef.current?.focus());

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      cancelAnimationFrame(id);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const filterExpr =
    scope === "all" ? "" : `record_type:${scope}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Global search"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center bg-stone-950/60 p-4 pt-16 backdrop-blur-sm dark:bg-black/75 sm:pt-24"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
      >
        {/* Filter pills */}
        <div className="flex items-center justify-between gap-2 border-b border-stone-100 bg-stone-50/70 px-5 py-2.5 dark:border-zinc-800/80 dark:bg-zinc-950/50">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: "all", label: "All" },
                { id: "news", label: "News" },
                { id: "job", label: "Govt Jobs" },
              ] as const
            ).map((pill) => {
              const active = scope === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setScope(pill.id)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? "bg-stone-900 text-stone-50 dark:bg-zinc-100 dark:text-zinc-900"
                      : "text-stone-600 hover:bg-stone-200/70 dark:text-zinc-400 dark:hover:bg-zinc-800"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
          <span className="text-[10px] font-medium uppercase tracking-wider text-stone-400 dark:text-zinc-500">
            {IS_ALGOLIA_ENABLED ? "Algolia Instant" : "Live Search"} · ESC
          </span>
        </div>

        {searchClient ? (
          <InstantSearch
            searchClient={searchClient}
            indexName={ALGOLIA_INDEX_NAME}
          >
            <Configure hitsPerPage={10} filters={filterExpr} />
            <div className="flex items-center gap-3 border-b border-stone-200 px-5 py-3.5 dark:border-zinc-800">
              <Search className="h-4 w-4 shrink-0 text-stone-400 dark:text-zinc-500" />
              <AlgoliaSearchInput inputRef={inputRef} />
              <button
                type="button"
                onClick={onClose}
                aria-label="Close search"
                className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto">
              <AlgoliaHitList onClose={onClose} />
            </div>
          </InstantSearch>
        ) : (
          <SupabaseFallbackSearch
            scope={scope}
            inputRef={inputRef}
            onClose={onClose}
          />
        )}
      </div>
    </div>
  );
}
