import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { cacheGet, cacheSet } from "@/lib/serverCache";
import { wumpJson } from "@/lib/wumpApi";
import { MENETREND_MAP_URL, MENETREND_URL, parsePlaces, stationSearchBody, stationsBody, type Place } from "@/lib/transit/menetrend";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UA = "NexusMap/1.9 (+https://nexusproject.cc)";

/** Station and town suggestions from menetrendek.hu: GET /api/transit/places?q=Keleti */
export async function GET(req: NextRequest) {
  const limited = rateLimit(req, "transit-places", 40, 60_000);
  if (limited) return limited;
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 60);
  if (q.length < 2) return wumpJson({ places: [] }, 200, 60);
  const key = q.toLowerCase();
  const hit = cacheGet<Place[]>("menetrend-places", key, 6 * 3600_000);
  if (hit) return wumpJson({ places: hit }, 200, 3600);
  try {
    const headers = { "Content-Type": "application/json", "User-Agent": UA, Accept: "application/json", Referer: "https://menetrendek.hu/" };
    let places: Place[] = [];
    const live = await fetch(MENETREND_MAP_URL, { method: "POST", headers, body: JSON.stringify(stationSearchBody(q)), signal: AbortSignal.timeout(9000), cache: "no-store" });
    if (live.ok) places = parsePlaces(await live.json());
    if (!places.length) {
      const legacy = await fetch(MENETREND_URL, { method: "POST", headers, body: JSON.stringify(stationsBody(q)), signal: AbortSignal.timeout(9000), cache: "no-store" });
      if (legacy.ok) places = parsePlaces(await legacy.json());
    }
    if (!places.length && !live.ok) throw new Error(String(live.status));
    cacheSet("menetrend-places", key, places);
    return wumpJson({ places }, 200, 3600);
  } catch {
    return wumpJson({ places: [], error: "menetrend.hu did not answer. Try again in a minute." }, 502);
  }
}
