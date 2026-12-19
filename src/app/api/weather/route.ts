import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { cacheGet, cacheSet } from "@/lib/serverCache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Current weather for the Device bar (Open-Meteo: free, no key). Cached ~10 min per ~10 km grid. */
export type WeatherNow = { ok: true; tempC: number; code: number; isDay: boolean; at: string };

const CACHE = "weather-now";
const TTL = 10 * 60_000;

export async function GET(req: NextRequest) {
  const limited = rateLimit(req, "weather", 60, 60_000);
  if (limited) return limited;
  const lat = Number(req.nextUrl.searchParams.get("lat"));
  const lng = Number(req.nextUrl.searchParams.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return NextResponse.json({ error: "Invalid coordinates" }, { status: 400, headers: { "Cache-Control": "no-store", "CDN-Cache-Control": "no-store" } });
  }
  const key = `${lat.toFixed(1)},${lng.toFixed(1)}`;
  const hit = cacheGet<WeatherNow>(CACHE, key, TTL);
  const weatherHeaders = {
    "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    "CDN-Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    "Vercel-CDN-Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
  };
  if (hit) return NextResponse.json(hit, { headers: weatherHeaders });
  try {
    const u = new URL("https://api.open-meteo.com/v1/forecast");
    u.searchParams.set("latitude", lat.toFixed(3));
    u.searchParams.set("longitude", lng.toFixed(3));
    u.searchParams.set("current", "temperature_2m,weather_code,is_day");
    const res = await fetch(u.toString(), { signal: AbortSignal.timeout(8_000), next: { revalidate: 300 } });
    if (!res.ok) return NextResponse.json({ error: "Weather unavailable" }, { status: 502, headers: { "Cache-Control": "no-store", "CDN-Cache-Control": "no-store" } });
    const j = (await res.json()) as { current?: { temperature_2m?: number; weather_code?: number; is_day?: number; time?: string } };
    const c = j.current;
    if (!c || typeof c.temperature_2m !== "number") return NextResponse.json({ error: "Weather unavailable" }, { status: 502, headers: { "Cache-Control": "no-store", "CDN-Cache-Control": "no-store" } });
    const out: WeatherNow = { ok: true, tempC: Math.round(c.temperature_2m * 10) / 10, code: c.weather_code ?? 0, isDay: c.is_day !== 0, at: new Date().toISOString() };
    cacheSet(CACHE, key, out);
    return NextResponse.json(out, { headers: weatherHeaders });
  } catch {
    return NextResponse.json({ error: "Weather unavailable" }, { status: 502, headers: { "Cache-Control": "no-store", "CDN-Cache-Control": "no-store" } });
  }
}
