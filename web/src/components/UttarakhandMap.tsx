"use client";

import { MapPin } from "lucide-react";
import { useState } from "react";

import type { Lang } from "@/lib/types";

interface DistrictShape {
  name: string;
  shortLabel: string;
  division: "Garhwal" | "Kumaon";
  path: string;
  cx: number;
  cy: number;
}

/**
 * Clean geographic schematic SVG map of Uttarakhand's 13 districts
 * arranged west-to-east across Garhwal (left) and Kumaon (right).
 */
const DISTRICT_SHAPES: readonly DistrictShape[] = [
  // --- GARHWAL DIVISION ---
  {
    name: "Uttarkashi",
    shortLabel: "Uttarkashi",
    division: "Garhwal",
    path: "M108,86 L205,40 L315,72 L305,152 L222,162 L145,142 L95,126 Z",
    cx: 210,
    cy: 112,
  },
  {
    name: "Dehradun",
    shortLabel: "Dehradun",
    division: "Garhwal",
    path: "M58,162 L95,126 L145,142 L152,226 L112,262 L62,238 L44,196 Z",
    cx: 102,
    cy: 196,
  },
  {
    name: "Tehri Garhwal",
    shortLabel: "Tehri",
    division: "Garhwal",
    path: "M145,142 L222,162 L248,224 L196,264 L152,226 Z",
    cx: 192,
    cy: 204,
  },
  {
    name: "Rudraprayag",
    shortLabel: "Rudraprayag",
    division: "Garhwal",
    path: "M222,162 L305,152 L322,228 L272,248 L248,224 Z",
    cx: 278,
    cy: 198,
  },
  {
    name: "Chamoli",
    shortLabel: "Chamoli",
    division: "Garhwal",
    path: "M305,152 L315,72 L408,96 L432,188 L372,258 L322,228 Z",
    cx: 368,
    cy: 170,
  },
  {
    name: "Haridwar",
    shortLabel: "Haridwar",
    division: "Garhwal",
    path: "M62,238 L112,262 L152,226 L168,308 L108,332 L58,298 Z",
    cx: 112,
    cy: 286,
  },
  {
    name: "Pauri Garhwal",
    shortLabel: "Pauri Garhwal",
    division: "Garhwal",
    path: "M152,226 L196,264 L248,224 L272,248 L322,228 L336,308 L266,350 L182,340 L168,308 Z",
    cx: 242,
    cy: 294,
  },

  // --- KUMAON DIVISION ---
  {
    name: "Pithoragarh",
    shortLabel: "Pithoragarh",
    division: "Kumaon",
    path: "M408,96 L496,86 L584,124 L608,214 L538,274 L486,256 L472,184 L432,188 Z",
    cx: 520,
    cy: 184,
  },
  {
    name: "Bageshwar",
    shortLabel: "Bageshwar",
    division: "Kumaon",
    path: "M372,258 L432,188 L472,184 L486,256 L434,274 L394,274 Z",
    cx: 434,
    cy: 236,
  },
  {
    name: "Almora",
    shortLabel: "Almora",
    division: "Kumaon",
    path: "M322,228 L372,258 L394,274 L434,274 L486,256 L496,318 L432,334 L336,308 Z",
    cx: 406,
    cy: 296,
  },
  {
    name: "Champawat",
    shortLabel: "Champawat",
    division: "Kumaon",
    path: "M486,256 L538,274 L582,318 L554,376 L492,366 L496,318 Z",
    cx: 534,
    cy: 324,
  },
  {
    name: "Nainital",
    shortLabel: "Nainital",
    division: "Kumaon",
    path: "M336,308 L432,334 L496,318 L492,366 L446,396 L354,382 L298,350 L266,350 Z",
    cx: 414,
    cy: 358,
  },
  {
    name: "Udham Singh Nagar",
    shortLabel: "U.S. Nagar",
    division: "Kumaon",
    path: "M266,350 L298,350 L354,382 L446,396 L492,366 L554,376 L546,422 L408,432 L288,412 Z",
    cx: 412,
    cy: 406,
  },
];

function getHeatFillClass(count: number, isSelected: boolean): string {
  if (isSelected) {
    return "fill-emerald-600 dark:fill-emerald-500 stroke-emerald-900 dark:stroke-emerald-200";
  }
  if (count >= 6) {
    return "fill-emerald-500/80 dark:fill-emerald-600/80 stroke-white dark:stroke-zinc-950";
  }
  if (count >= 3) {
    return "fill-emerald-300/85 dark:fill-emerald-700/75 stroke-white dark:stroke-zinc-950";
  }
  if (count >= 1) {
    return "fill-emerald-100 dark:fill-emerald-900/65 stroke-white dark:stroke-zinc-950";
  }
  return "fill-stone-200/80 dark:fill-zinc-800/85 stroke-white dark:stroke-zinc-950";
}

function getLabelClass(count: number, isSelected: boolean): string {
  if (isSelected || count >= 6) {
    return "fill-white dark:fill-zinc-50";
  }
  if (count >= 3) {
    return "fill-emerald-950 dark:fill-emerald-50";
  }
  return "fill-stone-800 dark:fill-zinc-200";
}

interface UttarakhandMapProps {
  counts: Record<string, number>;
  selectedDistrict: string | null;
  onSelectDistrict: (district: string) => void;
  lang?: Lang;
}

export function UttarakhandMap({
  counts,
  selectedDistrict,
  onSelectDistrict,
  lang = "en",
}: UttarakhandMapProps) {
  const [hovered, setHovered] = useState<DistrictShape | null>(null);

  return (
    <div className="space-y-4">
      {/* Desktop interactive SVG map */}
      <div className="relative hidden overflow-hidden rounded-2xl border border-stone-200/80 bg-white p-4 shadow-sm dark:border-zinc-800/80 dark:bg-zinc-900/80 md:block sm:p-6">
        <div className="mb-3 flex items-center justify-between text-xs text-stone-500 dark:text-zinc-400">
          <div className="flex items-center gap-4">
            <span className="font-semibold uppercase tracking-wider text-stone-600 dark:text-zinc-300">
              {lang === "hi" ? "गढ़वाल मंडल" : "Garhwal"}
            </span>
            <span className="text-stone-300 dark:text-zinc-700">|</span>
            <span className="font-semibold uppercase tracking-wider text-stone-600 dark:text-zinc-300">
              {lang === "hi" ? "कुमाऊं मंडल" : "Kumaon"}
            </span>
          </div>
          <div className="flex items-center gap-2 text-[11px]">
            <span>{lang === "hi" ? "कम" : "0"}</span>
            <span className="h-2.5 w-2.5 rounded-sm bg-stone-200 dark:bg-zinc-800" />
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-100 dark:bg-emerald-900/70" />
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-300 dark:bg-emerald-700" />
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500 dark:bg-emerald-500" />
            <span>{lang === "hi" ? "अधिक" : "6+"}</span>
          </div>
        </div>

        <svg
          viewBox="0 0 650 470"
          className="mx-auto h-auto w-full max-w-3xl select-none"
          role="img"
          aria-label="Interactive map of Uttarakhand's 13 districts"
        >
          {DISTRICT_SHAPES.map((district) => {
            const count = counts[district.name] ?? 0;
            const isSelected = selectedDistrict === district.name;
            const isHovered = hovered?.name === district.name;

            return (
              <g
                key={district.name}
                onClick={() => onSelectDistrict(district.name)}
                onMouseEnter={() => setHovered(district)}
                onMouseLeave={() => setHovered(null)}
                className="cursor-pointer transition-opacity duration-150"
                style={{ opacity: hovered && !isHovered && !isSelected ? 0.78 : 1 }}
              >
                <path
                  d={district.path}
                  strokeWidth={isSelected || isHovered ? 2.5 : 1.75}
                  className={`transition-all duration-150 ${getHeatFillClass(
                    count,
                    isSelected
                  )}`}
                />
                <text
                  x={district.cx}
                  y={district.cy - 4}
                  textAnchor="middle"
                  className={`pointer-events-none text-[11px] font-semibold ${getLabelClass(
                    count,
                    isSelected
                  )}`}
                >
                  {district.shortLabel}
                </text>
                <text
                  x={district.cx}
                  y={district.cy + 11}
                  textAnchor="middle"
                  className={`pointer-events-none text-[10px] font-medium opacity-85 ${getLabelClass(
                    count,
                    isSelected
                  )}`}
                >
                  ({count})
                </text>
              </g>
            );
          })}
        </svg>

        {/* Hover tooltip banner */}
        {hovered && (
          <div className="pointer-events-none absolute right-5 top-14 rounded-xl border border-stone-200 bg-white/95 px-3.5 py-2 text-xs shadow-md backdrop-blur-sm dark:border-zinc-700 dark:bg-zinc-900/95">
            <div className="font-serif text-sm font-bold text-stone-900 dark:text-zinc-50">
              {hovered.name}
            </div>
            <div className="text-stone-500 dark:text-zinc-400">
              {hovered.division} ·{" "}
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                {counts[hovered.name] ?? 0}{" "}
                {(counts[hovered.name] ?? 0) === 1 ? "article" : "articles"}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Mobile-friendly 13-district grid fallback */}
      <div className="grid grid-cols-2 gap-2.5 md:hidden">
        {DISTRICT_SHAPES.map((district) => {
          const count = counts[district.name] ?? 0;
          const isSelected = selectedDistrict === district.name;
          return (
            <button
              key={district.name}
              type="button"
              onClick={() => onSelectDistrict(district.name)}
              className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs transition-colors ${
                isSelected
                  ? "border-emerald-600 bg-emerald-50 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-100"
                  : "border-stone-200 bg-white text-stone-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
              }`}
            >
              <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
                <MapPin className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="truncate">{district.shortLabel}</span>
              </span>
              <span className="ml-2 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-stone-700 dark:bg-zinc-800 dark:text-zinc-300">
                {count}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
