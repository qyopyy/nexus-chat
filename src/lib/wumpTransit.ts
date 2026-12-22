// Wump transit helpers shared by the Nexus Map stop board, the journey planner and the Wump
// "Bus & rail" panel: departure-board grouping (rail vs road vs ferry), journey mode
// detection, favourite stops and recent route searches. Pure logic first; the small
// localStorage wrappers at the bottom follow the same pattern as transit/favs.ts.
import { classifyLine, KIND_INFO, type LineKind, type Mode } from "./transit/types.ts";
import type { StopDTO } from "./transit/osm.ts";
import type { BoardRow, Journey, Leg } from "./transit/menetrend.ts";

export type { BoardRow };

export type BoardGroupId = "rail" | "road" | "water";
export type BoardGroup = { id: BoardGroupId; label: string; rows: BoardRow[] };

const RAIL_MODES: Mode[] = ["train", "suburban", "hev", "metro", "tram"];
const ROAD_MODES: Mode[] = ["bus", "trolley"];

/** Which family a departure belongs to: rail (trains, city trains, HÉV, metro, trams),
 *  road (buses and trolleybuses) or water (ferries). */
export function boardGroupOf(mode: Mode): BoardGroupId {
  if (RAIL_MODES.includes(mode)) return "rail";
  if (ROAD_MODES.includes(mode)) return "road";
  return "water";
}

export const rowKind = (row: BoardRow): LineKind => classifyLine(row.line, row.mode, { operator: row.operator });

const bySoonest = (a: BoardRow, b: BoardRow) => a.minutes - b.minutes || a.at.localeCompare(b.at) || a.line.localeCompare(b.line);

/** Departures sorted soonest-first and split into Rail / Bus & road / Ferry sections.
 *  Empty sections are dropped, so a bus-only stop shows a single list. */
export function groupBoardRows(rows: BoardRow[]): BoardGroup[] {
  const sorted = [...rows].sort(bySoonest);
  const groups: BoardGroup[] = [
    { id: "rail", label: "Rail", rows: [] },
    { id: "road", label: "Bus & road", rows: [] },
    { id: "water", label: "Ferry", rows: [] },
  ];
  for (const row of sorted) groups.find((g) => g.id === boardGroupOf(row.mode))!.rows.push(row);
  return groups.filter((g) => g.rows.length > 0);
}

/** The single next departure across the whole board (soonest row), or null. */
export function nextBoardRow(rows: BoardRow[]): BoardRow | null {
  if (!rows.length) return null;
  return [...rows].sort(bySoonest)[0];
}

// ---- journey modes -------------------------------------------------------

export type JourneyFilter = "all" | "rail" | "bus" | "direct";

/** Journey legs carry no mode, only a company: MÁV/GYSEV means rail, Volán means bus.
 *  Line-number patterns (M2, H5, S40, IC…) are recognised by classifyLine either way. */
function legModeHint(company: string): Mode | null {
  const c = company.toLowerCase();
  if (/máv|mav|gysev|vasút|vasut/.test(c)) return "train";
  if (/volán|volan/.test(c)) return "bus";
  return null;
}

export const legKind = (leg: Leg): LineKind | null =>
  leg.walk || !leg.line ? null : classifyLine(leg.line, legModeHint(leg.company), { operator: leg.company });

/** Does this journey ride on rails, on the road, or both? Walk legs don't count. */
export function journeyModes(journey: Journey): { rail: boolean; bus: boolean } {
  let rail = false;
  let bus = false;
  for (const leg of journey.legs) {
    const kind = legKind(leg);
    if (!kind) continue;
    if (boardGroupOf(KIND_INFO[kind].mode) === "rail") rail = true;
    else bus = true;
  }
  return { rail, bus };
}

export function journeyMatchesFilter(journey: Journey, filter: JourneyFilter): boolean {
  if (filter === "all") return true;
  if (filter === "direct") return journey.transfers === 0;
  const modes = journeyModes(journey);
  return filter === "rail" ? modes.rail : modes.bus;
}

// ---- favourite stops -----------------------------------------------------

export type FavStop = {
  id: string;
  name: string;
  mode: Mode;
  lat: number;
  lng: number;
  refs: string[];
  operator: string | null;
};

export const MAX_FAV_STOPS = 24;

export const favStopFromStop = (stop: StopDTO): FavStop => ({
  id: stop.id,
  name: stop.name,
  mode: stop.mode,
  lat: stop.lat,
  lng: stop.lng,
  refs: [...stop.refs],
  operator: stop.operator,
});

const MODES_LIST: Mode[] = ["train", "suburban", "hev", "metro", "tram", "trolley", "bus", "ferry"];

export function cleanFavStops(raw: unknown): FavStop[] {
  if (!Array.isArray(raw)) return [];
  const out: FavStop[] = [];
  for (const x of raw.slice(0, MAX_FAV_STOPS)) {
    if (!x || typeof x !== "object") continue;
    const r = x as Partial<FavStop>;
    const name = typeof r.name === "string" ? r.name.trim().slice(0, 90) : "";
    const lat = Number(r.lat);
    const lng = Number(r.lng);
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    const stop: FavStop = {
      id: typeof r.id === "string" && r.id ? r.id.slice(0, 80) : `stop:${name.toLowerCase()}@${lat.toFixed(4)},${lng.toFixed(4)}`,
      name,
      mode: MODES_LIST.includes(r.mode as Mode) ? (r.mode as Mode) : "bus",
      lat,
      lng,
      refs: Array.isArray(r.refs) ? r.refs.filter((s): s is string => typeof s === "string").slice(0, 8) : [],
      operator: typeof r.operator === "string" ? r.operator : null,
    };
    if (!out.some((o) => o.id === stop.id)) out.push(stop);
  }
  return out;
}

export const isFavStop = (list: FavStop[], id: string): boolean => list.some((s) => s.id === id);

/** Adds the stop when absent, removes it when present. Newest first, capped. */
export function toggleFavStop(list: FavStop[], stop: FavStop): FavStop[] {
  if (isFavStop(list, stop.id)) return list.filter((s) => s.id !== stop.id);
  return [stop, ...list].slice(0, MAX_FAV_STOPS);
}

// ---- recent routes -------------------------------------------------------

export type RecentRoute = { id: string; from: string; to: string; at: number };

export const MAX_RECENTS = 8;

export const recentRouteId = (from: string, to: string): string => `${from.trim().toLowerCase()}→${to.trim().toLowerCase()}`;

/** Most recent first; re-searching a pair moves it back to the top. */
export function addRecentRoute(list: RecentRoute[], from: string, to: string, now: number): RecentRoute[] {
  const f = from.trim();
  const t = to.trim();
  if (!f || !t || f.toLowerCase() === t.toLowerCase()) return list;
  const id = recentRouteId(f, t);
  return [{ id, from: f, to: t, at: now }, ...list.filter((r) => r.id !== id)].slice(0, MAX_RECENTS);
}

export function cleanRecents(raw: unknown): RecentRoute[] {
  if (!Array.isArray(raw)) return [];
  const out: RecentRoute[] = [];
  for (const x of raw.slice(0, MAX_RECENTS)) {
    if (!x || typeof x !== "object") continue;
    const r = x as Partial<RecentRoute>;
    if (typeof r.from !== "string" || typeof r.to !== "string" || !r.from.trim() || !r.to.trim()) continue;
    const entry: RecentRoute = {
      id: typeof r.id === "string" && r.id ? r.id : recentRouteId(r.from, r.to),
      from: r.from.trim().slice(0, 90),
      to: r.to.trim().slice(0, 90),
      at: Number.isFinite(Number(r.at)) ? Number(r.at) : 0,
    };
    if (!out.some((o) => o.id === entry.id)) out.push(entry);
  }
  return out;
}

// ---- storage (browser) ---------------------------------------------------

const FAV_KEY = "wump.transit.favstops.v1";
const RECENT_KEY = "wump.transit.recents.v1";
export const FAV_STOPS_EVENT = "wump-transit-favstops";
export const RECENTS_EVENT = "wump-transit-recents";

export function loadFavStops(): FavStop[] {
  try {
    return cleanFavStops(JSON.parse(localStorage.getItem(FAV_KEY) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveFavStops(list: FavStop[]): void {
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify(list.slice(0, MAX_FAV_STOPS)));
    window.dispatchEvent(new CustomEvent(FAV_STOPS_EVENT));
  } catch {
    /* private mode */
  }
}

export function loadRecentRoutes(): RecentRoute[] {
  try {
    return cleanRecents(JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveRecentRoutes(list: RecentRoute[]): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, MAX_RECENTS)));
    window.dispatchEvent(new CustomEvent(RECENTS_EVENT));
  } catch {
    /* private mode */
  }
}

/** Records a route search so both the journey planner and the Wump panel can offer it again. */
export function rememberRouteSearch(from: string, to: string): RecentRoute[] {
  const next = addRecentRoute(loadRecentRoutes(), from, to, Date.now());
  saveRecentRoutes(next);
  return next;
}

export function removeRecentRoute(id: string): RecentRoute[] {
  const next = loadRecentRoutes().filter((r) => r.id !== id);
  saveRecentRoutes(next);
  return next;
}
