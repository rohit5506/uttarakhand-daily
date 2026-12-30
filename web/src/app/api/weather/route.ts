import { NextResponse } from "next/server";

import { checkRateLimit } from "@/lib/ratelimit";
import { redisGet, redisSet } from "@/lib/redis";

export const dynamic = "force-dynamic";

const WEATHER_CACHE_KEY = "weather:current";
const WEATHER_TTL_SECONDS = 1800; // 30 minutes

const CITIES = [
  { name: "Haldwani", nameHi: "हल्द्वानी", lat: 29.2183, lon: 79.513 },
  { name: "Nainital", nameHi: "नैनीताल", lat: 29.3919, lon: 79.4542 },
  { name: "Dehradun", nameHi: "देहरादून", lat: 30.3165, lon: 78.0322 },
] as const;

export interface CityWeather {
  name: string;
  nameHi: string;
  temperature: number;
  weatherCode: number;
}

export async function GET(request: Request) {
  const limited = await checkRateLimit(request);
  if (limited) return limited;

  try {
    const cached = await redisGet<CityWeather[]>(WEATHER_CACHE_KEY);
    if (cached && cached.length > 0) {
      return NextResponse.json(
        { cities: cached, cache: "HIT" },
        { headers: { "X-Cache": "HIT" } }
      );
    }

    const lats = CITIES.map((c) => c.lat).join(",");
    const lons = CITIES.map((c) => c.lon).join(",");
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&current=temperature_2m,weather_code&timezone=Asia%2FKolkata`;

    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });

    if (!response.ok) {
      throw new Error(`Open-Meteo responded with ${response.status}`);
    }

    const raw = (await response.json()) as
      | Array<{ current?: { temperature_2m?: number; weather_code?: number } }>
      | { current?: { temperature_2m?: number; weather_code?: number } };

    const list = Array.isArray(raw) ? raw : [raw];
    const cities: CityWeather[] = CITIES.map((city, idx) => ({
      name: city.name,
      nameHi: city.nameHi,
      temperature: Math.round(list[idx]?.current?.temperature_2m ?? 0),
      weatherCode: Number(list[idx]?.current?.weather_code ?? 0),
    }));

    await redisSet(WEATHER_CACHE_KEY, cities, WEATHER_TTL_SECONDS);

    return NextResponse.json(
      { cities, cache: "MISS" },
      { headers: { "X-Cache": "MISS" } }
    );
  } catch (error) {
    console.warn("[api/weather] Weather fetch failed:", error);
    return NextResponse.json(
      { cities: [], cache: "BYPASS" },
      { headers: { "X-Cache": "BYPASS" } }
    );
  }
}
