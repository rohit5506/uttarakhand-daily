"use client";

import { Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { captureEvent } from "@/lib/analytics";
import type { Lang } from "@/lib/types";
import { GlobalSearchModal } from "./GlobalSearchModal";
import { ShikharSetuMark } from "./ShikharSetuLogo";
import { ThemeToggle } from "./ThemeToggle";

interface NavbarProps {
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  lang?: Lang;
  onLangChange?: (lang: Lang) => void;
}

const NAV_ITEMS = [
  { href: "/", label: "News" },
  { href: "/jobs", label: "Govt Jobs" },
] as const;

export function Navbar({
  searchQuery = "",
  onSearchChange,
  searchPlaceholder = "Search headlines, districts...",
  lang,
  onLangChange,
}: NavbarProps) {
  const pathname = usePathname();
  const [formattedDate, setFormattedDate] = useState<string>("");
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);

  const openGlobalSearch = (source: string) => {
    setGlobalSearchOpen(true);
    captureEvent("search_used", { source });
  };

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setGlobalSearchOpen((prev) => {
          if (!prev) captureEvent("search_used", { source: "keyboard_shortcut" });
          return !prev;
        });
      }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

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
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3.5 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-5">
            <Link href="/" className="flex items-center gap-3 focus:outline-none">
              <ShikharSetuMark size={40} />
              <div>
                <h1 className="font-serif text-xl font-bold leading-tight tracking-tight sm:text-2xl">
                  {lang === "hi" ? (
                    <span className="text-zinc-900 dark:text-zinc-50">शिखरसेतु</span>
                  ) : (
                    <>
                      <span className="text-zinc-900 dark:text-zinc-50">Shikhar</span>
                      <span className="text-amber-600 dark:text-amber-400">Setu</span>
                    </>
                  )}
                </h1>
                <p className="text-xs font-medium text-stone-500 dark:text-zinc-400">
                  {formattedDate || "Independent Uttarakhand Portal"}
                </p>
              </div>
            </Link>

            <nav
              aria-label="Primary navigation"
              className="hidden items-center gap-1 rounded-full border border-stone-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900 sm:flex"
            >
              {NAV_ITEMS.map((item) => {
                const isActive =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname?.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`rounded-full px-3.5 py-1 text-xs font-semibold transition-colors ${
                      isActive
                        ? "bg-stone-900 text-stone-50 dark:bg-zinc-100 dark:text-zinc-900"
                        : "text-stone-600 hover:bg-stone-100 hover:text-stone-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2 md:hidden">
            {lang && onLangChange && (
              <div
                role="group"
                aria-label="Language switch"
                className="inline-flex items-center rounded-full border border-stone-200 bg-white p-0.5 text-[11px] font-semibold dark:border-zinc-800 dark:bg-zinc-900"
              >
                <button
                  type="button"
                  onClick={() => onLangChange("en")}
                  className={`rounded-full px-2 py-1 transition-colors ${
                    lang === "en"
                      ? "bg-stone-900 text-stone-50 dark:bg-zinc-100 dark:text-zinc-900"
                      : "text-stone-500 dark:text-zinc-400"
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => onLangChange("hi")}
                  className={`rounded-full px-2 py-1 transition-colors ${
                    lang === "hi"
                      ? "bg-stone-900 text-stone-50 dark:bg-zinc-100 dark:text-zinc-900"
                      : "text-stone-500 dark:text-zinc-400"
                  }`}
                >
                  हिं
                </button>
              </div>
            )}
            <ThemeToggle />
          </div>
        </div>

        {/* Mobile navigation row */}
        <nav
          aria-label="Mobile navigation"
          className="flex items-center gap-1.5 sm:hidden"
        >
          {NAV_ITEMS.map((item) => {
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname?.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-full border px-3.5 py-1 text-xs font-semibold transition-colors ${
                  isActive
                    ? "border-stone-900 bg-stone-900 text-stone-50 dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                    : "border-stone-200 bg-white text-stone-600 hover:bg-stone-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-3">
          <div className="relative flex-1 md:w-72 lg:w-80">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400 dark:text-zinc-500"
              aria-hidden="true"
            />
            <input
              id="portal-search"
              name="q"
              type="text"
              readOnly
              value={searchQuery}
              onClick={() => openGlobalSearch("search_bar")}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " " || e.key.length === 1) {
                  e.preventDefault();
                  openGlobalSearch("search_bar");
                }
              }}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="w-full cursor-pointer rounded-full border border-stone-200 bg-white py-2 pl-9 pr-14 text-sm text-stone-900 placeholder-stone-400 shadow-sm transition-colors hover:border-emerald-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder-zinc-500 dark:hover:border-emerald-600 dark:focus:border-emerald-500 dark:focus:ring-emerald-500/20"
            />
            {searchQuery && onSearchChange ? (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openGlobalSearch("shortcut_button")}
                title="Open instant search (Ctrl+K)"
                className="absolute right-2.5 top-1/2 hidden -translate-y-1/2 items-center rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 text-[10px] font-semibold text-stone-500 transition-colors hover:border-stone-300 hover:text-stone-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200 sm:inline-flex"
              >
                ⌘K
              </button>
            )}
          </div>

          <div className="hidden items-center gap-2 md:flex">
            {lang && onLangChange && (
              <div
                role="group"
                aria-label="Language switch"
                className="inline-flex items-center rounded-full border border-stone-200 bg-white p-0.5 text-xs font-semibold dark:border-zinc-800 dark:bg-zinc-900"
              >
                <button
                  type="button"
                  onClick={() => onLangChange("en")}
                  className={`rounded-full px-2.5 py-1 transition-colors ${
                    lang === "en"
                      ? "bg-stone-900 text-stone-50 dark:bg-zinc-100 dark:text-zinc-900"
                      : "text-stone-600 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => onLangChange("hi")}
                  className={`rounded-full px-2.5 py-1 transition-colors ${
                    lang === "hi"
                      ? "bg-stone-900 text-stone-50 dark:bg-zinc-100 dark:text-zinc-900"
                      : "text-stone-600 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                  }`}
                >
                  हिंदी
                </button>
              </div>
            )}
            <ThemeToggle />
          </div>
        </div>
      </div>

      <GlobalSearchModal
        open={globalSearchOpen}
        onClose={() => setGlobalSearchOpen(false)}
      />
    </header>
  );
}
