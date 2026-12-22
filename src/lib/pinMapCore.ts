// Pin map core (pure): decides when a Leaflet pin map must move its VIEW,
// as opposed to just nudging its markers.
//
// Why this exists (the battery-click freeze, fixed in 1.49.0): PinMap used to
// key its whole create/destroy effect on pin coordinates at toFixed(4)
// (~11 m). A phone reporting live location jitters across an 11 m cell every
// few seconds, so opening Devices & items tore down and rebuilt the entire
// Leaflet map — tile reloads and all — over and over, saturating the main
// thread until the page felt frozen. Now the map is created ONCE; markers
// move in place on every update, and the view only refits when a pin has
// genuinely moved (REFIT_M) or the pin set changed.

export type PinLike = { id: string; lat: number; lng: number };

/** Metres a pin must move before the map view refits around it. */
export const REFIT_M = 150;

const EARTH_R = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in metres between two coordinates. */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * A coarse signature of the pin SET + positions, quantized to ~REFIT_M cells:
 * identical for sub-cell GPS jitter (however often it re-renders), different
 * when a pin is added/removed or moves to a neighbouring cell. The map effect
 * refits the view only when this changes; marker positions always update.
 */
export function pinFitSignature(pins: readonly PinLike[], pathLength = 0): string {
  const cell = 0.0015; // ≈167 m of latitude — one refit cell
  const parts = pins.map((p) => `${p.id}:${Math.round(p.lat / cell)}:${Math.round(p.lng / cell)}`).sort();
  return `${parts.join("|")}#${pathLength}`;
}

/** True when any pin moved at least `meters` from its previous position (or the set changed). */
export function anyPinMoved(prev: readonly PinLike[], next: readonly PinLike[], meters = REFIT_M): boolean {
  if (prev.length !== next.length) return true;
  const byId = new Map(prev.map((p) => [p.id, p]));
  for (const p of next) {
    const old = byId.get(p.id);
    if (!old) return true;
    if (distanceMeters(old, p) >= meters) return true;
  }
  return false;
}
