/** Distance and speed units for Wump. Metric stays the default. */

export type WumpUnits = "metric" | "imperial";

const KEY = "wump.units.v1";

export function isWumpUnits(value: string | null | undefined): value is WumpUnits {
  return value === "metric" || value === "imperial";
}

export function loadWumpUnits(): WumpUnits {
  try {
    const value = localStorage.getItem(KEY);
    if (isWumpUnits(value)) return value;
  } catch {
    /* private mode or server render */
  }
  return "metric";
}

export function saveWumpUnits(units: WumpUnits) {
  try {
    localStorage.setItem(KEY, units);
  } catch {
    /* private mode */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event("wump-units"));
  return units;
}

export function wumpDistanceLabel(meters: number | null | undefined) {
  if (meters == null || !Number.isFinite(meters) || meters < 0) return null;
  return formatWumpDistance(meters, loadWumpUnits());
}

export function formatWumpSpeed(mps: number | null | undefined, units: WumpUnits = loadWumpUnits()) {
  if (mps == null || !Number.isFinite(mps) || mps < 0.6) return null;
  if (units === "imperial") return `${Math.round(mps * 2.23694)} mph`;
  return `${Math.round(mps * 3.6)} km/h`;
}

export function formatWumpDistance(meters: number, units: WumpUnits = "metric") {
  const m = Math.max(0, Math.round(meters));
  if (units === "imperial") {
    const feet = Math.round(m * 3.28084);
    const miles = m / 1609.344;
    const mileText = miles < 10 ? miles.toFixed(2) : miles.toFixed(1);
    const grouped = String(feet).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return `${grouped} ft · ${mileText} mi`;
  }
  const km = m / 1000;
  const kmText = km < 10 ? km.toFixed(2) : km.toFixed(1);
  const grouped = String(m).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${grouped} m · ${kmText} km`;
}
