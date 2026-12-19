/** Full-screen Wump helpers. Pure so the map chrome and tests share one rule. */

export type WumpShareMode = "precise" | "blurred" | "frozen" | "ghost";

const MODES: WumpShareMode[] = ["precise", "blurred", "frozen", "ghost"];

export function isWumpShareMode(value: string | null | undefined): value is WumpShareMode {
  return !!value && (MODES as string[]).includes(value);
}

/**
 * Battery percent worth showing on a pin.
 * Missing, NaN, and 0 stay hidden — iOS often reports 0 when the level is unavailable.
 */
export function knownBatteryPct(pct: number | null | undefined): number | null {
  if (pct == null || !Number.isFinite(Number(pct))) return null;
  const n = Math.round(Number(pct));
  if (n <= 0 || n > 100) return null;
  return n;
}

/** One caption under your own pin. A second pill (username + place + "You") overlaps the street name. */
export function selfPinCaption(place: string | null | undefined): string {
  const text = (place || "").replace(/\s+/g, " ").trim();
  if (!text) return "You";
  return text.length > 28 ? `${text.slice(0, 27)}…` : text;
}

export function metersBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371000;
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export type HangoutPerson = { id: string; name: string; lat: number; lng: number };

/** Friends within `radiusM` of you, or a pair of friends that close to each other. */
export function hangoutGroup(me: { lat: number; lng: number } | null, people: HangoutPerson[], radiusM = 150) {
  const nearMe = me ? people.filter((p) => metersBetween(me, p) <= radiusM) : [];
  const ids = new Set(nearMe.map((p) => p.id));
  for (let i = 0; i < people.length; i++) {
    for (let j = i + 1; j < people.length; j++) {
      if (metersBetween(people[i], people[j]) > radiusM) continue;
      ids.add(people[i].id);
      ids.add(people[j].id);
    }
  }
  return people.filter((p) => ids.has(p.id));
}

export function hangoutTitle(people: { name: string }[]) {
  if (people.length === 0) return null;
  const names = people.map((p) => p.name).filter(Boolean).slice(0, 3);
  const extra = people.length - names.length;
  const who = names.join(", ") + (extra > 0 ? ` +${extra}` : "");
  return people.length === 1 ? `${who} is nearby` : `Hanging out · ${who}`;
}

/** Metres and kilometres together, so a nearby friend is never only one unit. */
export function distanceLabel(meters: number | null | undefined) {
  if (meters == null || !Number.isFinite(meters) || meters < 0) return null;
  const m = Math.max(0, Math.round(meters));
  const km = m / 1000;
  const kmText = km < 10 ? km.toFixed(2) : km.toFixed(1);
  const grouped = String(m).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${grouped} m · ${kmText} km`;
}

/** Same label as distanceLabel, using the saved Wump unit choice. */
export function distanceLabelForUnits(meters: number | null | undefined, units: "metric" | "imperial") {
  if (meters == null || !Number.isFinite(meters) || meters < 0) return null;
  if (units !== "imperial") return distanceLabel(meters);
  const m = Math.max(0, Math.round(meters));
  const feet = Math.round(m * 3.28084);
  const miles = m / 1609.344;
  const mileText = miles < 10 ? miles.toFixed(2) : miles.toFixed(1);
  const grouped = String(feet).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${grouped} ft · ${mileText} mi`;
}

/** Rough walk time from a straight-line distance. Real directions replace this when the route API answers. */
export function walkMinutes(meters: number | null | undefined) {
  if (meters == null || !Number.isFinite(meters) || meters < 0) return null;
  return Math.max(1, Math.round(meters / 80));
}
