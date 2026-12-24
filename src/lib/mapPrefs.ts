// Nexus Map settings kept on this device: theme, map style, vehicle, voice, units, map orientation.
import { DEFAULT_VEHICLE, isHexColor, isVehicleId, type VehicleId } from "./navVehicles";
import { DEFAULT_MAP_THEME, allMapThemes } from "./mapThemes";
import { DEFAULT_EV, isPowertrain, isRouteBias, type EvPrefs, type Powertrain, type RouteBias } from "./energy";

export type MapStyleId = "streets" | "dark" | "satellite" | "hybrid" | "outdoors" | "cycling" | "terrain";
export type MapPrefs = {
  theme: string;
  style: MapStyleId | null; // null = follows the theme
  vehicle: { id: VehicleId; color: string };
  voice: boolean;
  units: "km" | "mi";
  headingUp: boolean;
  /** What you drive; null = not asked yet (the first car route asks). */
  powertrain: Powertrain | null;
  ev: EvPrefs;
  routeBias: RouteBias;
  friends: boolean; // show friends who are nearby
  shareLocation: boolean; // let friends see me on their map (uses Nexus Bump sharing)
};
export const DEFAULT_PREFS: MapPrefs = {
  theme: DEFAULT_MAP_THEME,
  style: null,
  vehicle: DEFAULT_VEHICLE,
  voice: true,
  units: "km",
  headingUp: true,
  powertrain: null,
  ev: DEFAULT_EV,
  routeBias: "balanced",
  friends: true,
  shareLocation: false,
};
const KEY = "nx.map.prefs";
const STYLES = ["streets", "dark", "satellite", "hybrid", "outdoors", "cycling", "terrain"];

function num(v: unknown, lo: number, hi: number, d: number): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d;
}

/** Accepts whatever is in storage and returns only valid values. */
export function cleanPrefs(raw: unknown): MapPrefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const v = (r.vehicle && typeof r.vehicle === "object" ? r.vehicle : {}) as Record<string, unknown>;
  const ev = (r.ev && typeof r.ev === "object" ? r.ev : {}) as Record<string, unknown>;
  const themes = allMapThemes();
  return {
    theme: typeof r.theme === "string" && themes.some((t) => t.id === r.theme) ? r.theme : DEFAULT_PREFS.theme,
    style: typeof r.style === "string" && STYLES.includes(r.style) ? (r.style as MapStyleId) : null,
    vehicle: { id: isVehicleId(v.id) ? v.id : DEFAULT_VEHICLE.id, color: isHexColor(v.color) ? v.color : DEFAULT_VEHICLE.color },
    voice: typeof r.voice === "boolean" ? r.voice : true,
    units: r.units === "mi" ? "mi" : "km",
    headingUp: typeof r.headingUp === "boolean" ? r.headingUp : true,
    powertrain: isPowertrain(r.powertrain) ? r.powertrain : null,
    ev: {
      batteryKwh: num(ev.batteryKwh, 10, 250, DEFAULT_EV.batteryKwh),
      socPct: num(ev.socPct, 5, 100, DEFAULT_EV.socPct),
    },
    routeBias: isRouteBias(r.routeBias) ? r.routeBias : "balanced",
    friends: typeof r.friends === "boolean" ? r.friends : true,
    shareLocation: r.shareLocation === true,
  };
}
export function loadPrefs(): MapPrefs {
  try {
    return cleanPrefs(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return DEFAULT_PREFS;
  }
}
export function savePrefs(p: MapPrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* private mode */
  }
}

// ---- units
export function fmtDist(m: number, units: "km" | "mi"): string {
  if (!Number.isFinite(m) || m < 0) return "";
  if (units === "mi") {
    const ft = m * 3.28084;
    if (ft < 500) return `${Math.max(10, Math.round(ft / 10) * 10)} ft`;
    const mi = m / 1609.344;
    return `${mi < 10 ? mi.toFixed(1) : Math.round(mi)} mi`;
  }
  if (m < 950) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  return `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`;
}
/** Speed from metres per second. */
export function fmtSpeed(mps: number, units: "km" | "mi"): { value: number; unit: string } {
  const v = Math.max(0, mps || 0);
  return units === "mi" ? { value: Math.round(v * 2.23694), unit: "mph" } : { value: Math.round(v * 3.6), unit: "km/h" };
}
