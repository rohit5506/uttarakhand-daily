"use client";

import { Mountain, Search, X } from "lucide-react";
import { useEffect, useState } from "react";

import { ThemeToggle } from "./ThemeToggle";

interface NavbarProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
}

export function Navbar({ searchQuery, onSearchChange }: NavbarProps) {
  const [formattedDate, setFormattedDate] = useState<string>("");

  useEffect(() => {
    const today = new Date();
    setFormattedDate(
      today.toLocaleDateString("en-IN", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      })
    );
  }, []);

  return (
    <header className="sticky top-0 z-30 border-b border-stone-200 bg-stone-50/90 backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-950/90">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3.5 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-800 text-stone-50 shadow-sm dark:bg-emerald-700 dark:text-zinc-50">
              <Mountain className="h-5 w-5" />
            </span>
            <div>
              <h1 className="font-serif text-2xl font-bold leading-tight tracking-tight text-stone-900 dark:text-zinc-50">
                Uttarakhand Daily
              </h1>
              <p className="text-xs font-medium text-stone-500 dark:text-zinc-400">
                {formattedDate || "Curated News from Devbhoomi"}
              </p>
            </div>
          </div>

          <div className="md:hidden">
            <ThemeToggle />
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative flex-1 md:w-80 lg:w-96">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400 dark:text-zinc-500"
              aria-hidden="true"
            />
            <input
              id="news-search"
              name="q"
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search headlines, districts..."
              aria-label="Search Uttarakhand Daily news"
              className="w-full rounded-full border border-stone-200 bg-white py-2 pl-9 pr-9 text-sm text-stone-900 placeholder-stone-400 shadow-sm transition-colors focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder-zinc-500 dark:focus:border-emerald-500 dark:focus:ring-emerald-500/20"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="hidden md:block">
            <ThemeToggle />
          </div>
        </div>
      </div>
    </header>
  );
}
