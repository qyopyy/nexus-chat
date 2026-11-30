import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { cacheGet, cacheSet } from "@/lib/serverCache";
import { wumpJson } from "@/lib/wumpApi";
import { running, fmtSecs, budapestClock } from "@/lib/transit/timetable";
import type { TrainDTO } from "@/lib/transit/osm";
import { classifyLine, isMode, KIND_INFO, MODES, type Mode } from "@/lib/transit/types";
import { getRealtime, getTimetable, rtConfigured } from "@/lib/transit/server";
import { LIVE_RUNS_URL, liveRunsBody, parseLiveRuns } from "@/lib/transit/liveRuns";
import { metersBetween } from "@/lib/transit/menetrend";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const lastFix = new Map<string, { lat: number; lng: number }>();
/** Compass heading from the previous fix of the same vehicle. The feed itself has no heading. */
function headingOf(id: string, lat: number, lng: number) {
  const prev = lastFix.get(id);
  lastFix.set(id, { lat, lng });
  if (lastFix.size > 4000) lastFix.clear();
  if (!prev) return 0;
  const dLat = lat - prev.lat;
  const dLng = (lng - prev.lng) * Math.cos((lat * Math.PI) / 180);
  if (dLat * dLat + dLng * dLng < 1e-10) return 0;
  return (Math.atan2(dLng, dLat) * 180) / Math.PI;
}

const ymdDate = (ymd: number) => `${String(Math.floor(ymd / 10000))}-${String(Math.floor((ymd % 10000) / 100)).padStart(2, "0")}-${String(ymd % 100).padStart(2, "0")}`;

async function liveInBox(box: { s: number; w: number; n: number; e: number } | null): Promise<TrainDTO[]> {
  if (!box) return [];
  const key = [box.s, box.w, box.n, box.e].map((n) => n.toFixed(2)).join(",");
  const hit = cacheGet<TrainDTO[]>("transit-live", key, 8_000);
  if (hit) return hit;
  const { ymd } = budapestClock(Date.now());
  const r = await fetch(LIVE_RUNS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": "NexusMap/1.3 (+https://nexusproject.cc)", Referer: "https://menetrendek.hu/" },
    body: JSON.stringify(liveRunsBody(box, ymdDate(ymd))),
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!r.ok) throw new Error(String(r.status));
  const rows = parseLiveRuns(await r.json()).map((v) => {
    const kind = classifyLine(v.ref, v.mode);
    return {
      id: v.id,
      ref: v.ref,
      kind,
      mode: v.mode,
      headsign: v.to,
      lat: v.lat,
      lng: v.lng,
      heading: (headingOf(v.id, v.lat, v.lng) + 360) % 360,
      phase: "moving" as const,
      delay: v.delay,
      live: true,
      from: v.from,
      to: v.to,
      next: null,
      color: KIND_INFO[kind].color,
    };
  });
  cacheSet("transit-live", key, rows);
  return rows;
}

const covers = (ghost: TrainDTO, live: TrainDTO) => {
  const m = metersBetween(ghost.lat, ghost.lng, live.lat, live.lng);
  return m < 180 || (ghost.ref === live.ref && m < 800);
};

/** Moving vehicles: GET /api/transit/trains?bbox=s,w,n,e&modes=train,hev
 *  Positions come from the menetrendek.hu live feed (MÁV, Volán, BKK). The timetable fills gaps outside that feed. */
export async function GET(req: NextRequest) {
  const limited = rateLimit(req, "transit-trains", 40, 60_000);
  if (limited) return limited;
  const q = req.nextUrl.searchParams;
  const bb = (q.get("bbox") ?? "").split(",").map(Number);
  const box = bb.length === 4 && bb.every(Number.isFinite) ? { s: bb[0], w: bb[1], n: bb[2], e: bb[3] } : null;
  const modes = new Set<Mode>((q.get("modes") ?? "").split(",").filter(isMode) as Mode[]);
  const want = modes.size ? modes : new Set<Mode>(MODES);
  const [{ tt, error }, rt, liveRows] = await Promise.all([
    getTimetable(),
    getRealtime(),
    liveInBox(box).catch(() => [] as TrainDTO[]),
  ]);
  const liveOn = liveRows.some((t) => want.has(t.mode));
  const status = { timetable: !!tt, realtime: liveOn || rtConfigured(), error: tt || liveOn ? null : error ?? null, built: tt?.built ?? null };
  const inBox = (lat: number, lng: number) => !box || (lat >= box.s && lat <= box.n && lng >= box.w && lng <= box.e);
  const out: TrainDTO[] = [];

  const delays = new Map(rt?.delays.map((d) => [d.tripId, d.delay]) ?? []);
  const live = new Map(rt?.vehicles.filter((v) => v.tripId).map((v) => [v.tripId, v]) ?? []);
  const seen = new Set<string>();

  if (tt) {
    for (const r of running(tt, Date.now(), { leadSecs: 300, modes: want, delays })) {
      const route = tt.routes[r.trip.r];
      const lv = live.get(r.trip.id);
      const p = lv ? { lat: lv.lat, lng: lv.lng, heading: lv.bearing ?? r.pos.heading } : r.pos;
      if (!inBox(p.lat, p.lng)) continue;
      if (liveRows.some((v) => want.has(v.mode) && covers({ lat: p.lat, lng: p.lng, ref: route.n } as TrainDTO, v))) continue;
      seen.add(r.trip.id);
      const kind = classifyLine(route.n, route.m, { name: route.name, operator: route.op });
      const t = r.trip.t;
      const nextIdx = r.pos.phase === "moving" ? r.pos.next : r.pos.phase === "before" ? 0 : Math.min(t.length - 1, r.pos.next + (r.pos.phase === "stopped" ? 1 : 0));
      const nx = t[nextIdx];
      const d = delays.get(r.trip.id);
      out.push({
        id: r.trip.id,
        ref: route.n,
        kind,
        mode: route.m,
        headsign: r.trip.h ?? null,
        lat: p.lat,
        lng: p.lng,
        heading: p.heading,
        phase: r.pos.phase === "after" ? "stopped" : (r.pos.phase as "moving" | "stopped" | "before"),
        delay: d != null ? Math.round(d / 60) : null,
        live: !!lv,
        from: tt.stops[t[0][0]]?.[0] ?? null,
        to: tt.stops[t[t.length - 1][0]]?.[0] ?? null,
        next: nx && tt.stops[nx[0]] ? { name: tt.stops[nx[0]][0], at: fmtSecs(nx[1] + (d ?? 0)) } : null,
        color: KIND_INFO[kind].color,
      });
    }
  }
  // live vehicles that are not in today's timetable (still useful on the map)
  for (const v of rt?.vehicles ?? []) {
    if (v.tripId && seen.has(v.tripId)) continue;
    if (!inBox(v.lat, v.lng)) continue;
    const route = tt?.routes[v.routeId];
    const ref = route?.n ?? (v.label || v.routeId || "?");
    const mode: Mode = route?.m ?? "bus";
    if (!want.has(mode)) continue;
    const kind = classifyLine(ref, route?.m ?? null, { name: route?.name, operator: route?.op });
    out.push({ id: `rt:${v.id}`, ref, kind, mode: KIND_INFO[kind].mode, headsign: null, lat: v.lat, lng: v.lng, heading: v.bearing ?? 0, phase: (v.speed ?? 1) > 0.5 ? "moving" : "stopped", delay: null, live: true, from: null, to: null, next: null, color: KIND_INFO[kind].color });
  }
  const shown = liveRows.filter((t) => want.has(t.mode) && inBox(t.lat, t.lng));
  return wumpJson({ status, trains: [...shown, ...out].slice(0, 400) as TrainDTO[] }, 200, 5);
}
