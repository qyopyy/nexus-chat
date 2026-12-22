// Timestamped device battery readings (pure core + a small localStorage store).
//
// Why this exists (the 55%-instead-of-88% bug): `nexus_handsets.battery` was a single
// untimestamped number written by three different writers (the foreground reporter, the
// Capacitor background runner, and any session that happened to write the row). The UI
// rendered it next to `last_seen` — a heartbeat that ANY row write bumps (location, notes,
// flags) — so a days-old percent looked live, and the Tools checks merged every phone row
// on the account (an old iPhone11,8 record next to the current iPhone16,1). Readings here
// are per-device, timestamped and sourced: the freshest reading FOR THAT DEVICE wins, an
// older reading can never displace a newer one, and anything older than STALE_MS is shown
// as stale, never as current. A percent is only ever a value a real source reported —
// nothing in this file estimates or invents one.

export type BatterySource = "native" | "web" | "background" | "phone-link" | "nexus-link" | "bluetooth" | "manual";

export type BatteryReading = {
  deviceId: string;
  pct: number;
  charging: boolean;
  /** epoch ms when the reading was taken (not when it was displayed) */
  at: number;
  source: BatterySource;
};

export const STALE_MS = 10 * 60_000;
/** Younger than this a reading is simply "fresh". Between FRESH and STALE it is "aging". */
export const FRESH_MS = 90_000;
export const HISTORY_KEEP_MS = 7 * 24 * 3600_000;
export const HISTORY_CAP = 1500;

const clampPctOrNull = (n: number | null | undefined): number | null =>
  n == null || !Number.isFinite(n) ? null : Math.max(0, Math.min(100, Math.round(n)));

export function makeReading(deviceId: string, pct: number | null | undefined, charging: boolean, at: number, source: BatterySource): BatteryReading | null {
  const v = clampPctOrNull(pct);
  if (!deviceId || v == null || !Number.isFinite(at)) return null;
  return { deviceId, pct: v, charging: !!charging, at, source };
}

/** Readings for exactly this device (never another device's), oldest → newest. */
export function readingsForDevice(readings: readonly BatteryReading[], deviceId: string): BatteryReading[] {
  return readings.filter((r) => r.deviceId === deviceId).slice().sort((a, b) => a.at - b.at);
}

/** The freshest reading for this device, or null. Other devices' readings never leak in. */
export function freshestReading(readings: readonly BatteryReading[], deviceId: string): BatteryReading | null {
  const mine = readingsForDevice(readings, deviceId);
  return mine.length ? mine[mine.length - 1] : null;
}

export type ReadingState = "none" | "fresh" | "aging" | "stale";

export function readingState(reading: BatteryReading | null, now: number): ReadingState {
  if (!reading) return "none";
  const age = now - reading.at;
  if (age <= FRESH_MS) return "fresh";
  if (age <= STALE_MS) return "aging";
  return "stale";
}

/** "just now", "12s ago", "3 min ago", "2 h ago", "2 d ago" — for epoch-ms timestamps. */
export function ageLabel(at: number | null | undefined, now = Date.now()): string {
  if (at == null || !Number.isFinite(at)) return "never";
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

export const SOURCE_LABEL: Record<BatterySource, string> = {
  native: "Nexus app",
  web: "web battery",
  background: "background report",
  "phone-link": "Phone Link",
  "nexus-link": "Nexus Link",
  bluetooth: "Bluetooth read",
  manual: "typed in",
};

/**
 * Merge one reading into a device history: sorted, de-duplicated (same device+timestamp
 * keeps the incoming value), trimmed to the retention window/cap. Because the list is
 * timestamp-ordered, an older reading arriving late can never become "current".
 */
export function mergeReading(history: readonly BatteryReading[], reading: BatteryReading, now = Date.now()): BatteryReading[] {
  const kept = history.filter((r) => !(r.deviceId === reading.deviceId && r.at === reading.at) && now - r.at <= HISTORY_KEEP_MS);
  return [...kept, reading].sort((a, b) => a.at - b.at).slice(-HISTORY_CAP);
}

/** Readings inside the last `hours`, oldest → newest. */
export function windowReadings(readings: readonly BatteryReading[], hours: number, now = Date.now()): BatteryReading[] {
  const from = now - hours * 3600_000;
  return readings.filter((r) => r.at >= from && r.at <= now + 60_000);
}

/** Max points in a sparkline — a 7-day window can hold ~1,500 readings, and
 * a 1,500-point polyline string rebuilt on every render was part of the
 * Devices sheet freeze (1.49.0). Downsample evenly; the shape is unchanged. */
export const SPARK_MAX_POINTS = 240;

export function downsample<T>(rows: readonly T[], max = SPARK_MAX_POINTS): T[] {
  if (rows.length <= max) return rows.slice();
  const step = (rows.length - 1) / (max - 1);
  const out: T[] = [];
  for (let i = 0; i < max; i++) out.push(rows[Math.round(i * step)]);
  return out;
}

/** SVG polyline points (0..100 × 0..40) across a window of `hours`. "" when <2 points. */
export function sparkPointsWindow(readings: readonly BatteryReading[], hours: number, now = Date.now()): string {
  const rows = downsample(windowReadings(readings, hours, now));
  if (rows.length < 2) return "";
  const span = hours * 3600_000;
  return rows.map((r) => `${(100 - ((now - r.at) / span) * 100).toFixed(1)},${(40 - (r.pct / 100) * 40).toFixed(1)}`).join(" ");
}

/**
 * Drain rate in %/hour from the most recent discharging stretch (needs ≥20 min and a real
 * drop). Null when there is not enough honest data — never guessed.
 */
export function drainRatePerHour(readings: readonly BatteryReading[]): number | null {
  const seg: BatteryReading[] = [];
  for (let i = readings.length - 1; i >= 0; i--) {
    if (readings[i].charging) break;
    seg.unshift(readings[i]);
  }
  if (seg.length < 2) return null;
  const a = seg[0];
  const b = seg[seg.length - 1];
  const hours = (b.at - a.at) / 3600_000;
  const drop = a.pct - b.pct;
  if (hours < 1 / 3 || drop <= 0) return null;
  return Math.round((drop / hours) * 10) / 10;
}

/** Minutes until full from the current charging stretch's rate (or the OS estimate when given). */
export function chargeEtaMinutes(readings: readonly BatteryReading[], osFullInSec?: number | null): number | null {
  if (osFullInSec != null && Number.isFinite(osFullInSec) && osFullInSec > 0) return Math.round(osFullInSec / 60);
  const seg: BatteryReading[] = [];
  for (let i = readings.length - 1; i >= 0; i--) {
    if (!readings[i].charging) break;
    seg.unshift(readings[i]);
  }
  if (seg.length < 2) return null;
  const a = seg[0];
  const b = seg[seg.length - 1];
  const hours = (b.at - a.at) / 3600_000;
  const gain = b.pct - a.pct;
  if (hours < 1 / 6 || gain <= 0 || b.pct >= 100) return null;
  return Math.round(((100 - b.pct) / (gain / hours)) * 60);
}

export type HealthSnapshot = {
  samples: number;
  days: number;
  totalDropPct: number;
  totalChargePct: number;
  /** Full-cycle equivalents from observed throughput (drop+charge)/200 — a Nexus-side estimate from readings, NOT an Apple diagnostic. */
  estCycles: number;
  lowest: number | null;
  highest: number | null;
};

/** Battery "health" summary computed only from recorded readings. */
export function healthSnapshot(readings: readonly BatteryReading[]): HealthSnapshot {
  let drop = 0;
  let gain = 0;
  let lowest: number | null = null;
  let highest: number | null = null;
  for (let i = 0; i < readings.length; i++) {
    const r = readings[i];
    lowest = lowest == null ? r.pct : Math.min(lowest, r.pct);
    highest = highest == null ? r.pct : Math.max(highest, r.pct);
    const prev = readings[i - 1];
    if (!prev) continue;
    const d = r.pct - prev.pct;
    if (d < 0 && !r.charging && !prev.charging) drop += -d;
    if (d > 0 && (r.charging || prev.charging)) gain += d;
  }
  const span = readings.length >= 2 ? readings[readings.length - 1].at - readings[0].at : 0;
  return {
    samples: readings.length,
    days: Math.round((span / (24 * 3600_000)) * 10) / 10,
    totalDropPct: drop,
    totalChargePct: gain,
    estCycles: Math.round(((drop + gain) / 200) * 10) / 10,
    lowest,
    highest,
  };
}

export function readingsToCsv(readings: readonly BatteryReading[]): string {
  const rows = [["time_iso", "percent", "charging", "source"]];
  for (const r of readings) rows.push([new Date(r.at).toISOString(), String(r.pct), r.charging ? "yes" : "no", r.source]);
  return rows.map((r) => r.join(",")).join("\n");
}

/* ---------- AirPods parts (left / right / case) ---------- */

export type PartReading = { pct: number | null; at: number | null; source: BatterySource | null };
export type AirpodsBatteries = { l: PartReading; r: PartReading; c: PartReading };

export const emptyPart = (): PartReading => ({ pct: null, at: null, source: null });

export function makePart(pct: number | null | undefined, at: number | null, source: BatterySource | null): PartReading {
  const v = clampPctOrNull(pct);
  return v == null ? emptyPart() : { pct: v, at, source };
}

/** The lower of the two buds (what listening time and low alerts are based on). */
export function lowerBud(b: AirpodsBatteries): number | null {
  const vals = [b.l.pct, b.r.pct].filter((v): v is number => v != null);
  return vals.length ? Math.min(...vals) : null;
}

/** Freshest timestamp across the parts that have readings. */
export function airpodsFreshestAt(b: AirpodsBatteries): number | null {
  const ats = [b.l.at, b.r.at, b.c.at].filter((v): v is number => v != null);
  return ats.length ? Math.max(...ats) : null;
}

/** Bluetooth Battery Service (0x180F) battery_level characteristic: a single uint8, 0–100. */
export function parseBatteryServiceValue(view: DataView): number | null {
  if (!view || view.byteLength < 1) return null;
  const v = view.getUint8(0);
  return v >= 0 && v <= 100 ? v : null;
}

/* ---------- Nexus Link (AirPods ↔ phone pairing) ---------- */

export type AirpodsLink = {
  itemId: string;
  code: string;
  /** handset device_id of the reporting phone (null until the phone confirms) */
  phoneDeviceId: string | null;
  createdAt: number;
  expiresAt: number;
  revoked: boolean;
};

export const LINK_HOUR_CHOICES = [1, 8, 24, 72] as const;

export function clampLinkHours(h: number): number {
  return (LINK_HOUR_CHOICES as readonly number[]).includes(h) ? h : 24;
}

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L — readable off a screen

/** 6-character link code (rng injectable for tests). */
export function makeLinkCode(rng: () => number = Math.random): string {
  let out = "";
  for (let i = 0; i < 6; i++) out += CODE_ALPHABET[Math.min(CODE_ALPHABET.length - 1, Math.floor(rng() * CODE_ALPHABET.length))];
  return out;
}

export function linkExpiresAt(now: number, hours: number): number {
  return now + clampLinkHours(hours) * 3600_000;
}

export function linkLive(link: AirpodsLink | null | undefined, now = Date.now()): boolean {
  return !!link && !link.revoked && link.expiresAt > now;
}

/**
 * The link offer travels on the phone handset row's existing `link_url` field (owner-only,
 * same row Phone Link already uses) as a `nexus://airpods-link` URL — no new table.
 */
export function linkOfferUrl(link: AirpodsLink): string {
  return `nexus://airpods-link?code=${link.code}&item=${link.itemId}&exp=${Math.round(link.expiresAt / 1000)}`;
}

export function parseLinkOffer(url: string | null | undefined, now = Date.now()): { code: string; itemId: string; expiresAt: number } | null {
  if (!url || !url.startsWith("nexus://airpods-link")) return null;
  try {
    const u = new URL(url);
    const code = (u.searchParams.get("code") ?? "").toUpperCase();
    const itemId = u.searchParams.get("item") ?? "";
    const exp = Number(u.searchParams.get("exp")) * 1000;
    if (!/^[A-Z0-9]{6}$/.test(code) || !itemId || !Number.isFinite(exp) || exp <= now) return null;
    return { code, itemId, expiresAt: exp };
  } catch {
    return null;
  }
}

/* ---------- local store (this device's view of readings) ---------- */

const readingsKey = (deviceId: string) => `nexus.readings.${deviceId}`;
const linksKey = "nexus.airpodsLinks";
const airpodsSrcKey = (itemId: string) => `nexus.airpodsSrc.${itemId}`;

function readJson<T>(key: string, fallback: T): T {
  try {
    const v = JSON.parse(localStorage.getItem(key) || "null");
    return v == null ? fallback : (v as T);
  } catch {
    return fallback;
  }
}
function writeJson(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* private mode */
  }
}

export function loadReadings(deviceId: string): BatteryReading[] {
  const rows = readJson<BatteryReading[]>(readingsKey(deviceId), []);
  return Array.isArray(rows) ? rows.filter((r) => r && r.deviceId === deviceId && typeof r.pct === "number" && typeof r.at === "number") : [];
}

export function recordReading(reading: BatteryReading): BatteryReading[] {
  const next = mergeReading(loadReadings(reading.deviceId), reading);
  writeJson(readingsKey(reading.deviceId), next);
  return next;
}

export function loadLinks(): AirpodsLink[] {
  const rows = readJson<AirpodsLink[]>(linksKey, []);
  return Array.isArray(rows) ? rows.filter((l) => l && typeof l.itemId === "string" && typeof l.code === "string") : [];
}

export function saveLink(link: AirpodsLink): AirpodsLink[] {
  const next = [...loadLinks().filter((l) => l.itemId !== link.itemId), link];
  writeJson(linksKey, next);
  return next;
}

export function linkForItem(itemId: string): AirpodsLink | null {
  return loadLinks().find((l) => l.itemId === itemId) ?? null;
}

/** Remember which source produced an item's current battery values (keyed by battery_at). */
export function rememberAirpodsSource(itemId: string, batteryAtIso: string | null, source: BatterySource) {
  writeJson(airpodsSrcKey(itemId), { at: batteryAtIso, source });
}
export function airpodsSourceFor(itemId: string, batteryAtIso: string | null): BatterySource | null {
  const v = readJson<{ at: string | null; source: BatterySource } | null>(airpodsSrcKey(itemId), null);
  return v && v.at === batteryAtIso ? v.source : null;
}
