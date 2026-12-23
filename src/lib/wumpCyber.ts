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
  if (m >= 1000) return `${(m / 1000).toFixed(m >= 10_000 ? 0 : 1)} km`;
  return `${Math.round(m)} m`;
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

/* ---------------- share my view ---------------- */

export function shareViewText(input: { lat: number; lng: number; place?: string | null; live: boolean }): string {
  const pin = `https://nexusproject.cc/wump/app?pin=${input.lat.toFixed(5)},${input.lng.toFixed(5)}`;
  const where = input.place?.trim() ? ` near ${input.place.trim()}` : "";
  return `I'm on Wump${input.live ? " (Live now)" : ""}${where} — find me on the map: ${pin}`;
}

/* ---------------- sound & haptics (guarded, opt-in) ---------------- */

let audioCtx: AudioContext | null = null;

export function cyberBlip(kind: "pin" | "checkin" | "tap" = "tap"): void {
  try {
    if (typeof window === "undefined") return;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    audioCtx ??= new AC();
    const ctx = audioCtx;
    if (ctx.state === "suspended") void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const freq = kind === "checkin" ? 880 : kind === "pin" ? 620 : 520;
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.5, ctx.currentTime + 0.09);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.14);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.16);
  } catch {
    /* audio unavailable — silent */
  }
}

export function cyberBuzz(pattern: number | number[] = 12): void {
  try {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(pattern);
  } catch {
    /* unsupported */
  }
}
