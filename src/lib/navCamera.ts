import { angleDiff, type LL } from "./navCore.ts";

/**
 * Navigation camera maths for Wump trips (v1.85.0).
 *
 * Start Trip used to fit the whole route on screen and then nudge the camera
 * north-up once the driver had travelled 25 m. Real navigation apps fly to
 * the driver, tilt the camera and turn the map so the road ahead points up.
 * This module computes that camera (pure, testable) and applies it through
 * the map handle; the MapLibre adapter forwards bearing/pitch, and engines
 * without bearing support degrade to centre/zoom moves.
 */

export type NavView = "pov" | "north" | "overview";

export const NAV_VIEW_OPTIONS: { id: NavView; label: string }[] = [
  { id: "pov", label: "POV" },
  { id: "north", label: "North-up" },
  { id: "overview", label: "Overview" },
];

const NAV_VIEW_KEY = "nexus.wump.navview";

export function loadNavView(): NavView {
  try {
    const v = localStorage.getItem(NAV_VIEW_KEY);
    return v === "north" || v === "overview" ? v : "pov";
  } catch {
    return "pov";
  }
}

export function saveNavView(view: NavView): void {
  try {
    localStorage.setItem(NAV_VIEW_KEY, view);
  } catch {
    /* private mode — the choice just doesn't persist */
  }
}

/** Degrees into [0, 360). */
export function normalizeBearing(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/** Turn `prev` toward `next` along the shortest arc by `factor` (0..1), so a
 *  rotating map eases round corners instead of snapping. */
export function smoothBearing(prev: number | null, next: number, factor = 0.4): number {
  if (prev == null || !Number.isFinite(prev)) return normalizeBearing(next);
  return normalizeBearing(prev + angleDiff(prev, next) * Math.min(1, Math.max(0, factor)));
}

/** The point `meters` away from `from` along `bearingDeg` — used to push the
 *  camera centre ahead of the driver so they sit in the lower third of the
 *  screen with the road ahead visible, like Google/Apple navigation. */
export function lookAheadCenter(from: LL, bearingDeg: number, meters: number): LL {
  const R = 6_371_000;
  const d = meters / R;
  const br = (bearingDeg * Math.PI) / 180;
  const lat1 = (from[0] * Math.PI) / 180;
  const lng1 = (from[1] * Math.PI) / 180;
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(br));
  const lng2 = lng1 + Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return [(lat2 * 180) / Math.PI, (lng2 * 180) / Math.PI];
}

export type NavCamera = { center: LL; zoom: number; bearing: number; pitch: number };

export const NAV_POV_PITCH = 55;
export const NAV_POV_ZOOM = 17;
export const NAV_NORTH_ZOOM = 16.5;
export const NAV_LOOKAHEAD_M = 70;

/**
 * The camera for one navigation frame. Returns null for "overview" — the
 * caller fits the whole route instead and leaves the camera alone.
 * `headingDeg` is the direction of travel (route bearing preferred, GPS
 * heading as fallback); with neither, POV keeps north-up at the same tilt.
 */
export function navCamera(opts: { view: NavView; pos: LL; headingDeg: number | null }): NavCamera | null {
  if (opts.view === "overview") return null;
  if (opts.view === "north") return { center: opts.pos, zoom: NAV_NORTH_ZOOM, bearing: 0, pitch: 0 };
  const bearing = opts.headingDeg != null && Number.isFinite(opts.headingDeg) ? normalizeBearing(opts.headingDeg) : 0;
  return { center: lookAheadCenter(opts.pos, bearing, NAV_LOOKAHEAD_M), zoom: NAV_POV_ZOOM, bearing, pitch: NAV_POV_PITCH };
}

/** The slice of the map handle the nav camera needs (structural, so this
 *  module stays free of map-library imports). */
export type NavMapLike = {
  setView: (center: LL, zoom: number) => unknown;
  flyTo?: (center: LL, zoom?: number, options?: Record<string, unknown>) => unknown;
  easeTo?: (center: LL, zoom?: number, options?: Record<string, unknown>) => unknown;
  getBearing?: () => number;
};

/**
 * Move the map to a nav camera. With `fly`, use the long flyTo animation
 * (trip start / view switch); otherwise a short easeTo (per GPS fix).
 * Bearing/pitch are only sent when the engine reports bearing support —
 * otherwise the move degrades to centre/zoom, never an error.
 */
export function applyNavCamera(map: NavMapLike | null | undefined, cam: NavCamera, opts?: { fly?: boolean; durationS?: number }): boolean {
  if (!map) return false;
  const duration = opts?.durationS ?? (opts?.fly ? 1.1 : 0.55);
  const oriented = typeof map.getBearing === "function" ? { bearing: cam.bearing, pitch: cam.pitch } : {};
  try {
    if (opts?.fly && map.flyTo) map.flyTo(cam.center, cam.zoom, { duration, ...oriented });
    else if (map.easeTo) map.easeTo(cam.center, cam.zoom, { duration, ...oriented });
    else map.setView(cam.center, cam.zoom);
    return true;
  } catch {
    return false;
  }
}
