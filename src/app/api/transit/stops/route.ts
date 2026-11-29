import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { cacheGet, cacheSet } from "@/lib/serverCache";
import { wumpJson, WUMP_UA } from "@/lib/wumpApi";
import { isMode, MODES, type Mode } from "@/lib/transit/types";
import { stopMode, type StopDTO } from "@/lib/transit/osm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type El = { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };

/** Stops in a map window: GET /api/transit/stops?bbox=s,w,n,e&modes=train,bus (OpenStreetMap via Overpass). */
export async function GET(req: NextRequest) {
  const limited = rateLimit(req, "transit-stops", 30, 60_000);
  if (limited) return limited;
  const q = req.nextUrl.searchParams;
  const bb = (q.get("bbox") ?? "").split(",").map(Number);
  if (bb.length !== 4 || !bb.every(Number.isFinite)) return wumpJson({ error: "bbox=south,west,north,east is required" }, 400);
  let [s, w, n, e] = bb;
  if (n < s) [s, n] = [n, s];
  if (e < w) [w, e] = [e, w];
  if (n - s > 0.35 || e - w > 0.5) return wumpJson({ stops: [], tooWide: true }, 200, 30);
  const modes = new Set<Mode>((q.get("modes") ?? "").split(",").filter(isMode) as Mode[]);
  const want = modes.size ? modes : new Set<Mode>(MODES);
  // buses are dense: only ask for them when zoomed in
  const bus = (want.has("bus") || want.has("trolley")) && n - s <= 0.06 && e - w <= 0.09;
  const parts: string[] = [];
  const box = `(${s.toFixed(4)},${w.toFixed(4)},${n.toFixed(4)},${e.toFixed(4)})`;
  if (want.has("train") || want.has("hev") || want.has("metro")) parts.push(`nwr["railway"~"^(station|halt)$"]${box};`);
  if (want.has("tram")) parts.push(`node["railway"="tram_stop"]${box};`);
  if (want.has("ferry")) parts.push(`nwr["amenity"="ferry_terminal"]${box};`);
  if (bus) parts.push(`node["highway"="bus_stop"]${box};`, `nwr["amenity"="bus_station"]${box};`);
  else if (want.has("bus")) parts.push(`nwr["amenity"="bus_station"]${box};`);
  if (!parts.length) return wumpJson({ stops: [], bus: false }, 200, 30);
  const key = `${[s, w, n, e].map((x) => x.toFixed(2)).join(",")}|${bus ? 1 : 0}|${parts.length}`;
  let all = cacheGet<StopDTO[]>("transit-stops", key, 15 * 60_000);
  if (!all) {
    const ql = `[out:json][timeout:15];(${parts.join("")});out center tags 500;`;
    try {
      const r = await fetch("https://overpass-api.de/api/interpreter", { method: "POST", headers: { "User-Agent": WUMP_UA, "Content-Type": "application/x-www-form-urlencoded" }, body: `data=${encodeURIComponent(ql)}`, signal: AbortSignal.timeout(17_000) });
      if (!r.ok) throw new Error(String(r.status));
      const j = (await r.json()) as { elements?: El[] };
      const seen = new Set<string>();
      all = (j.elements ?? [])
        .map((x): StopDTO | null => {
          const lat = x.lat ?? x.center?.lat;
          const lng = x.lon ?? x.center?.lon;
          const t = x.tags ?? {};
          const mode = stopMode(t);
          if (lat == null || lng == null || !mode) return null;
          const name = t.name || t["name:hu"] || (mode === "bus" ? "Bus stop" : mode === "ferry" ? "Ferry pier" : "Stop");
          const refs = (t.route_ref || t.bus_routes || "").split(/[;,]/).map((z) => z.trim()).filter(Boolean).slice(0, 12);
          return { id: `${x.type[0]}${x.id}`, name, mode, lat, lng, refs, operator: t.operator || null };
        })
        .filter((x): x is StopDTO => {
          if (!x) return false;
          const k = `${x.name}|${x.mode}|${x.lat.toFixed(4)}|${x.lng.toFixed(4)}`; // stations are often both a node and an area
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
      cacheSet("transit-stops", key, all);
    } catch {
      return wumpJson({ stops: [], error: "Stops are busy: try again in a minute" }, 502);
    }
  }
  return wumpJson({ stops: all.filter((x) => want.has(x.mode)).slice(0, 400), bus }, 200, 300);
}
