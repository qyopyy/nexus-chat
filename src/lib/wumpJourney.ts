// Wump journey analytics + trip settings (1.54.0): sorting/badges for menetrend
// journey results, CO2 + distance splits from the real leg data, calendar (.ics)
// export text, live-ETA share text, a device-local commute plan, and the trip
// settings the transit panel honours (walk speed, units, voice, vibration,
// max walk, alert radius, board auto-refresh). Pure logic first, storage last.
import type { BoardRow, Journey } from "./transit/menetrend.ts";

// ---- journey analytics ----------------------------------------------------

export type JourneySort = "best" | "fastest" | "cheapest" | "changes" | "walking" | "arrival";

export const journeyRideKm = (j: Journey): number => j.legs.filter((l) => !l.walk).reduce((s, l) => s + (l.km || 0), 0);
export const journeyWalkKm = (j: Journey): number => j.legs.filter((l) => l.walk).reduce((s, l) => s + (l.km || 0), 0);
export const journeyWalkMinutes = (j: Journey): number => j.legs.filter((l) => l.walk).reduce((s, l) => s + (l.minutes || 0), 0);

/** "HH:MM" → minutes since midnight (NaN-safe). */
export function hhmmToMin(t: string): number {
  const m = /^(\d{1,2}):(\d{2})/.exec(t ?? "");
  if (!m) return Number.POSITIVE_INFINITY;
  return Number(m[1]) * 60 + Number(m[2]);
}

const arrivalMin = (j: Journey): number => hhmmToMin(j.arr) + (j.nextDay ? 1440 : 0);

/** CO2 estimate in grams: rail ≈ 14 g/km, bus ≈ 68 g/km, using the leg
 *  company/mode hints already encoded in journeyModes-free form: walk legs 0.
 *  This is a rough planning estimate and is labelled as such in the UI. */
export function journeyCo2Grams(j: Journey, railKm: number): number {
  const ride = journeyRideKm(j);
  const rail = Math.min(ride, Math.max(0, railKm));
  const road = ride - rail;
  return Math.round(rail * 14 + road * 68);
}

/** Rail kilometres of a journey, from leg line kinds (MÁV/GYSEV companies). */
export function journeyRailKm(j: Journey): number {
  return j.legs
    .filter((l) => !l.walk && /máv|mav|gysev/i.test(l.company))
    .reduce((s, l) => s + (l.km || 0), 0);
}

export function sortJourneys(list: Journey[], sort: JourneySort): Journey[] {
  const out = [...list];
  switch (sort) {
    case "fastest":
      out.sort((a, b) => a.minutes - b.minutes || arrivalMin(a) - arrivalMin(b));
      break;
    case "cheapest":
      out.sort((a, b) => (a.fare || Infinity) - (b.fare || Infinity) || a.minutes - b.minutes);
      break;
    case "changes":
      out.sort((a, b) => a.transfers - b.transfers || a.minutes - b.minutes);
      break;
    case "walking":
      out.sort((a, b) => journeyWalkMinutes(a) - journeyWalkMinutes(b) || a.minutes - b.minutes);
      break;
    case "arrival":
      out.sort((a, b) => arrivalMin(a) - arrivalMin(b) || a.minutes - b.minutes);
      break;
    default:
      out.sort((a, b) => a.minutes + a.transfers * 12 - (b.minutes + b.transfers * 12) || arrivalMin(a) - arrivalMin(b));
  }
  return out;
}

export type JourneyBadges = { fastest?: boolean; cheapest?: boolean; fewestChanges?: boolean; leastWalking?: boolean };

/** Which journeys earn the "best in category" badges for a result set. */
export function journeyBadges(list: Journey[]): Map<Journey, JourneyBadges> {
  const out = new Map<Journey, JourneyBadges>();
  if (!list.length) return out;
  const mark = (j: Journey | undefined, key: keyof JourneyBadges) => {
    if (!j) return;
    out.set(j, { ...out.get(j), [key]: true });
  };
  mark([...list].sort((a, b) => a.minutes - b.minutes)[0], "fastest");
  const priced = list.filter((j) => j.fare > 0);
  if (priced.length) mark([...priced].sort((a, b) => a.fare - b.fare)[0], "cheapest");
  mark([...list].sort((a, b) => a.transfers - b.transfers || a.minutes - b.minutes)[0], "fewestChanges");
  mark([...list].sort((a, b) => journeyWalkMinutes(a) - journeyWalkMinutes(b))[0], "leastWalking");
  return out;
}

export const farePerKm = (j: Journey): number | null => {
  const km = journeyRideKm(j);
  return j.fare > 0 && km > 0 ? Math.round(j.fare / km) : null;
};

// ---- calendar (.ics) export ------------------------------------------------

const icsStamp = (d: Date): string => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** A floating-time VEVENT for a journey on a given local date ("YYYY-MM-DD"). */
export function journeyIcs(j: Journey, date: string, summary: string): string {
  const [y, mo, da] = date.split("-").map(Number);
  const at = (t: string, addDay: boolean): string => {
    const [h, mi] = t.split(":").map(Number);
    const d = new Date(y, (mo || 1) - 1, da || 1, h || 0, mi || 0);
    if (addDay) d.setDate(d.getDate() + 1);
    return icsStamp(d);
  };
  const legs = j.legs.map((l) => `${l.dep} ${l.from} → ${l.arr} ${l.to}${l.line ? ` (${l.line})` : ""}`).join("\\n");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Nexus Wump//Journey//EN",
    "BEGIN:VEVENT",
    `UID:wump-${date}-${j.dep.replace(":", "")}-${j.arr.replace(":", "")}@nexusproject.cc`,
    `DTSTAMP:${icsStamp(new Date())}`,
    `DTSTART:${at(j.dep, false)}`,
    `DTEND:${at(j.arr, j.nextDay)}`,
    `SUMMARY:${summary.replace(/[,;]/g, " ")}`,
    `DESCRIPTION:${legs}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

// ---- live ETA share text ----------------------------------------------------

/** Share text for a journey with a generated-at stamp and a validity window,
 *  so a friend knows how fresh the ETA is. */
export function etaShareText(j: Journey, fromName: string, toName: string, now: Date): string {
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const stamp = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  return [
    `🧭 My Wump journey (live at ${stamp}, times can shift — recheck in ~15 min)`,
    `${fromName} → ${toName}`,
    `${j.dep} → ${j.arr}${j.nextDay ? " (+1 day)" : ""} · ${j.minutes} min · ${j.transfers === 0 ? "direct" : `${j.transfers} change(s)`}`,
    j.fare > 0 ? `Fare: ${j.fare.toLocaleString()} Ft` : null,
    "Planned in Wump · Bus & rail",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Spoken summary for the Announce button / voice departure alerts. */
export function journeySpeechText(j: Journey, fromName: string, toName: string): string {
  return `Journey from ${fromName} to ${toName}. Departs ${j.dep}, arrives ${j.arr}. ${j.minutes} minutes, ${j.transfers === 0 ? "direct" : `${j.transfers} changes`}.`;
}

// ---- board helpers ----------------------------------------------------------

/** Minutes-away recomputed against the moment the board was fetched, so a
 *  board left open ages honestly instead of freezing at fetch-time values. */
export function liveMinutes(row: BoardRow, fetchedAt: number, now: number): number {
  const elapsed = Math.max(0, Math.floor((now - fetchedAt) / 60_000));
  return row.minutes - elapsed;
}

/** Factual service notice: the longest gap between consecutive departures. */
export function boardGapNotice(rows: BoardRow[], thresholdMin = 45): string | null {
  if (rows.length < 2) return null;
  const sorted = [...rows].sort((a, b) => hhmmToMin(a.at) - hhmmToMin(b.at));
  let best: { after: string; gap: number } | null = null;
  for (let i = 1; i < sorted.length; i++) {
    const gap = hhmmToMin(sorted[i].at) - hhmmToMin(sorted[i - 1].at);
    if (gap >= thresholdMin && (!best || gap > best.gap)) best = { after: sorted[i - 1].at, gap };
  }
  return best ? `Long gap: ${best.gap} min with no departure after ${best.after}` : null;
}

/** Seconds until a "HH:MM" departure today (can be negative once it left). */
export function secondsUntil(dep: string, now: Date): number {
  const mins = hhmmToMin(dep);
  if (!Number.isFinite(mins)) return 0;
  const target = new Date(now);
  target.setHours(Math.floor(mins / 60), mins % 60, 0, 0);
  return Math.round((target.getTime() - now.getTime()) / 1000);
}

export function countdownLabel(totalSeconds: number): string {
  if (totalSeconds <= 0) return "due now";
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return m > 0 ? `${m} min ${String(s).padStart(2, "0")} s` : `${s} s`;
}

// ---- trip settings ----------------------------------------------------------

export type WalkSpeed = "slow" | "standard" | "fast";
export const WALK_SPEED_KMH: Record<WalkSpeed, number> = { slow: 3.6, standard: 5, fast: 6.4 };

export type TripSettings = {
  walkSpeed: WalkSpeed;
  units: "km" | "mi";
  voice: boolean;
  vibrate: boolean;
  maxWalkMin: number; // 0 = no limit
  alertRadiusKm: number; // 0 = any distance
  boardAutoRefresh: boolean;
};

export const DEFAULT_TRIP_SETTINGS: TripSettings = {
  walkSpeed: "standard",
  units: "km",
  voice: false,
  vibrate: true,
  maxWalkMin: 0,
  alertRadiusKm: 0,
  boardAutoRefresh: false,
};

export function cleanTripSettings(raw: unknown): TripSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<TripSettings>;
  return {
    walkSpeed: r.walkSpeed === "slow" || r.walkSpeed === "fast" ? r.walkSpeed : "standard",
    units: r.units === "mi" ? "mi" : "km",
    voice: r.voice === true,
    vibrate: r.vibrate !== false,
    maxWalkMin: [0, 10, 20, 30].includes(Number(r.maxWalkMin)) ? Number(r.maxWalkMin) : 0,
    alertRadiusKm: [0, 1, 2, 5, 10].includes(Number(r.alertRadiusKm)) ? Number(r.alertRadiusKm) : 0,
    boardAutoRefresh: r.boardAutoRefresh === true,
  };
}

/** Rescale a walk time computed at the 5 km/h baseline to the chosen speed. */
export const scaleWalkMinutes = (minutes: number | null, speed: WalkSpeed): number | null =>
  minutes == null ? null : Math.max(1, Math.round(minutes * (5 / WALK_SPEED_KMH[speed])));

export const distLabel = (km: number, units: "km" | "mi"): string =>
  units === "mi" ? `${(km * 0.621371).toFixed(1)} mi` : `${km.toFixed(1)} km`;

// ---- commute plan -----------------------------------------------------------

export type Commute = { fromName: string; toName: string; days: number[]; time: string }; // days: 0=Sun..6=Sat

export function cleanCommute(raw: unknown): Commute | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<Commute>;
  const fromName = typeof r.fromName === "string" ? r.fromName.trim().slice(0, 90) : "";
  const toName = typeof r.toName === "string" ? r.toName.trim().slice(0, 90) : "";
  if (!fromName || !toName) return null;
  const days = Array.isArray(r.days) ? [...new Set(r.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [];
  if (!days.length) return null;
  const time = /^\d{2}:\d{2}$/.test(r.time ?? "") ? (r.time as string) : "08:00";
  return { fromName, toName, days, time };
}

/** The next datetime this commute runs at or after `now`. */
export function nextCommuteAt(c: Commute, now: Date): Date {
  const [h, mi] = c.time.split(":").map(Number);
  for (let add = 0; add <= 7; add++) {
    const d = new Date(now);
    d.setDate(d.getDate() + add);
    d.setHours(h || 0, mi || 0, 0, 0);
    if (d.getTime() >= now.getTime() && c.days.includes(d.getDay())) return d;
  }
  const d = new Date(now);
  d.setDate(d.getDate() + 7);
  d.setHours(h || 0, mi || 0, 0, 0);
  return d;
}

// ---- storage ----------------------------------------------------------------

const SETTINGS_KEY = "wump.trip.settings.v1";
const COMMUTE_KEY = "wump.trip.commute.v1";
export const TRIP_SETTINGS_EVENT = "wump-trip-settings";

export function loadTripSettings(): TripSettings {
  try {
    return cleanTripSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null"));
  } catch {
    return DEFAULT_TRIP_SETTINGS;
  }
}

export function saveTripSettings(s: TripSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
    window.dispatchEvent(new CustomEvent(TRIP_SETTINGS_EVENT));
  } catch {
    /* private mode */
  }
}

export function loadCommute(): Commute | null {
  try {
    return cleanCommute(JSON.parse(localStorage.getItem(COMMUTE_KEY) ?? "null"));
  } catch {
    return null;
  }
}

export function saveCommute(c: Commute | null): void {
  try {
    if (c) localStorage.setItem(COMMUTE_KEY, JSON.stringify(c));
    else localStorage.removeItem(COMMUTE_KEY);
  } catch {
    /* private mode */
  }
}
