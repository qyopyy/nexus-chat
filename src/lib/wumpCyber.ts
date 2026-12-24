/**
 * Wump Cyberpunk overhaul (v1.65.0) — pure logic + local persistence.
 *
 * Everything here is client-side: settings, trip recordings, saved-place
 * collections and viewport snapshots live in localStorage. No new tables,
 * no new external APIs. Map actions are coordinated through window
 * CustomEvents (the same pattern as "wump-share-mode"):
 *   wump-cyber-settings  detail: WumpCyberSettings
 *   wump-cyber-style     detail: CyberStyle
 *   wump-cyber-fit       (fit all live friends)
 *   wump-cyber-beacon    detail: { lat, lng, expiresAt }
 *   wump-cyber-heat      detail: { on, points: [lat,lng][] }
 *   wump-cyber-fog       detail: { on }
 *   wump-cyber-replay    detail: { points: [lat,lng][] }
 *   wump-cyber-center    detail: { lat, lng, zoom? }
 */

import { formatWumpDistanceCompact, loadWumpUnits } from "./wumpUnits.ts";

export type CyberStyle = "daylight" | "neon-night" | "vice-sunset" | "satellite-neon";

export const CYBER_STYLES: { id: CyberStyle; label: string; blurb: string }[] = [
  { id: "daylight", label: "Daylight", blurb: "Clean white streets — the classic Wump look" },
  { id: "neon-night", label: "Neon Night", blurb: "Cyberpunk 2077 night city — dark streets, cyan glow" },
  { id: "vice-sunset", label: "Vice Sunset", blurb: "GTA Vice — magenta dusk wash over the dark map" },
  { id: "satellite-neon", label: "Satellite Neon", blurb: "Orbital imagery with neon HUD chrome" },
];

/** Map a cyber preset onto the existing WumpMapStyle keys. */
export function cyberToMapStyle(style: CyberStyle): "streets" | "dark" | "hybrid" {
  if (style === "daylight") return "streets";
  return style === "satellite-neon" ? "hybrid" : "dark";
}

export type CyberSoundPack = "neon" | "vice";

export type WumpCyberSettings = {
  style: CyberStyle;
  autoStyle: boolean;
  radar: boolean;
  heatmap: boolean;
  fog: boolean;
  scanlines: boolean;
  sound: boolean;
  haptics: boolean;
  autoHideHud: boolean;
  /** UI sound pack (v1.66.0): Neon = bright sine blips, Vice = warm triangle tones. */
  soundPack: CyberSoundPack;
  /** Toast when a friend who is already sharing Live enters a saved place's radius (v1.66.0). */
  friendAlerts: boolean;
  /** Accessibility: render map pins at the large size (v1.66.0). */
  largePins: boolean;
  /** Accessibility: pin labels get a solid black plate + heavier border (v1.66.0). */
  contrastLabels: boolean;
  /** Compass calibration offset in degrees, from the calibration action (v1.73.0). */
  compassOffset: number;
  /** Battery-saver Live: slower nearby refresh + gentler GPS while Live (v1.73.0). */
  batterySaver: boolean;
};

export const CYBER_SETTINGS_DEFAULTS: WumpCyberSettings = {
  style: "daylight",
  autoStyle: false,
  radar: true,
  heatmap: false,
  fog: false,
  scanlines: false,
  sound: false,
  haptics: true,
  autoHideHud: false,
  soundPack: "neon",
  friendAlerts: true,
  largePins: false,
  contrastLabels: false,
  compassOffset: 0,
  batterySaver: false,
};

const SETTINGS_KEY = "nexus.wump.cyber.v1";

/**
 * v1.65.0 shipped with a forced dark default (style neon-night, autoStyle on,
 * scanlines on). A stored record whose style fields are exactly those old
 * defaults was never an explicit style pick — the user may have toggled
 * something unrelated, which persisted the whole record. v1.65.2 moves the
 * default back to the white Daylight map: one time only, records still
 * carrying the untouched v1.65.0 style defaults get the new defaults for
 * those three fields; every other field — and any record where the user
 * actually picked a style (picking one also turns autoStyle off) — is
 * respected exactly as saved.
 */
const DEFAULTS_MIGRATION_KEY = "nexus.wump.cyber-defaults.v2";
const V1650_STYLE_DEFAULTS = { style: "neon-night", autoStyle: true, scanlines: true } as const;

export function loadCyberSettings(): WumpCyberSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...CYBER_SETTINGS_DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<WumpCyberSettings>;
    const merged: WumpCyberSettings = {
      ...CYBER_SETTINGS_DEFAULTS,
      ...parsed,
      style: CYBER_STYLES.some((s) => s.id === parsed.style) ? (parsed.style as CyberStyle) : CYBER_SETTINGS_DEFAULTS.style,
      compassOffset: typeof parsed.compassOffset === "number" && Number.isFinite(parsed.compassOffset) ? parsed.compassOffset : 0,
      batterySaver: parsed.batterySaver === true,
    };
    try {
      if (!localStorage.getItem(DEFAULTS_MIGRATION_KEY)) {
        localStorage.setItem(DEFAULTS_MIGRATION_KEY, "1");
        if (
          parsed.style === V1650_STYLE_DEFAULTS.style &&
          parsed.autoStyle === V1650_STYLE_DEFAULTS.autoStyle &&
          parsed.scanlines === V1650_STYLE_DEFAULTS.scanlines
        ) {
          merged.style = CYBER_SETTINGS_DEFAULTS.style;
          merged.autoStyle = CYBER_SETTINGS_DEFAULTS.autoStyle;
          merged.scanlines = CYBER_SETTINGS_DEFAULTS.scanlines;
        }
      }
    } catch {
      /* migration is best-effort */
    }
    return merged;
  } catch {
    return { ...CYBER_SETTINGS_DEFAULTS };
  }
}

export function saveCyberSettings(s: WumpCyberSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* private mode — settings just won't persist */
  }
  try {
    window.dispatchEvent(new CustomEvent("wump-cyber-settings", { detail: s }));
  } catch {
    /* SSR */
  }
}

/** Sunset → Neon Night; daytime → Vice Sunset. Used when autoStyle is on. */
export function autoStyleForHour(hour: number): CyberStyle {
  return hour >= 19 || hour < 6 ? "neon-night" : "vice-sunset";
}

export function effectiveCyberStyle(s: WumpCyberSettings, now = new Date()): CyberStyle {
  return s.autoStyle ? autoStyleForHour(now.getHours()) : s.style;
}

/* ---------------- geo math ---------------- */

const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;

export function haversineMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearingDeg(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const y = Math.sin(rad(bLng - aLng)) * Math.cos(rad(bLat));
  const x = Math.cos(rad(aLat)) * Math.sin(rad(bLat)) - Math.sin(rad(aLat)) * Math.cos(rad(bLat)) * Math.cos(rad(bLng - aLng));
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

export function midpoint(aLat: number, aLng: number, bLat: number, bLng: number): { lat: number; lng: number } {
  return { lat: (aLat + bLat) / 2, lng: (aLng + bLng) / 2 };
}

export function groupMidpoint(points: { lat: number; lng: number }[]): { lat: number; lng: number } | null {
  if (!points.length) return null;
  const sum = points.reduce((acc, p) => ({ lat: acc.lat + p.lat, lng: acc.lng + p.lng }), { lat: 0, lng: 0 });
  return { lat: sum.lat / points.length, lng: sum.lng / points.length };
}

/**
 * Honest straight-line ETA estimate: walking pace under 1.5 km, blended
 * city-drive pace above that. Always labelled an estimate in the UI.
 */
export function etaMinutes(distanceM: number): number {
  if (!Number.isFinite(distanceM) || distanceM <= 0) return 0;
  const kmh = distanceM < 1500 ? 5 : distanceM < 8000 ? 22 : 38;
  return Math.max(1, Math.round((distanceM / 1000 / kmh) * 60));
}

export function pathMeters(points: [number, number][]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += haversineMeters(points[i - 1][0], points[i - 1][1], points[i][0], points[i][1]);
  return total;
}

/** Spherical polygon area (m²) for a closed measure shape. */
export function polygonAreaM2(points: [number, number][]): number {
  if (points.length < 3) return 0;
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    const [lat1, lng1] = points[i];
    const [lat2, lng2] = points[(i + 1) % points.length];
    total += rad(lng2 - lng1) * (2 + Math.sin(rad(lat1)) + Math.sin(rad(lat2)));
  }
  return Math.abs((total * R * R) / 2);
}

export function formatArea(m2: number): string {
  if (m2 >= 1_000_000) return `${(m2 / 1_000_000).toFixed(2)} km²`;
  if (m2 >= 10_000) return `${(m2 / 10_000).toFixed(2)} ha`;
  return `${Math.round(m2)} m²`;
}

export function formatDistance(m: number): string {
  // Unit-aware since v1.66.0: follows the Wump km/mi setting (default metric).
  return formatWumpDistanceCompact(m, loadWumpUnits());
}

export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const min = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${min}:${String(sec).padStart(2, "0")}`;
}

/* ---------------- radar ---------------- */

export type RadarBlip = { id: string; x: number; y: number; live: boolean; label: string };

/** Project friends into a -1..1 radar disc around me. Range = farthest friend or 1 km min. */
export function radarBlips(
  me: { lat: number; lng: number },
  friends: { id: string; lat: number; lng: number; live: boolean; label: string }[],
): { blips: RadarBlip[]; rangeM: number } {
  const withDist = friends.map((f) => ({ f, d: haversineMeters(me.lat, me.lng, f.lat, f.lng), b: bearingDeg(me.lat, me.lng, f.lat, f.lng) }));
  const rangeM = Math.max(1000, ...withDist.map((w) => w.d));
  return {
    rangeM,
    blips: withDist.map(({ f, d, b }) => {
      const t = rad(b);
      const r = Math.min(1, d / rangeM);
      return { id: f.id, x: Math.sin(t) * r, y: -Math.cos(t) * r, live: f.live, label: f.label };
    }),
  };
}

/* ---------------- trip recorder ---------------- */

export type Trip = {
  id: string;
  startedAt: number;
  endedAt: number | null;
  points: [number, number][];
  distanceM: number;
  /** Journey journal (v1.73.0): the traveller's own title + note for the trip. */
  name?: string | null;
  note?: string | null;
};

const TRIPS_KEY = "nexus.wump.trips.v1";
export const TRIP_MIN_SPACING_M = 8;

export function appendTripPoint(trip: Trip, lat: number, lng: number): Trip {
  const last = trip.points[trip.points.length - 1];
  if (last && haversineMeters(last[0], last[1], lat, lng) < TRIP_MIN_SPACING_M) return trip;
  const points: [number, number][] = [...trip.points, [lat, lng]];
  return { ...trip, points, distanceM: pathMeters(points) };
}

export function loadTrips(): Trip[] {
  try {
    const raw = localStorage.getItem(TRIPS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as Trip[];
    return Array.isArray(arr) ? arr.filter((t) => t && Array.isArray(t.points)) : [];
  } catch {
    return [];
  }
}

export function saveTrip(trip: Trip): Trip[] {
  const trips = [trip, ...loadTrips().filter((t) => t.id !== trip.id)].slice(0, 20);
  try {
    localStorage.setItem(TRIPS_KEY, JSON.stringify(trips));
  } catch {
    /* ignore */
  }
  return trips;
}

export function deleteTrip(id: string): Trip[] {
  const trips = loadTrips().filter((t) => t.id !== id);
  try {
    localStorage.setItem(TRIPS_KEY, JSON.stringify(trips));
  } catch {
    /* ignore */
  }
  return trips;
}

/** Journey journal edit (v1.73.0): rename a trip and/or change its note. */
export function updateTrip(id: string, patch: { name?: string | null; note?: string | null }): Trip[] {
  const trips = loadTrips().map((t) =>
    t.id === id
      ? {
          ...t,
          name: patch.name === undefined ? t.name : patch.name?.trim().slice(0, 60) || null,
          note: patch.note === undefined ? t.note : patch.note?.trim().slice(0, 280) || null,
        }
      : t,
  );
  try {
    localStorage.setItem(TRIPS_KEY, JSON.stringify(trips));
  } catch {
    /* ignore */
  }
  return trips;
}

/* ---------------- check-in streaks ---------------- */

export function checkinStreaks(isoDates: string[], now = new Date()): { current: number; longest: number; total: number } {
  const days = new Set(isoDates.map((d) => d.slice(0, 10)).filter(Boolean));
  const total = days.size;
  if (!total) return { current: 0, longest: 0, total: 0 };
  const sorted = [...days].sort();
  let longest = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = new Date(sorted[i - 1] + "T12:00:00Z").getTime();
    const cur = new Date(sorted[i] + "T12:00:00Z").getTime();
    run = Math.round((cur - prev) / 86400000) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  // current streak: run ending today or yesterday
  const todayKey = now.toISOString().slice(0, 10);
  const y = new Date(now.getTime() - 86400000).toISOString().slice(0, 10);
  let current = 0;
  if (days.has(todayKey) || days.has(y)) {
    let cursor = days.has(todayKey) ? todayKey : y;
    while (days.has(cursor)) {
      current++;
      cursor = new Date(new Date(cursor + "T12:00:00Z").getTime() - 86400000).toISOString().slice(0, 10);
    }
  }
  return { current, longest, total };
}

/* ---------------- beacon ---------------- */

export const BEACON_TTL_MS = 30 * 60 * 1000;

export function newBeacon(lat: number, lng: number, now = Date.now()): { lat: number; lng: number; expiresAt: number } {
  return { lat, lng, expiresAt: now + BEACON_TTL_MS };
}

export function beaconActive(b: { expiresAt: number } | null, now = Date.now()): boolean {
  return !!b && b.expiresAt > now;
}

/* ---------------- collections & snapshots (local) ---------------- */

export type WumpCollection = { id: string; name: string; icon: string; placeKeys: string[] };

const COLLECTIONS_KEY = "nexus.wump.collections.v1";

export const COLLECTION_ICONS = ["star", "heart", "bolt", "coffee", "music", "home", "work", "gem"] as const;

export function loadCollections(): WumpCollection[] {
  try {
    const raw = localStorage.getItem(COLLECTIONS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as WumpCollection[];
    return Array.isArray(arr) ? arr.filter((c) => c && typeof c.name === "string" && Array.isArray(c.placeKeys)) : [];
  } catch {
    return [];
  }
}

export function saveCollections(list: WumpCollection[]): void {
  try {
    localStorage.setItem(COLLECTIONS_KEY, JSON.stringify(list.slice(0, 24)));
  } catch {
    /* ignore */
  }
}

export type WumpSnapshot = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  zoom: number;
  savedAt: number;
  places: string[];
};

const SNAPSHOTS_KEY = "nexus.wump.snapshots.v1";

export function loadSnapshots(): WumpSnapshot[] {
  try {
    const raw = localStorage.getItem(SNAPSHOTS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as WumpSnapshot[];
    return Array.isArray(arr) ? arr.filter((s) => s && Number.isFinite(s.lat) && Number.isFinite(s.lng)) : [];
  } catch {
    return [];
  }
}

export function saveSnapshot(snap: WumpSnapshot): WumpSnapshot[] {
  const list = [snap, ...loadSnapshots()].slice(0, 20);
  try {
    localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
  return list;
}

export function deleteSnapshot(id: string): WumpSnapshot[] {
  const list = loadSnapshots().filter((s) => s.id !== id);
  try {
    localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
  return list;
}

/** Snapshot manager (v1.73.0): give a saved view a real name. */
export function renameSnapshot(id: string, name: string): WumpSnapshot[] {
  const clean = name.trim().slice(0, 60);
  const list = loadSnapshots().map((s) => (s.id === id && clean ? { ...s, name: clean } : s));
  try {
    localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
  return list;
}

/* ---------------- share my view ---------------- */

export function shareViewText(input: { lat: number; lng: number; place?: string | null; live: boolean }): string {
  const pin = `https://nexusproject.cc/wump/app?pin=${input.lat.toFixed(5)},${input.lng.toFixed(5)}`;
  const where = input.place?.trim() ? ` near ${input.place.trim()}` : "";
  return `I'm on Wump${input.live ? " (Live now)" : ""}${where} — find me on the map: ${pin}`;
}

/* ---------------- sound & haptics (guarded, opt-in) ---------------- */

let audioCtx: AudioContext | null = null;

export function cyberBlip(kind: "pin" | "checkin" | "tap" = "tap", pack: CyberSoundPack = "neon"): void {
  try {
    if (typeof window === "undefined") return;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    audioCtx ??= new AC();
    const ctx = audioCtx;
    if (ctx.state === "suspended") void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    // Two packs (v1.66.0): Neon keeps the original bright sine sweep; Vice is
    // a warmer triangle tone a third lower with a slower glide.
    const base = kind === "checkin" ? 880 : kind === "pin" ? 620 : 520;
    const freq = pack === "vice" ? Math.round(base * 0.75) : base;
    osc.type = pack === "vice" ? "triangle" : "sine";
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(freq * (pack === "vice" ? 1.25 : 1.5), ctx.currentTime + (pack === "vice" ? 0.13 : 0.09));
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(pack === "vice" ? 0.075 : 0.06, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (pack === "vice" ? 0.2 : 0.14));
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (pack === "vice" ? 0.22 : 0.16));
  } catch {
    /* audio unavailable — silent */
  }
}

/* ---------------- v1.66.0 additions ---------------- */

/** Nearest entry by its `meters` field (live friends arrive pre-distanced from the hub). */
export function nearestByMeters<T extends { meters: number }>(list: readonly T[]): T | null {
  let best: T | null = null;
  for (const item of list) {
    if (!Number.isFinite(item.meters) || item.meters < 0) continue;
    if (!best || item.meters < best.meters) best = item;
  }
  return best;
}

export type BusyHint = { visits: number; peakHour: number | null };

/**
 * "Busy-ness" for a place, derived ONLY from your own check-in history:
 * how many of your check-ins landed within `radiusM` of the point, and the
 * hour of day you most often check in there. Labelled as such in the UI —
 * it is not live crowdedness data.
 */
export function placeBusyHint(
  checkins: readonly { lat: number; lng: number; created_at: string }[],
  lat: number,
  lng: number,
  radiusM = 120,
): BusyHint | null {
  const near = checkins.filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lng) && haversineMeters(c.lat, c.lng, lat, lng) <= radiusM);
  if (!near.length) return null;
  const hours = new Array<number>(24).fill(0);
  for (const c of near) {
    const d = new Date(c.created_at);
    if (Number.isFinite(d.getTime())) hours[d.getHours()] += 1;
  }
  let peakHour: number | null = null;
  let peak = 0;
  hours.forEach((n, h) => {
    if (n > peak) {
      peak = n;
      peakHour = h;
    }
  });
  return { visits: near.length, peakHour };
}

/* ---------------- exploration achievements ---------------- */

export const ACHIEVEMENT_MILESTONES = [1, 5, 10, 25, 50] as const;
const ACHIEVEMENTS_KEY = "nexus.wump.achievements.v1";

export function loadAchievements(): number[] {
  try {
    const arr = JSON.parse(localStorage.getItem(ACHIEVEMENTS_KEY) || "[]") as unknown;
    return Array.isArray(arr) ? arr.filter((n): n is number => typeof n === "number" && (ACHIEVEMENT_MILESTONES as readonly number[]).includes(n)) : [];
  } catch {
    return [];
  }
}

/** Milestones at or below `percent` that are not unlocked yet. Pure. */
export function crossedAchievements(percent: number, unlocked: readonly number[]): number[] {
  return ACHIEVEMENT_MILESTONES.filter((m) => percent >= m && !unlocked.includes(m));
}

export function saveAchievements(list: number[]): void {
  try {
    localStorage.setItem(ACHIEVEMENTS_KEY, JSON.stringify([...new Set(list)].slice(0, 12)));
  } catch {
    /* ignore */
  }
}

/* ---------------- Wump Wrapped (monthly, local data only) ---------------- */

export type WrappedStats = {
  monthKey: string;
  trips: number;
  tripDistanceM: number;
  checkins: number;
  activeDays: number;
  topPlace: string | null;
  topPlaceCount: number;
};

export function monthKeyOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Monthly recap from on-device trips + your check-ins. Pure. */
export function wrappedStats(
  trips: readonly Trip[],
  checkins: readonly { name: string; created_at: string }[],
  monthKey: string,
): WrappedStats {
  const inMonth = (iso: string) => iso.slice(0, 7) === monthKey;
  const mTrips = trips.filter((t) => monthKeyOf(new Date(t.startedAt)) === monthKey);
  const mCheckins = checkins.filter((c) => inMonth(c.created_at));
  const days = new Set<string>();
  for (const t of mTrips) days.add(new Date(t.startedAt).toISOString().slice(0, 10));
  for (const c of mCheckins) days.add(c.created_at.slice(0, 10));
  const counts = new Map<string, number>();
  for (const c of mCheckins) counts.set(c.name, (counts.get(c.name) ?? 0) + 1);
  let topPlace: string | null = null;
  let topPlaceCount = 0;
  for (const [name, n] of counts) {
    if (n > topPlaceCount) {
      topPlace = name;
      topPlaceCount = n;
    }
  }
  return {
    monthKey,
    trips: mTrips.length,
    tripDistanceM: Math.round(mTrips.reduce((sum, t) => sum + (t.distanceM || 0), 0)),
    checkins: mCheckins.length,
    activeDays: days.size,
    topPlace,
    topPlaceCount,
  };
}

/* ---------------- location timeline ---------------- */

export type TimelineEntry = {
  id: string;
  kind: "trip" | "checkin" | "visit";
  at: number;
  title: string;
  detail: string;
  lat: number | null;
  lng: number | null;
  tripPoints?: [number, number][];
};

/** Merge trips + check-ins + self-written visits into one day-grouped feed. Pure. */
export function buildTimeline(input: {
  trips: readonly Trip[];
  checkins: readonly { id: string; name: string; lat: number; lng: number; created_at: string }[];
  visits: readonly { id: string; name: string; note: string; day: string; lat: number | null; lng: number | null; at: number }[];
}): TimelineEntry[] {
  const out: TimelineEntry[] = [];
  for (const t of input.trips) {
    out.push({
      id: `trip-${t.id}`,
      kind: "trip",
      at: t.startedAt,
      title: "Trip",
      detail: `${formatDistance(t.distanceM)} · ${formatDuration((t.endedAt ?? t.startedAt) - t.startedAt)}`,
      lat: t.points[0]?.[0] ?? null,
      lng: t.points[0]?.[1] ?? null,
      tripPoints: t.points,
    });
  }
  for (const c of input.checkins) {
    const at = new Date(c.created_at).getTime();
    if (!Number.isFinite(at)) continue;
    out.push({ id: `checkin-${c.id}`, kind: "checkin", at, title: c.name, detail: "Check-in", lat: c.lat, lng: c.lng });
  }
  for (const v of input.visits) {
    out.push({ id: `visit-${v.id}`, kind: "visit", at: v.at, title: v.name, detail: v.note ? `Visit · ${v.note}` : "Visit", lat: v.lat, lng: v.lng });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, 120);
}

export function cyberBuzz(pattern: number | number[] = 12): void {
  try {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(pattern);
  } catch {
    /* unsupported */
  }
}
