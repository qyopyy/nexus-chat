// What the transit layer shows: on/off and which kinds of vehicles. Kept on this device.
import { isMode, MODES, type Mode } from "./types";

export type TransitPrefs = { on: boolean; modes: Mode[] };
export const DEFAULT_TRANSIT: TransitPrefs = { on: false, modes: ["train", "suburban", "hev", "metro", "tram", "ferry"] };
const KEY = "nx.transit.prefs";

export function cleanTransit(raw: unknown): TransitPrefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const modes = Array.isArray(r.modes) ? [...new Set(r.modes.filter(isMode))] : DEFAULT_TRANSIT.modes;
  return { on: r.on === true, modes: modes.length ? modes : DEFAULT_TRANSIT.modes };
}
export function loadTransit(): TransitPrefs {
  try {
    return cleanTransit(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return DEFAULT_TRANSIT;
  }
}
export function saveTransit(p: TransitPrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* private mode */
  }
}
export { MODES };
