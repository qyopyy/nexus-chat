// Journey planning and departure boards from menetrendek.hu (the Hungarian national timetable, also reachable as menetrend.hu).
// It has no published API; this speaks the JSON interface its own web page uses. Pure functions only, so they can be tested without a network.
import type { Mode } from "./types";

export const MENETREND_URL = "https://menetrendek.hu/menetrend/interface/index.php";
export const MENETREND_MAP_URL = "https://menetrendek.hu/menetrend/newinterface/index.php";

export type Place = { id: number; net: number; name: string; settlement: string; kind: "station" | "settlement" | "address"; settlementId?: number };
export type Leg = { company: string; from: string; to: string; dep: string; arr: string; km: number; fare: number; line: string; walk: boolean; minutes: number };
export type Journey = { dep: string; arr: string; minutes: number; transfers: number; fare: number; legs: Leg[]; nextDay: boolean };

function legLine(n: Record<string, unknown>): string {
  for (const key of ["ShortName", "LineName", "Viszonylat", "Jarat", "jaratszam"]) {
    const s = str(n[key], 12);
    if (s && s.length <= 8) return s;
  }
  const raw = str(n.Number, 24);
  const m = /^(\d{1,4}[A-Za-z]?)/.exec(raw);
  return m ? m[1] : "";
}

function legWalk(n: Record<string, unknown>, company: string): boolean {
  const mode = str(n.TransportMode, 40).toLowerCase();
  const c = company.toLowerCase();
  return mode.includes("walk") || mode.includes("gyalog") || c.includes("gyalog") || c === "walk" || c === "walking";
}

const num = (v: unknown): number => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : 0;
};
const str = (v: unknown, max = 120): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max) : "");
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export const stationsBody = (q: string) => ({ func: "getStationOrAddrByText", params: { inputText: q.slice(0, 80), searchIn: ["stations"] } });

/** Prefix search on the timetable's current interface. "Szig" returns Szigethalom before the full stop name. */
export const stationSearchBody = (q: string) => ({
  query: "getStationOrAddrByText",
  inputText: q.slice(0, 80),
  searchIn: ["stations"],
  currentMode: "position_based",
});

/** Places that match what was typed, including a town when the timetable has not named a stop yet. */
export function parsePlaces(json: unknown): Place[] {
  const list = obj(json).results;
  if (!Array.isArray(list)) return [];
  const out: Place[] = [];
  for (const raw of list) {
    const r = obj(raw);
    const name = str(r.lsname || r.ls_name);
    if (!name) continue;
    const type = str(r.type, 20);
    const settlement = type === "SITE_TYPE" || type === "telepules";
    const id = num(r.ls_id) || (settlement ? num(r.settlement_id) : 0);
    if (!id) continue;
    out.push({
      id,
      net: num(r.network_id),
      name,
      settlement: str(r.settlement_name),
      kind: settlement ? "settlement" : type === "cim" || type === "address" ? "address" : "station",
      settlementId: num(r.settlement_id) || (settlement ? id : 0),
    });
    if (out.length >= 12) break;
  }
  return out;
}

const pad = (n: number) => String(n).padStart(2, "0");
/** Minutes since midnight to "HH:MM" (past 24:00 wraps to the next day). */
export const clock = (min: number): string => `${pad(Math.floor((((min % 1440) + 1440) % 1440) / 60))}:${pad(((min % 60) + 60) % 60)}`;

export type When = { date: string; hh: number; mm: number };
export function routesBody(from: Place, to: Place, when: When) {
  const nets = [...new Set([from.net, to.net].filter((n) => n > 0))];
  return {
    func: "getRoutes",
    params: {
      datum: when.date,
      hour: pad(when.hh),
      min: pad(when.mm),
      naptipus: 0,
      preferencia: "0",
      maxwalk: "1000",
      maxatszallas: "5",
      maxvar: "240",
      rendezes: "1",
      honnan: from.name,
      hova: to.name,
      honnan_ls_id: from.kind === "settlement" ? 0 : from.id,
      hova_ls_id: to.kind === "settlement" ? 0 : to.id,
      honnan_settlement_id: from.settlementId || (from.kind === "settlement" ? from.id : 0),
      hova_settlement_id: to.settlementId || (to.kind === "settlement" ? to.id : 0),
      networks: nets,
      searchInput: { from: { ls_id: from.id }, to: { ls_id: to.id }, through: null },
    },
  };
}

/** Whether the server answered with an error, and its message. */
export function errorOf(json: unknown): string | null {
  const o = obj(json);
  if (o.status === "error" || o.status === "ERROR") return str(o.errMsg, 200) || "The timetable refused the search.";
  return null;
}

export function parseJourneys(json: unknown): Journey[] {
  const res = obj(obj(json).results);
  const hits = obj(res.talalatok);
  const out: Journey[] = [];
  for (const key of Object.keys(hits).sort((a, b) => num(a) - num(b))) {
    const native = obj(hits[key]).nativeData;
    if (!Array.isArray(native) || !native.length) continue;
    const legs: Leg[] = [];
    let dep = 0;
    let arr = 0;
    let fare = 0;
    let ok = true;
    native.forEach((raw, i) => {
      const n = obj(raw);
      const d = num(n.DepartureTime);
      const a = num(n.ArrivalTime);
      if (!a && !d) ok = false;
      if (i === 0) dep = d;
      arr = a < d ? a + 1440 : a; // a leg that ends after midnight
      if (arr < dep) arr += 1440;
      fare += num(n.Fare);
      const company = str(n.DomainCompanyName, 60);
      const arrMin = a < d ? a + 1440 : a;
      legs.push({
        company,
        from: str(n.DepStationName),
        to: str(n.ArrStationName),
        dep: clock(d),
        arr: clock(a),
        km: Math.round(num(n.Distance) / 100) / 10,
        fare: num(n.Fare),
        line: legLine(n),
        walk: legWalk(n, company),
        minutes: Math.max(0, arrMin - d),
      });
    });
    if (!ok) continue;
    out.push({ dep: clock(dep), arr: clock(arr), minutes: arr - dep, transfers: legs.length - 1, fare, legs, nextDay: arr >= 1440 });
    if (out.length >= 8) break;
  }
  return out;
}

/** Best match for a typed name: exact station name first, then a station that starts with it, then a settlement. */
export function bestPlace(places: Place[], typed: string): Place | null {
  const q = typed.trim().toLowerCase();
  const rank = (p: Place) => {
    const n = p.name.toLowerCase();
    return (n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 3) * 10 + (p.kind === "station" ? 0 : p.kind === "settlement" ? 1 : 2);
  };
  return [...places].sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

export const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
export const isTime = (s: unknown): s is string => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

export type NearbyStop = { id: number; net: number; name: string; settlement: string; settlementId: number; lat: number; lng: number };
export type BoardRow = { line: string; destination: string; at: string; minutes: number; lastAt: string | null; operator: string; mode: Mode };

const NETWORKS = [1, 2, 3, 10, 11, 12, 13, 14, 24, 25];
const RAIL = new Set([2, 13]);

export const normStop = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Metres between two WGS84 points. */
export function metersBetween(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const r = 6371000;
  const p1 = (aLat * Math.PI) / 180;
  const p2 = (bLat * Math.PI) / 180;
  const dP = ((bLat - aLat) * Math.PI) / 180;
  const dL = ((bLng - aLng) * Math.PI) / 180;
  const h = Math.sin(dP / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dL / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Walking minutes at 4.8 km/h. null when the point is already at the stop or too far to be a walk there. */
export function walkMinutes(fromLat: number, fromLng: number, toLat: number, toLng: number): number | null {
  if (![fromLat, fromLng, toLat, toLng].every((n) => Number.isFinite(n))) return null;
  const m = metersBetween(fromLat, fromLng, toLat, toLng);
  if (m < 40 || m > 20000) return null;
  return Math.max(1, Math.round(m / 80));
}

/** Stops inside a box around a map pin. menetrendek newinterface, query getLsPsByExtentC. */
export function nearbyBody(lat: number, lng: number, date: string) {
  const dLat = 0.012;
  const dLng = 0.018;
  return {
    query: "getLsPsByExtentC",
    currentMode: "position_based",
    datum: date,
    maxCount: 30,
    wgsExtent: [lng - dLng, lat - dLat, lng + dLng, lat + dLat],
    wgslat: lat,
    wgslon: lng,
    radius: 1200,
    networks: NETWORKS,
  };
}

export function parseNearbyStops(json: unknown): NearbyStop[] {
  const list = obj(obj(json).results).ls;
  if (!Array.isArray(list)) return [];
  const out: NearbyStop[] = [];
  for (const raw of list) {
    const r = obj(raw);
    const id = num(r.ls_id);
    const name = str(r.lsname || r.ls_name, 80);
    const lat = num(r.gpsy);
    const lng = num(r.gpsx);
    if (!id || !name || Math.abs(lat) < 0.01 || Math.abs(lng) < 0.01) continue;
    out.push({ id, net: num(r.network_id), name, settlement: str(r.settlement_name, 60), settlementId: num(r.settlement_id), lat, lng });
  }
  return out;
}

/** The stop the traveller actually tapped: same name first, then the same kind of stop nearby. */
export function pickStop(stops: NearbyStop[], q: { name: string; lat: number; lng: number; mode: string }): NearbyStop | null {
  const wantRail = q.mode === "train" || q.mode === "hev" || q.mode === "suburban";
  const nq = normStop(q.name);
  let best: { s: NearbyStop; score: number } | null = null;
  for (const s of stops) {
    const d = metersBetween(q.lat, q.lng, s.lat, s.lng);
    if (d > 1200) continue;
    const ns = normStop(s.name);
    let name = 0;
    if (nq && ns && (ns === nq || ns.includes(nq) || nq.includes(ns))) name = 3;
    else {
      const qt = new Set(nq.split(" ").filter((w) => w.length > 2));
      const overlap = ns.split(" ").filter((w) => w.length > 2 && qt.has(w)).length;
      if (overlap >= 2) name = 2;
      else if (overlap === 1) name = 1;
    }
    const modeOk = wantRail ? RAIL.has(s.net) : q.mode === "bus" ? !RAIL.has(s.net) : true;
    const score = name * 1000 + (modeOk ? 200 : 0) - d / 10;
    if (!best || score > best.score) best = { s, score };
  }
  if (!best || best.score < 120) return null;
  return best.s;
}

/** Departure board for one stop. menetrendek interface, func getTimeTableC, from-only. */
export function boardBody(stop: NearbyStop, when: When, intervalMin: number, maxCount: number) {
  const nets = [...new Set([stop.net, ...NETWORKS])];
  return {
    func: "getTimeTableC",
    params: {
      datum: when.date,
      hour: pad(when.hh),
      min: pad(when.mm),
      networks: nets,
      naptipus: 0,
      preferencia: 0,
      maxwalk: "800",
      maxatszallas: "0",
      maxvar: "60",
      rendezes: 1,
      maxCount,
      helyi: "Yes",
      erk_stype: "megallo",
      utirany: "oda",
      interval: intervalMin,
      honnan: stop.name,
      honnan_ls_id: stop.id,
    },
  };
}

const publicLine = (short: string, number: string) => {
  const s = short.replace(/\s+/g, "");
  if (s && s.length <= 8 && !s.includes("_") && !/^\d{5,}$/.test(s)) return s;
  const n = number.replace(/\s+/g, "");
  if (n && !n.includes("_") && n.length <= 8 && !/^\d{5,}$/.test(n)) return n;
  return s || "?";
};

const modeOf = (transport: string, line: string, net: number): Mode => {
  const t = transport.toLowerCase();
  const lineU = line.toUpperCase();
  if (t.includes("localtrain") || /^H\d/.test(lineU)) return "hev";
  if (/^S\d/.test(lineU)) return "suburban";
  if (/^M[1-4]$/.test(lineU)) return "metro";
  if (t.includes("tram")) return "tram";
  if (t.includes("trolley") || t.includes("troll")) return "trolley";
  if (t.includes("ferry") || t.includes("ship") || t.includes("boat")) return "ferry";
  if (t.includes("train") || net === 2) return "train";
  return "bus";
};

/** Upcoming rides from a getTimeTableC answer. `nowMin` is minutes since midnight in Budapest. */
export function parseBoard(json: unknown, nowMin: number, stopId: number, maxCount: number): { rows: BoardRow[]; truncated: boolean } {
  const hits = obj(obj(obj(json).results).talalatok);
  const keys = Object.keys(hits).sort((a, b) => num(a) - num(b));
  const rows: BoardRow[] = [];
  for (const key of keys) {
    const native = obj(hits[key]).nativeData;
    if (!Array.isArray(native) || !native.length) continue;
    const legs = native.map(obj);
    const leg = legs.find((n) => num(n.StartStation) === stopId) ?? legs[0];
    const dest = str(leg.ArrStationName, 80).replace(/ vá\.$/i, "");
    const startName = str(leg.StartStationName, 80);
    if (!dest || dest === startName) continue;
    const start = num(leg.StartTime);
    let minutes = start - nowMin;
    if (minutes < -2 && start < 180) minutes += 1440;
    if (minutes < -1 || minutes > 20 * 60) continue;
    const line = publicLine(str(leg.ShortName, 16), str(leg.Number, 16));
    rows.push({
      line,
      destination: dest,
      at: clock(start),
      minutes,
      lastAt: null,
      operator: str(leg.OwnerName, 40),
      mode: modeOf(str(leg.TransportMode, 40), line, num(leg.NetworkId)),
    });
  }
  rows.sort((a, b) => a.minutes - b.minutes || a.line.localeCompare(b.line));
  const truncated = maxCount > 0 && keys.length >= maxCount;
  if (!truncated) {
    const latest = new Map<string, number>();
    for (const r of rows) {
      const k = `${r.line}|${r.destination}`;
      const prev = latest.get(k);
      if (prev == null || r.minutes >= prev) latest.set(k, r.minutes);
    }
    for (const r of rows) {
      const at = latest.get(`${r.line}|${r.destination}`);
      if (at != null && at !== r.minutes) r.lastAt = clock(nowMin + at);
    }
  }
  return { rows: rows.slice(0, 24), truncated };
}
