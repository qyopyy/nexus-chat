// Journey planning from menetrendek.hu (the Hungarian national timetable, also reachable as menetrend.hu).
// It has no published API; this speaks the JSON interface its own web page uses. Pure functions only, so they can be tested without a network.
export const MENETREND_URL = "https://menetrendek.hu/menetrend/interface/index.php";

export type Place = { id: number; net: number; name: string; settlement: string; kind: "station" | "settlement" | "address" };
export type Leg = { company: string; from: string; to: string; dep: string; arr: string; km: number; fare: number };
export type Journey = { dep: string; arr: string; minutes: number; transfers: number; fare: number; legs: Leg[]; nextDay: boolean };

const num = (v: unknown): number => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : 0;
};
const str = (v: unknown, max = 120): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max) : "");
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export const stationsBody = (q: string) => ({ func: "getStationOrAddrByText", params: { inputText: q.slice(0, 80), searchIn: ["stations"] } });

/** Places that match what was typed. Settlements are kept (searching "Győr" gives the town), local-bus stops are dropped. */
export function parsePlaces(json: unknown): Place[] {
  const list = obj(json).results;
  if (!Array.isArray(list)) return [];
  const out: Place[] = [];
  for (const raw of list) {
    const r = obj(raw);
    const id = num(r.ls_id);
    const name = str(r.lsname);
    if (!id || !name) continue;
    const type = str(r.type, 20);
    out.push({ id, net: num(r.network_id), name, settlement: str(r.settlement_name), kind: type === "telepules" ? "settlement" : type === "cim" || type === "address" ? "address" : "station" });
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
      legs.push({ company: str(n.DomainCompanyName, 60), from: str(n.DepStationName), to: str(n.ArrStationName), dep: clock(d), arr: clock(a), km: Math.round(num(n.Distance) / 100) / 10, fare: num(n.Fare) });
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
