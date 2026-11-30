// A compact day timetable and the maths that turns it into "where is that train right now".
// Format is produced by gtfsBuild.ts (from MÁV/Volán/BKK GTFS) and read by the server and the map.
import type { Mode } from "./types";

export type Stop = [name: string, lat: number, lng: number];
export type Trip = { id: string; r: string; s: string; h?: string; shp?: string; t: [stop: string, arr: number, dep: number][] };
export type Timetable = {
  v: 1;
  built: string;
  /** yyyymmdd of the days that the services list covers */
  days: number[];
  stops: Record<string, Stop>;
  routes: Record<string, { n: string; m: Mode; name?: string; op?: string }>;
  services: Record<string, number[]>;
  shapes: Record<string, [number, number][]>;
  trips: Trip[];
};

export type Phase = "before" | "moving" | "stopped" | "after";
export type Pos = { phase: Phase; lat: number; lng: number; heading: number; prev: number; next: number; stopId: string | null; fraction: number };

// ---- Budapest clock
/** yyyymmdd and seconds since local midnight, in Hungarian time. */
export function budapestClock(ms: number): { ymd: number; secs: number } {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Budapest", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  const p: Record<string, string> = {};
  for (const x of f.formatToParts(new Date(ms))) p[x.type] = x.value;
  return { ymd: Number(p.year) * 10000 + Number(p.month) * 100 + Number(p.day), secs: Number(p.hour) * 3600 + Number(p.minute) * 60 + Number(p.second) };
}
export function prevYmd(ymd: number): number {
  const d = new Date(Date.UTC(Math.floor(ymd / 10000), Math.floor((ymd % 10000) / 100) - 1, ymd % 100));
  d.setUTCDate(d.getUTCDate() - 1);
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
}
export const fmtSecs = (s: number) => {
  const t = ((Math.round(s) % 86400) + 86400) % 86400;
  return `${String(Math.floor(t / 3600)).padStart(2, "0")}:${String(Math.floor((t % 3600) / 60)).padStart(2, "0")}`;
};

// ---- geometry
const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;
export function dist(a: [number, number], b: [number, number]): number {
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}
export function bearing(a: [number, number], b: [number, number]): number {
  const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
  const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** Path the train follows between its stops: the shape piece if there is one, else a straight line. */
function path(tt: Timetable, trip: Trip): { pts: [number, number][]; at: number[] } {
  const stopPts = trip.t.map((x) => [tt.stops[x[0]]?.[1] ?? 0, tt.stops[x[0]]?.[2] ?? 0] as [number, number]);
  const sh = trip.shp ? tt.shapes[trip.shp] : undefined;
  if (!sh || sh.length < 2) {
    const at = stopPts.map((_, i) => i);
    return { pts: stopPts, at };
  }
  // snap each stop to the nearest shape vertex, never going backwards
  const at: number[] = [];
  let from = 0;
  for (const p of stopPts) {
    let best = from;
    let bd = Infinity;
    for (let i = from; i < sh.length; i++) {
      const d = (sh[i][0] - p[0]) ** 2 + (sh[i][1] - p[1]) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    at.push(best);
    from = best;
  }
  return { pts: sh, at };
}

/** Point at `f` (0..1) of the way along pts[i0..i1] by distance. */
function along(pts: [number, number][], i0: number, i1: number, f: number): { lat: number; lng: number; heading: number } {
  if (i1 <= i0) {
    const p = pts[Math.min(i0, pts.length - 1)];
    return { lat: p[0], lng: p[1], heading: 0 };
  }
  const seg: number[] = [];
  let total = 0;
  for (let i = i0; i < i1; i++) {
    const d = dist(pts[i], pts[i + 1]);
    seg.push(d);
    total += d;
  }
  let want = total * Math.max(0, Math.min(1, f));
  for (let k = 0; k < seg.length; k++) {
    if (want <= seg[k] || k === seg.length - 1) {
      const a = pts[i0 + k];
      const b = pts[i0 + k + 1];
      const u = seg[k] > 0 ? Math.min(1, want / seg[k]) : 0;
      return { lat: a[0] + (b[0] - a[0]) * u, lng: a[1] + (b[1] - a[1]) * u, heading: bearing(a, b) };
    }
    want -= seg[k];
  }
  const e = pts[i1];
  return { lat: e[0], lng: e[1], heading: 0 };
}

/** Where the trip is at `secs` after the start of its service day. `delay` (seconds) shifts everything later. */
export function positionAt(tt: Timetable, trip: Trip, secs: number, delay = 0): Pos {
  const t = trip.t;
  const s = secs - delay;
  const P = path(tt, trip);
  const stopAt = (i: number, phase: Phase): Pos => {
    const p = P.pts[P.at[i]];
    const q = P.pts[Math.min(P.pts.length - 1, P.at[i] + 1)];
    const r = P.pts[Math.max(0, P.at[i] - 1)];
    return { phase, lat: p[0], lng: p[1], heading: i < t.length - 1 ? bearing(p, q) : bearing(r, p), prev: i, next: i, stopId: t[i][0], fraction: 0 };
  };
  if (s < t[0][2]) return stopAt(0, "before");
  if (s > t[t.length - 1][2]) return stopAt(t.length - 1, "after");
  for (let i = 0; i < t.length; i++) {
    if (s >= t[i][1] && s <= t[i][2]) return stopAt(i, "stopped");
    if (i < t.length - 1 && s > t[i][2] && s < t[i + 1][1]) {
      const f = (s - t[i][2]) / Math.max(1, t[i + 1][1] - t[i][2]);
      const a = along(P.pts, P.at[i], P.at[i + 1], f);
      return { phase: "moving", ...a, prev: i, next: i + 1, stopId: null, fraction: f };
    }
  }
  return stopAt(t.length - 1, "after");
}

export type Running = { trip: Trip; ymd: number; secs: number; pos: Pos };
/** Trips that are on the move or about to start (within `leadSecs`) at `ms`. Optionally only some modes. */
export function running(tt: Timetable, ms: number, opts: { leadSecs?: number; modes?: Set<Mode>; delays?: Map<string, number> } = {}): Running[] {
  const { ymd, secs } = budapestClock(ms);
  const lead = opts.leadSecs ?? 0;
  const out: Running[] = [];
  const days: [number, number][] = [[ymd, secs], [prevYmd(ymd), secs + 86400]];
  for (const trip of tt.trips) {
    if (trip.t.length < 2) continue;
    const route = tt.routes[trip.r];
    if (!route || (opts.modes && !opts.modes.has(route.m))) continue;
    const sv = tt.services[trip.s];
    if (!sv) continue;
    const delay = opts.delays?.get(trip.id) ?? 0;
    for (const [d, s] of days) {
      if (!sv.includes(d)) continue;
      const first = trip.t[0][2] + delay;
      const last = trip.t[trip.t.length - 1][1] + delay;
      if (s < first - lead || s > last + 120) continue;
      out.push({ trip, ymd: d, secs: s, pos: positionAt(tt, trip, s, delay) });
      break;
    }
  }
  return out;
}

/** The next departures of a line from a stop (by name or id), in the next `hours`. */
export function departures(tt: Timetable, ms: number, match: (ref: string, r: Timetable["routes"][string]) => boolean, stop: string | null, hours = 3): { trip: Trip; at: number; stopIdx: number; ymd: number; inSecs: number }[] {
  const { ymd, secs } = budapestClock(ms);
  const want = stop ? stop.toLowerCase() : null;
  const out: { trip: Trip; at: number; stopIdx: number; ymd: number; inSecs: number }[] = [];
  for (const [d, s] of [[ymd, secs], [prevYmd(ymd), secs + 86400]] as [number, number][]) {
    for (const trip of tt.trips) {
      const route = tt.routes[trip.r];
      if (!route || !match(route.n, route)) continue;
      if (!tt.services[trip.s]?.includes(d)) continue;
      const i = want == null ? 0 : trip.t.findIndex((x) => x[0].toLowerCase() === want || (tt.stops[x[0]]?.[0] ?? "").toLowerCase() === want);
      if (i < 0) continue;
      const at = trip.t[i][2];
      if (at >= s && at <= s + hours * 3600) out.push({ trip, at, stopIdx: i, ymd: d, inSecs: at - s });
    }
  }
  return out.sort((a, b) => a.inSecs - b.inSecs);
}

const normStopName = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, " ").trim();

export type TimetableBoardRow = { line: string; destination: string; at: string; minutes: number; lastAt: string | null; operator: string; mode: Mode };

/** Every upcoming departure at a named stop, through the rest of the day (until 02:00). Used when menetrendek.hu does not answer. */
export function timetableBoard(tt: Timetable, ms: number, stopName: string): TimetableBoardRow[] {
  const want = normStopName(stopName);
  if (want.length < 3) return [];
  const { ymd, secs } = budapestClock(ms);
  const nowMin = Math.floor(secs / 60);
  const end = secs + 16 * 3600;
  const rows: TimetableBoardRow[] = [];
  for (const [d, s] of [[ymd, secs], [prevYmd(ymd), secs + 86400]] as [number, number][]) {
    for (const trip of tt.trips) {
      const route = tt.routes[trip.r];
      if (!route || !tt.services[trip.s]?.includes(d)) continue;
      const i = trip.t.findIndex((x) => {
        const n = normStopName(tt.stops[x[0]]?.[0] || x[0]);
        return n === want || n.includes(want) || want.includes(n);
      });
      if (i < 0 || i === trip.t.length - 1) continue;
      const at = trip.t[i][2];
      if (at < s - 60 || at > end) continue;
      const destId = trip.t[trip.t.length - 1][0];
      const destination = (trip.h || tt.stops[destId]?.[0] || destId).replace(/ vá\.$/i, "");
      const minutes = Math.round((at - s) / 60);
      rows.push({ line: route.n || "?", destination, at: fmtSecs(at), minutes, lastAt: null, operator: route.op || "", mode: route.m });
    }
  }
  rows.sort((a, b) => a.minutes - b.minutes || a.line.localeCompare(b.line));
  const latest = new Map<string, number>();
  for (const r of rows) {
    const k = `${r.line}|${r.destination}`;
    const prev = latest.get(k);
    if (prev == null || r.minutes >= prev) latest.set(k, r.minutes);
  }
  for (const r of rows) {
    const at = latest.get(`${r.line}|${r.destination}`);
    if (at != null && at !== r.minutes) r.lastAt = fmtSecs(secs + at * 60);
  }
  return rows.slice(0, 24);
}
