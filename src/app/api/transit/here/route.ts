import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { wumpJson } from "@/lib/wumpApi";
import { MENETREND_MAP_URL, metersBetween, nearbyBody, parseNearbyStops } from "@/lib/transit/menetrend";
import { budapestClock } from "@/lib/transit/timetable";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UA = "NexusMap/1.16 (+https://nexusproject.cc)";

const ymdDate = (ymd: number) => `${String(Math.floor(ymd / 10000)).padStart(4, "0")}-${String(Math.floor((ymd % 10000) / 100)).padStart(2, "0")}-${String(ymd % 100).padStart(2, "0")}`;

/** Nearest timetable stop to this phone, so Budapest GO can start from "current position". */
export async function GET(req: NextRequest) {
  const limited = rateLimit(req, "transit-here", 30, 60_000);
  if (limited) return limited;
  const lat = Number(req.nextUrl.searchParams.get("lat"));
  const lng = Number(req.nextUrl.searchParams.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return wumpJson({ error: "Location is missing." }, 400);
  const { ymd } = budapestClock(Date.now());
  try {
    const r = await fetch(MENETREND_MAP_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": UA, Accept: "application/json", Referer: "https://menetrendek.hu/" },
      body: JSON.stringify(nearbyBody(lat, lng, ymdDate(ymd))),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    if (!r.ok) throw new Error(String(r.status));
    const stops = parseNearbyStops(await r.json())
      .map((s) => ({ s, d: metersBetween(lat, lng, s.lat, s.lng) }))
      .filter((x) => x.d < 2500)
      .sort((a, b) => a.d - b.d);
    const hit = stops[0]?.s;
    if (!hit) return wumpJson({ error: "No stop near this location." }, 404);
    return wumpJson({
      place: { id: hit.id, net: hit.net, name: hit.name, settlement: hit.settlement, settlementId: hit.settlementId, kind: "station" },
      lat: hit.lat,
      lng: hit.lng,
    }, 200, 30);
  } catch {
    return wumpJson({ error: "The live timetable did not answer." }, 502);
  }
}
