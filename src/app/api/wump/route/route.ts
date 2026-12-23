import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { cacheGet, cacheSet } from "@/lib/serverCache";
import { getJson, wumpJson, type WumpRoute } from "@/lib/wumpApi";
import {
  decodePolyline,
  maneuverText,
  orsAvoidFeatures,
  orsProfile,
  osrmUrl,
  parseAvoid,
  parseLatLngPair,
  parseVia,
  pickRouteProvider,
  routeStops,
  valhallaAvoidOptions,
  valhallaCosting,
  valhallaEndpoint,
  type LatLng,
  type RouteAvoid,
  type RouteMode,
  type RouteProvider,
} from "@/lib/wumpRoutePlan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Directions — GET /api/wump/route?from=lat,lng&to=lat,lng&mode=walk|bike|drive&via=lat,lng|lat,lng
 *
 * Add &alts=1 (drive, public OSRM only) to also get up to 3 alternative routes in `alts`.
 *
 * Provider (first match):
 *   OPENROUTESERVICE_API_KEY — OpenRouteService
 *   VALHALLA_URL             — Valhalla (optional VALHALLA_API_KEY bearer)
 *   otherwise the public OSRM demo / FOSSGIS foot & bike routers
 */

type Step = { text: string; distance: number; lat?: number; lng?: number };

function modeOf(v: string | null): RouteMode {
  return v === "bike" || v === "drive" ? v : "walk";
}

function envProvider(): RouteProvider {
  return pickRouteProvider({
    ors: process.env.OPENROUTESERVICE_API_KEY,
    valhalla: process.env.VALHALLA_URL,
  });
}

type Built = { distance: number; duration: number; coords: LatLng[]; steps: Step[] };

async function fromOsrm(stops: LatLng[], mode: RouteMode, alternatives = false): Promise<Built & { alts?: Built[] }> {
  type OsrmStep = { distance: number; name: string; maneuver: { type: string; modifier?: string; location?: [number, number] } };
  type Osrm = { code: string; routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] }; legs: { steps: OsrmStep[] }[] }[] };
  const j = await getJson<Osrm>(osrmUrl(mode, stops, alternatives), {}, 12_000);
  const all = j.routes ?? [];
  if (j.code !== "Ok" || !all[0]) throw new Error("No route found between those points");
  const build = (r: NonNullable<Osrm["routes"]>[number]): Built => ({
    distance: Math.round(r.distance),
    duration: Math.round(r.duration),
    coords: r.geometry.coordinates.map(([lng, lat]) => [lat, lng] as LatLng),
    steps: r.legs
      .flatMap((l) => l.steps)
      .filter((s) => s.distance > 0 || s.maneuver.type === "arrive")
      .slice(0, 60)
      .map((s) => {
        const loc = s.maneuver.location;
        return {
          text: maneuverText(s.maneuver.type, s.maneuver.modifier, s.name),
          distance: Math.round(s.distance),
          ...(loc ? { lat: loc[1], lng: loc[0] } : {}),
        };
      }),
  });
  const main = build(all[0]);
  return alternatives && all.length > 1 ? { ...main, alts: all.slice(1, 4).map(build) } : main;
}

async function fromOrs(stops: LatLng[], mode: RouteMode, avoid: RouteAvoid[] = []): Promise<{ distance: number; duration: number; coords: LatLng[]; steps: Step[] }> {
  const key = process.env.OPENROUTESERVICE_API_KEY || "";
  type Ors = {
    features?: {
      properties?: { summary?: { distance: number; duration: number }; segments?: { steps?: { distance: number; instruction?: string; name?: string; way_points?: [number, number] }[] }[] };
      geometry?: { coordinates: [number, number][] };
    }[];
  };
  const avoidFeatures = orsAvoidFeatures(avoid);
  const j = await getJson<Ors>(
    `https://api.openrouteservice.org/v2/directions/${orsProfile(mode)}/geojson`,
    {
      method: "POST",
      headers: { Authorization: key, "Content-Type": "application/json" },
      body: JSON.stringify({
        coordinates: stops.map(([lat, lng]) => [lng, lat]),
        ...(avoidFeatures.length ? { options: { avoid_features: avoidFeatures } } : {}),
      }),
    },
    14_000,
  );
  const f = j.features?.[0];
  const summary = f?.properties?.summary;
  const coords = f?.geometry?.coordinates;
  if (!summary || !coords?.length) throw new Error("No route found between those points");
  const steps = (f.properties?.segments ?? [])
    .flatMap((seg) => seg.steps ?? [])
    .slice(0, 60)
    .map((s) => {
      const at = s.way_points ? coords[s.way_points[0]] : undefined;
      return {
        text: s.instruction || (s.name ? `Continue on ${s.name}` : "Continue"),
        distance: Math.round(s.distance),
        ...(at ? { lat: at[1], lng: at[0] } : {}),
      };
    });
  return {
    distance: Math.round(summary.distance),
    duration: Math.round(summary.duration),
    coords: coords.map(([lng, lat]) => [lat, lng] as LatLng),
    steps,
  };
}

async function fromValhalla(stops: LatLng[], mode: RouteMode, avoid: RouteAvoid[] = []): Promise<{ distance: number; duration: number; coords: LatLng[]; steps: Step[] }> {
  const base = process.env.VALHALLA_URL || "";
  const key = process.env.VALHALLA_API_KEY || "";
  type Val = {
    trip?: {
      summary?: { length: number; time: number };
      legs?: { shape?: string; maneuvers?: { instruction?: string; length?: number; lat?: number; lon?: number }[] }[];
    };
  };
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (key) headers.Authorization = `Bearer ${key}`;
  const j = await getJson<Val>(
    valhallaEndpoint(base),
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        locations: stops.map(([lat, lng]) => ({ lat, lon: lng })),
        costing: valhallaCosting(mode),
        units: "kilometers",
        ...(avoid.length && mode === "drive" ? { costing_options: { auto: valhallaAvoidOptions(avoid) } } : {}),
      }),
    },
    14_000,
  );
  const trip = j.trip;
  if (!trip?.summary || !trip.legs?.length) throw new Error("No route found between those points");
  const coords = trip.legs.flatMap((leg) => (leg.shape ? decodePolyline(leg.shape, 6) : []));
  const steps = trip.legs
    .flatMap((leg) => leg.maneuvers ?? [])
    .slice(0, 60)
    .map((m) => ({
      text: m.instruction || "Continue",
      distance: Math.round((m.length ?? 0) * 1000),
      ...(typeof m.lat === "number" && typeof m.lon === "number" ? { lat: m.lat, lng: m.lon } : {}),
    }));
  if (coords.length < 2) throw new Error("No route found between those points");
  return {
    distance: Math.round(trip.summary.length * 1000),
    duration: Math.round(trip.summary.time),
    coords,
    steps,
  };
}

export async function GET(req: NextRequest) {
  const limited = rateLimit(req, "wump-route", 30, 60_000);
  if (limited) return limited;
  const from = parseLatLngPair(req.nextUrl.searchParams.get("from"));
  const to = parseLatLngPair(req.nextUrl.searchParams.get("to"));
  const mode = modeOf(req.nextUrl.searchParams.get("mode"));
  const via = parseVia(req.nextUrl.searchParams.get("via"));
  if (!from || !to) return wumpJson({ error: "from and to must be lat,lng" }, 400);
  const stops = routeStops(from, to, via);
  if (stops.length < 2) return wumpJson({ error: "Pick two different points" }, 400);
  const provider = envProvider();
  const alts = req.nextUrl.searchParams.get("alts") === "1" && provider === "osrm" && mode === "drive";
  // Avoid options (v1.66.0): ORS + Valhalla honour them; the public OSRM
  // routers can't exclude roads, so the response says so honestly instead
  // of pretending the route avoids anything.
  const avoid = mode === "drive" ? parseAvoid(req.nextUrl.searchParams.get("avoid")) : [];
  const key = `${provider}|${mode}|${alts ? "alts|" : ""}${avoid.length ? `avoid=${avoid.join("+")}|` : ""}${stops.map((p) => p.map((n) => n.toFixed(4)).join(",")).join(";")}`;
  const hit = cacheGet<WumpRoute>("wump-route", key, 10 * 60_000);
  if (hit) return wumpJson(hit, 200, 120);
  try {
    const built = provider === "ors" ? await fromOrs(stops, mode, avoid) : provider === "valhalla" ? await fromValhalla(stops, mode, avoid) : await fromOsrm(stops, mode, alts);
    const out: WumpRoute = {
      mode,
      provider,
      ...built,
      ...(avoid.length && provider === "osrm" ? { avoidNote: "Avoid tolls/highways isn't available with the current routing provider — this route may still use them." } : {}),
    };
    cacheSet("wump-route", key, out);
    return wumpJson(out, 200, 120);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (/No route/.test(msg)) return wumpJson({ error: msg }, 404);
    return wumpJson({ error: "Directions are busy — try again" }, 502);
  }
}
