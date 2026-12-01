/** Nexus Map desk. These are local calculations, not a second Google Maps and not Discord or Telegram. */

export type LL = { lat: number; lng: number };

export const MAP_FEATURES: { id: string; title: string; blurb: string }[] = [
  { id: "grid", title: "Sayable grid", blurb: "A short code for a pin you can read out loud. It is not a street address and not What3Words." },
  { id: "walk", title: "Your walking pace", blurb: "Minutes on foot from how fast you actually walk, not a fixed 5 km/h." },
  { id: "leave-by", title: "Leave-by clock", blurb: "The time to start so you arrive by a deadline, with a buffer." },
  { id: "bearing", title: "Which way", blurb: "Compass bearing from where you are to the pin." },
  { id: "sun", title: "Sun angle", blurb: "Where the sun sits, so a photo or a drive into glare is not a surprise." },
  { id: "daylight", title: "Daylight window", blurb: "Rough sunrise and sunset at that pin." },
  { id: "balance", title: "Fair meeting point", blurb: "A point that balances several people, not just the midpoint of two." },
  { id: "cluster", title: "Pin clusters", blurb: "Groups places that sit inside one walking radius." },
  { id: "names", title: "Same-name places", blurb: "Adds the area when two results share a name." },
  { id: "walk-instead", title: "Walk instead of waiting", blurb: "If the bus wait is longer than the walk, it says so." },
  { id: "night-bus", title: "Night service", blurb: "Marks the hours when only night lines are a fair assumption." },
  { id: "last-ride", title: "Last ride home", blurb: "Warns when travel time means you miss the last departure." },
  { id: "motorway", title: "Motorway lines", blurb: "Pulls motorway and toll-like steps out of a direction list." },
  { id: "detour", title: "Detour budget", blurb: "Says whether a stop still fits the extra minutes you allowed." },
  { id: "ev-reach", title: "Battery reach", blurb: "Whether the charge you have can cover the kilometres." },
  { id: "zone-clock", title: "Clock over there", blurb: "What time it is at the pin when you know the offset." },
  { id: "meet-line", title: "Meet-up sentence", blurb: "One line with the name, the grid code, and the walk." },
  { id: "hill", title: "Hill note", blurb: "Calls out a climb or a drop between two heights." },
  { id: "rain-hold", title: "Rain hold", blurb: "Suggests waiting when the chance of rain is past your limit." },
  { id: "pace", title: "Pace from a walk", blurb: "Metres per second from distance and seconds you already covered." },
  { id: "scenic", title: "Scenic cap", blurb: "The longest detour that stays inside a percent of the direct trip." },
  { id: "step-free", title: "Step-free note", blurb: "Flags stairs instead of pretending every path is flat." },
  { id: "same-block", title: "Same block", blurb: "Treats two pins as the same corner when they round to one cell." },
  { id: "home-eta", title: "Home countdown", blurb: "Minutes until home at your current speed." },
  { id: "note-key", title: "Note on this corner", blurb: "A storage key so a private note stays with this grid cell." },
];

const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function clamp(n: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, n));
}

function pack(n: number, width: number) {
  let s = "";
  let v = Math.max(0, Math.round(n));
  for (let i = 0; i < width; i++) {
    s = ABC[v % 32] + s;
    v = Math.floor(v / 32);
  }
  return s;
}

function unpack(s: string) {
  let n = 0;
  for (const ch of s) {
    const i = ABC.indexOf(ch);
    if (i < 0) return null;
    n = n * 32 + i;
  }
  return n;
}

/** About 500 m cells. The code round-trips through parseGrid. */
export function gridCode(lat: number, lng: number) {
  const y = Math.round((clamp(lat, -90, 90) + 90) * 200);
  const x = Math.round((clamp(lng, -180, 180) + 180) * 200);
  return `${pack(y, 3)}-${pack(x, 4)}`;
}

export function parseGrid(code: string): LL | null {
  const m = code.trim().toUpperCase().match(/^([A-Z2-9]{3})-([A-Z2-9]{4})$/);
  if (!m) return null;
  const y = unpack(m[1]);
  const x = unpack(m[2]);
  if (y == null || x == null) return null;
  return { lat: y / 200 - 90, lng: x / 200 - 180 };
}

export function metersBetween(a: LL, b: LL) {
  const p = Math.PI / 180;
  const dLat = (b.lat - a.lat) * p;
  const dLng = (b.lng - a.lng) * p;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * p) * Math.cos(b.lat * p) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function walkMinutes(meters: number, paceMps = 1.3) {
  const pace = paceMps > 0.2 ? paceMps : 1.3;
  return Math.max(1, Math.round(meters / pace / 60));
}

export function leaveBy(arriveAtMs: number, travelMin: number, bufferMin: number) {
  return arriveAtMs - (Math.max(0, travelMin) + Math.max(0, bufferMin)) * 60_000;
}

export function bearingDeg(from: LL, to: LL) {
  const p = Math.PI / 180;
  const y = Math.sin((to.lng - from.lng) * p) * Math.cos(to.lat * p);
  const x = Math.cos(from.lat * p) * Math.sin(to.lat * p) - Math.sin(from.lat * p) * Math.cos(to.lat * p) * Math.cos((to.lng - from.lng) * p);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

const CARDS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
export function cardinal(deg: number) {
  return CARDS[Math.round(deg / 45) % 8];
}

/** Solar elevation and azimuth in degrees. Good enough to warn about glare, not for navigation. */
export function sunPosition(lat: number, lng: number, when: Date) {
  const start = Date.UTC(when.getUTCFullYear(), 0, 0);
  const day = Math.floor((when.getTime() - start) / 86400000);
  const decl = 23.44 * Math.sin((2 * Math.PI * (284 + day)) / 365);
  const hour = when.getUTCHours() + when.getUTCMinutes() / 60 + lng / 15;
  const ha = (hour - 12) * 15;
  const p = Math.PI / 180;
  const elev = Math.asin(Math.sin(lat * p) * Math.sin(decl * p) + Math.cos(lat * p) * Math.cos(decl * p) * Math.cos(ha * p)) / p;
  const az = Math.atan2(Math.sin(ha * p), Math.cos(ha * p) * Math.sin(lat * p) - Math.tan(decl * p) * Math.cos(lat * p)) / p;
  return { elevation: Math.round(elev), azimuth: Math.round((az + 360) % 360) };
}

export function daylightWindow(lat: number, when: Date) {
  const start = Date.UTC(when.getUTCFullYear(), 0, 0);
  const day = Math.floor((when.getTime() - start) / 86400000);
  const decl = 23.44 * Math.sin((2 * Math.PI * (284 + day)) / 365);
  const p = Math.PI / 180;
  const cosHa = -Math.tan(lat * p) * Math.tan(decl * p);
  if (cosHa <= -1) return { riseMin: 0, setMin: 24 * 60, allDay: true };
  if (cosHa >= 1) return { riseMin: null, setMin: null, allDay: false };
  const ha = Math.acos(cosHa) / p / 15;
  return { riseMin: Math.round((12 - ha) * 60), setMin: Math.round((12 + ha) * 60), allDay: false };
}

export function balancePoint(points: LL[]): LL | null {
  if (!points.length) return null;
  let lat = points.reduce((s, p) => s + p.lat, 0) / points.length;
  let lng = points.reduce((s, p) => s + p.lng, 0) / points.length;
  for (let k = 0; k < 12; k++) {
    let wlat = 0, wlng = 0, w = 0;
    for (const p of points) {
      const d = Math.max(1, metersBetween({ lat, lng }, p));
      wlat += p.lat / d;
      wlng += p.lng / d;
      w += 1 / d;
    }
    if (!w) break;
    lat = wlat / w;
    lng = wlng / w;
  }
  return { lat, lng };
}

export function clusterPins<T extends LL & { id: string }>(pins: T[], radiusM: number) {
  const used = new Set<string>();
  const groups: T[][] = [];
  for (const pin of pins) {
    if (used.has(pin.id)) continue;
    const group = pins.filter((other) => !used.has(other.id) && metersBetween(pin, other) <= radiusM);
    for (const other of group) used.add(other.id);
    groups.push(group);
  }
  return groups;
}

export function disambiguate(hits: { name: string; area?: string | null }[]) {
  const counts = new Map<string, number>();
  for (const hit of hits) counts.set(hit.name.trim().toLowerCase(), (counts.get(hit.name.trim().toLowerCase()) ?? 0) + 1);
  return hits.map((hit) => {
    const shared = (counts.get(hit.name.trim().toLowerCase()) ?? 0) > 1;
    const area = hit.area?.trim();
    return { ...hit, label: shared && area ? `${hit.name} · ${area}` : hit.name };
  });
}

export function walkInstead(waitMin: number, walkMin: number) {
  return walkMin > 0 && waitMin >= walkMin;
}

export function nightService(hour: number) {
  const h = ((hour % 24) + 24) % 24;
  return h >= 23 || h < 5;
}

export function missLastRide(nowMs: number, lastDepartureMs: number, travelMin: number) {
  return nowMs + Math.max(0, travelMin) * 60_000 > lastDepartureMs;
}

export function motorwayLines(steps: string[]) {
  return steps.filter((step) => /\b(motorway|autobahn|autoroute|toll|M\d+)\b/i.test(step));
}

export function detourOk(baseMin: number, extraMin: number, budgetMin: number) {
  return extraMin <= budgetMin && extraMin >= 0 && baseMin >= 0;
}

export function evReach(km: number, whPerKm: number, batteryWh: number) {
  if (whPerKm <= 0) return false;
  return batteryWh / whPerKm >= km;
}

export function zoneClock(utcMs: number, offsetMin: number) {
  const shifted = new Date(utcMs + offsetMin * 60_000);
  const h = shifted.getUTCHours();
  const m = shifted.getUTCMinutes();
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function meetSentence(name: string, code: string, minutes: number) {
  return `Meet at ${name} (${code}), about ${minutes} min on foot.`;
}

export function hillNote(startM: number, endM: number) {
  const delta = Math.round(endM - startM);
  if (Math.abs(delta) < 15) return "Mostly flat.";
  return delta > 0 ? `Climb of about ${delta} m.` : `Drop of about ${Math.abs(delta)} m.`;
}

export function rainHold(probability: number, limit = 0.4) {
  return probability >= limit;
}

export function paceFromWalk(meters: number, seconds: number) {
  if (seconds <= 0 || meters < 0) return null;
  return Math.round((meters / seconds) * 100) / 100;
}

export function scenicCap(baseMin: number, percent: number) {
  return Math.round(baseMin * (1 + Math.max(0, percent) / 100));
}

export function stepFreeNote(stairCount: number) {
  if (stairCount <= 0) return "No stairs in the steps you listed.";
  return stairCount === 1 ? "1 stair section." : `${stairCount} stair sections.`;
}

export function sameBlock(a: LL, b: LL, cell = 0.001) {
  return Math.abs(a.lat - b.lat) < cell && Math.abs(a.lng - b.lng) < cell;
}

export function homeEtaMinutes(meters: number, speedMps: number) {
  if (speedMps < 0.4) return null;
  return Math.max(1, Math.round(meters / speedMps / 60));
}

export function noteKey(lat: number, lng: number) {
  return `nexus.mapNote.${gridCode(lat, lng)}`;
}
