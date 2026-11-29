// Favourite lines and the "starts soon / arriving soon" nudges. Pure logic here; storage and notifications are at the bottom.
import { classifyLine, cleanRef, isKind, isMode, KIND_INFO, sameRef, type LineKind, type Mode } from "./types";
import { departures, fmtSecs, type Timetable } from "./timetable";

export type Fav = { id: string; kind: LineKind; ref: string; /** stop to be warned about (name), or empty for "when it starts" */ stop: string; lead: number; on: boolean };
export type Alert = { key: string; at: number; title: string; body: string };

export const LEADS = [2, 5, 10, 15, 30];
export const favId = (kind: LineKind, ref: string, stop: string) => `${kind}|${ref.toUpperCase().replace(/\s+/g, "")}|${stop.toLowerCase()}`;

export function makeFav(kind: LineKind, ref: string, stop = "", lead = 10): Fav | null {
  const r = cleanRef(ref);
  if (!r || !isKind(kind)) return null;
  const s = cleanRef(stop);
  return { id: favId(kind, r, s), kind, ref: r, stop: s, lead: LEADS.includes(lead) ? lead : 10, on: true };
}
export function cleanFavs(raw: unknown): Fav[] {
  if (!Array.isArray(raw)) return [];
  const out: Fav[] = [];
  for (const x of raw.slice(0, 40)) {
    const r = x as Partial<Fav>;
    const f = makeFav(r.kind as LineKind, String(r.ref ?? ""), String(r.stop ?? ""), Number(r.lead));
    if (f && !out.some((o) => o.id === f.id)) out.push({ ...f, on: r.on !== false });
  }
  return out;
}

export function matches(fav: Fav, ref: string, mode: Mode, op?: string): boolean {
  if (!sameRef(fav.ref, ref)) return false;
  return classifyLine(ref, mode, { operator: op }) === fav.kind || KIND_INFO[fav.kind].mode === mode;
}

export type Planned = Alert & { notifyAt: number };

/** Every nudge in the next `hours`, each with the moment to show it (the departure minus the lead time). */
export function upcomingAlerts(favs: Fav[], tt: Timetable | null, ms: number, hours = 12): Planned[] {
  if (!tt) return [];
  const out: Planned[] = [];
  for (const f of favs) {
    if (!f.on) continue;
    const list = departures(tt, ms, (ref, r) => matches(f, ref, r.m, r.op), f.stop || null, hours);
    for (const d of list) {
      const first = tt.stops[d.trip.t[0][0]]?.[0] ?? "";
      const where = f.stop ? tt.stops[d.trip.t[d.stopIdx][0]]?.[0] || f.stop : first;
      const head = d.trip.h ? ` to ${d.trip.h}` : "";
      const notifyAt = ms + (d.inSecs - f.lead * 60) * 1000;
      const left = Math.max(0, Math.round((ms + d.inSecs * 1000 - Math.max(notifyAt, ms)) / 60000)); // minutes left when the nudge is shown
      out.push({
        key: `${f.id}|${d.ymd}|${d.trip.id}`,
        at: ms + d.inSecs * 1000,
        notifyAt: Math.max(notifyAt, ms),
        title: `${f.ref}${head}`,
        body: `${f.stop ? "Reaches" : "Starts from"} ${where} at ${fmtSecs(d.at)} (${left <= 1 ? "now" : `in ${left} min`})`,
      });
    }
  }
  return out.sort((a, b) => a.notifyAt - b.notifyAt);
}

/** The nudges that are due now: a favourite line about to start (or reach the chosen stop) within its lead time. */
export function dueAlerts(favs: Fav[], tt: Timetable | null, ms: number): Alert[] {
  return upcomingAlerts(favs, tt, ms, 2).filter((a) => a.notifyAt <= ms + 1000).map(({ key, at, title, body }) => ({ key, at, title, body }));
}

// ---- storage (browser)
const KEY = "nx.transit.favs";
export function loadFavs(): Fav[] {
  try {
    return cleanFavs(JSON.parse(localStorage.getItem(KEY) ?? "[]"));
  } catch {
    return [];
  }
}
export function saveFavs(f: Fav[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(f));
    window.dispatchEvent(new CustomEvent("nx-transit-favs"));
  } catch {
    /* private mode */
  }
}
const SEEN = "nx.transit.seen";
/** Keys already notified (kept short; they only matter for a few hours). */
export function loadSeen(): string[] {
  try {
    const a = JSON.parse(localStorage.getItem(SEEN) ?? "[]");
    return Array.isArray(a) ? a.filter((x) => typeof x === "string").slice(-200) : [];
  } catch {
    return [];
  }
}
export function saveSeen(keys: string[]) {
  try {
    localStorage.setItem(SEEN, JSON.stringify(keys.slice(-200)));
  } catch {
    /* ignore */
  }
}
export { isMode };
