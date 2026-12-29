"use client";

import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Sun,
} from "lucide-react";
import { useEffect, useState } from "react";

import type { Lang } from "@/lib/types";

interface CityWeather {
  name: string;
  nameHi: string;
  temperature: number;
  weatherCode: number;
}

function getWeatherMeta(code: number): {
  label: string;
  Icon: typeof Sun;
  colorClass: string;
} {
  if (code === 0) {
    return {
      label: "Clear",
      Icon: Sun,
      colorClass: "text-amber-500 dark:text-amber-400",
    };
  }
  if (code >= 1 && code <= 3) {
    return {
      label: "Cloudy",
      Icon: Cloud,
      colorClass: "text-stone-500 dark:text-zinc-400",
    };
  }
  if (code === 45 || code === 48) {
    return {
      label: "Fog",
      Icon: CloudFog,
      colorClass: "text-slate-500 dark:text-slate-400",
    };
  }
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return {
      label: "Rain",
      Icon: CloudRain,
      colorClass: "text-sky-600 dark:text-sky-400",
    };
  }
  if ((code >= 71 && code <= 77) || (code >= 85 && code <= 86)) {
    return {
      label: "Snow",
      Icon: CloudSnow,
      colorClass: "text-cyan-600 dark:text-cyan-300",
    };
  }
  if (code >= 95) {
    return {
      label: "Storm",
      Icon: CloudLightning,
      colorClass: "text-indigo-600 dark:text-indigo-400",
    };
  }
  return {
    label: "Clear",
    Icon: Sun,
    colorClass: "text-amber-500 dark:text-amber-400",
  };
}

interface WeatherStripProps {
  lang?: Lang;
}

export function WeatherStrip({ lang = "en" }: WeatherStripProps) {
  const [cities, setCities] = useState<CityWeather[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/weather")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.cities) && data.cities.length > 0) {
          setCities(data.cities as CityWeather[]);
        }
      })
      .catch(() => {
        // Weather strip is optional; fail silently
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (cities.length === 0) return null;

  return (
    <div
      aria-label="Live Uttarakhand weather"
      className="no-scrollbar mb-5 flex items-center gap-3 overflow-x-auto rounded-xl border border-stone-200/80 bg-white/80 px-4 py-2 text-xs shadow-sm dark:border-zinc-800/80 dark:bg-zinc-900/70"
    >
      <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-400 dark:text-zinc-500">
        {lang === "hi" ? "मौसम" : "Weather"}
      </span>
      <span className="h-3 w-px shrink-0 bg-stone-200 dark:bg-zinc-800" />
      <div className="flex items-center gap-4">
        {cities.map((city) => {
          const { label, Icon, colorClass } = getWeatherMeta(city.weatherCode);
          return (
            <div
              key={city.name}
              className="inline-flex shrink-0 items-center gap-1.5 text-stone-700 dark:text-zinc-300"
            >
              <Icon className={`h-3.5 w-3.5 ${colorClass}`} aria-hidden="true" />
              <span className="font-semibold text-stone-900 dark:text-zinc-100">
                {lang === "hi" ? city.nameHi : city.name}
              </span>
              <span className="tabular-nums font-medium">
                {city.temperature}°C
              </span>
              <span className="hidden text-stone-400 dark:text-zinc-500 sm:inline">
                {label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
