import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { cacheGet, cacheSet } from "@/lib/serverCache";
import { coord, wumpJson, type WumpPoi } from "@/lib/wumpApi";
import { knownNearbyCat, nearbyCats, nearbyRadius, placesNear } from "@/lib/wumpNearby";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Nearby places — GET /api/wump/nearby?at=lat,lng&cat=coffee (OpenStreetMap; starts at 1.2 km, &r= widens any category up to 15 km) */
export async function GET(req: NextRequest) {
  const limited = rateLimit(req, "wump-nearby", 20, 60_000);
  if (limited) return limited;
  const at = coord(req.nextUrl.searchParams.get("at"));
  const cat = req.nextUrl.searchParams.get("cat") ?? "";
  if (!at || !knownNearbyCat(cat)) return wumpJson({ error: "at=lat,lng and a known cat are required", cats: nearbyCats() }, 400);
  const radius = nearbyRadius(cat, Number(req.nextUrl.searchParams.get("r")));
  const key = `${cat}|${radius}|${at.map((n) => n.toFixed(3))}`;
  const hit = cacheGet<WumpPoi[]>("wump-nearby", key, 30 * 60_000);
  if (hit) return wumpJson({ places: hit }, 200, 900);
  try {
    const places = await placesNear(at, cat, radius);
    cacheSet("wump-nearby", key, places);
    return wumpJson({ places }, 200, 900);
  } catch {
    return wumpJson({ places: [], error: "Nearby search is busy — try again in a minute" }, 502);
  }
}
