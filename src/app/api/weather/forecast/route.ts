import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { parseForecast } from "@/lib/weatherForecast";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const limited = rateLimit(req, "weather-forecast", 40, 60_000);
  if (limited) return limited;
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  const latIn = Number(req.nextUrl.searchParams.get("lat"));
  const lngIn = Number(req.nextUrl.searchParams.get("lng"));
  const named = (req.nextUrl.searchParams.get("name") ?? "").trim().slice(0, 80);
  const countryIn = (req.nextUrl.searchParams.get("country") ?? "").trim().slice(0, 80);
  let name = named || "Here";
  let country = countryIn;
  let lat = latIn;
  let lng = lngIn;
  try {
    if (q) {
      const geo = new URL("https://geocoding-api.open-meteo.com/v1/search");
      geo.searchParams.set("name", q);
      geo.searchParams.set("count", "1");
      geo.searchParams.set("language", "en");
      const found = await fetch(geo, { signal: AbortSignal.timeout(8_000) });
      if (!found.ok) return NextResponse.json({ error: "Place search is unavailable" }, { status: 502 });
      const body = (await found.json()) as { results?: { name?: string; country?: string; latitude?: number; longitude?: number }[] };
      const hit = body.results?.[0];
      if (!hit || typeof hit.latitude !== "number" || typeof hit.longitude !== "number") {
        return NextResponse.json({ error: "No place matched that name" }, { status: 404 });
      }
      name = hit.name || q;
      country = hit.country || "";
      lat = hit.latitude;
      lng = hit.longitude;
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return NextResponse.json({ error: "Search for a place or use this device's location" }, { status: 400 });
    }
    const forecast = new URL("https://api.open-meteo.com/v1/forecast");
    forecast.searchParams.set("latitude", lat.toFixed(3));
    forecast.searchParams.set("longitude", lng.toFixed(3));
    forecast.searchParams.set("current", "temperature_2m,weather_code,is_day");
    forecast.searchParams.set("hourly", "temperature_2m,weather_code");
    forecast.searchParams.set("daily", "weather_code,temperature_2m_max,temperature_2m_min");
    forecast.searchParams.set("forecast_days", "7");
    forecast.searchParams.set("timezone", "auto");
    const res = await fetch(forecast, { signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return NextResponse.json({ error: "Weather is unavailable" }, { status: 502 });
    const parsed = parseForecast(await res.json(), { name, country, lat, lng });
    if (!parsed) return NextResponse.json({ error: "Weather is unavailable" }, { status: 502 });
    return NextResponse.json(parsed, {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=900",
        "CDN-Cache-Control": "public, s-maxage=300, stale-while-revalidate=900",
        "Vercel-CDN-Cache-Control": "public, s-maxage=300, stale-while-revalidate=900",
      },
    });
  } catch {
    return NextResponse.json({ error: "Weather is unavailable" }, { status: 502 });
  }
}
