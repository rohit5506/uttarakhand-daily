"use client";

import { Calculator, ImageDown } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { AgeCalculator } from "./AgeCalculator";
import { PhotoResizer } from "./PhotoResizer";

type ToolTab = "age" | "resizer";

export function JobsToolsShell() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const rawTab = searchParams.get("tab");
  const activeTab: ToolTab = rawTab === "resizer" ? "resizer" : "age";

  const switchTab = (nextTab: ToolTab) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", nextTab);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label="Candidate tools"
        className="inline-flex w-full rounded-2xl border border-stone-200 bg-white p-1 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:w-auto"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "age"}
          onClick={() => switchTab("age")}
          className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors sm:flex-none sm:text-sm ${
            activeTab === "age"
              ? "bg-zinc-900 text-stone-50 dark:bg-amber-500 dark:text-zinc-950"
              : "text-stone-600 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-100"
          }`}
        >
          <Calculator className="h-4 w-4 shrink-0" />
          <span className="truncate">Age &amp; Eligibility</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "resizer"}
          onClick={() => switchTab("resizer")}
          className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors sm:flex-none sm:text-sm ${
            activeTab === "resizer"
              ? "bg-zinc-900 text-stone-50 dark:bg-amber-500 dark:text-zinc-950"
              : "text-stone-600 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-100"
          }`}
        >
          <ImageDown className="h-4 w-4 shrink-0" />
          <span className="truncate">Photo &amp; Signature</span>
        </button>
      </div>

      {activeTab === "age" ? <AgeCalculator /> : <PhotoResizer />}
    </div>
  );
}
