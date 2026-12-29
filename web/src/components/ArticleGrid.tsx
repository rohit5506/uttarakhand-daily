import type { Article, Lang } from "@/lib/types";
import { ArticleCard } from "./ArticleCard";

interface ArticleGridProps {
  articles: Article[];
  onSelectArticle: (article: Article) => void;
  lang?: Lang;
}

export function ArticleGrid({
  articles,
  onSelectArticle,
  lang = "en",
}: ArticleGridProps) {
  if (articles.length === 0) return null;

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
      {articles.map((article) => (
        <ArticleCard
          key={article.id}
          article={article}
          onSelect={onSelectArticle}
          lang={lang}
        />
      ))}
    </div>
  );
}

export function FeedSkeleton() {
  return (
    <div className="space-y-8" aria-label="Loading news feed">
      <div className="grid overflow-hidden rounded-2xl border border-stone-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 lg:grid-cols-12">
        <div className="aspect-[16/10] animate-pulse bg-stone-200 dark:bg-zinc-800 lg:col-span-7 lg:min-h-[340px]" />
        <div className="space-y-4 p-6 sm:p-8 lg:col-span-5">
          <div className="flex gap-2">
            <div className="h-5 w-20 animate-pulse rounded-full bg-stone-200 dark:bg-zinc-800" />
            <div className="h-5 w-16 animate-pulse rounded-full bg-stone-200 dark:bg-zinc-800" />
          </div>
          <div className="h-7 w-full animate-pulse rounded bg-stone-200 dark:bg-zinc-800" />
          <div className="h-7 w-4/5 animate-pulse rounded bg-stone-200 dark:bg-zinc-800" />
          <div className="space-y-2 pt-2">
            <div className="h-4 w-full animate-pulse rounded bg-stone-200 dark:bg-zinc-800" />
            <div className="h-4 w-11/12 animate-pulse rounded bg-stone-200 dark:bg-zinc-800" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((item) => (
          <div
            key={item}
            className="overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div className="aspect-[16/9] animate-pulse bg-stone-200 dark:bg-zinc-800" />
            <div className="space-y-3 p-5">
              <div className="h-5 w-24 animate-pulse rounded-full bg-stone-200 dark:bg-zinc-800" />
              <div className="h-5 w-full animate-pulse rounded bg-stone-200 dark:bg-zinc-800" />
              <div className="h-5 w-3/4 animate-pulse rounded bg-stone-200 dark:bg-zinc-800" />
              <div className="h-4 w-full animate-pulse rounded bg-stone-200 dark:bg-zinc-800" />
              <div className="h-4 w-2/3 animate-pulse rounded bg-stone-200 dark:bg-zinc-800" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
