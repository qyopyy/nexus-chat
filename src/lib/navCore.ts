// Pure turn-by-turn maths for Nexus Map: where am I on the route, what is the next manoeuvre, how far is left.
// No DOM, no Leaflet: easy to test. Coordinates are [lat, lng].
export type LL = [number, number];
export type Step = { text: string; distance: number };
export type Path = { pts: LL[]; cum: number[]; total: number };

const R = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export function haversine(a: LL, b: LL): number {
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Compass bearing a → b in degrees, 0 = north, clockwise. */
export function bearing(a: LL, b: LL): number {
  const f1 = rad(a[0]);
  const f2 = rad(b[0]);
  const dl = rad(b[1] - a[1]);
  const y = Math.sin(dl) * Math.cos(f2);
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

/** Signed shortest turn from angle a to angle b, in (-180, 180]. */
export function angleDiff(a: number, b: number): number {
  return ((((b - a) % 360) + 540) % 360) - 180;
}

/** Next angle that continues from `prev` the short way round, so CSS rotations never spin the long way. */
export function unwrapAngle(prev: number, next: number): number {
  return prev + angleDiff(prev, next);
}

export function buildPath(pts: LL[]): Path {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + haversine(pts[i - 1], pts[i]));
  return { pts, cum, total: cum[cum.length - 1] ?? 0 };
}

export type Projection = { dist: number; off: number; seg: number; point: LL; heading: number };

function projectOn(path: Path, p: LL, from: number, to: number): Projection | null {
  const { pts, cum } = path;
  const mx = Math.cos(rad(p[0])) * 111_320;
  const my = 110_540;
  let best: Projection | null = null;
  for (let i = Math.max(0, from); i < Math.min(pts.length - 1, to); i++) {
    const ax = (pts[i][1] - p[1]) * mx;
    const ay = (pts[i][0] - p[0]) * my;
    const bx = (pts[i + 1][1] - p[1]) * mx;
    const by = (pts[i + 1][0] - p[0]) * my;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
    const cx = ax + t * dx;
    const cy = ay + t * dy;
    const off = Math.hypot(cx, cy);
    if (!best || off < best.off) {
      const segLen = cum[i + 1] - cum[i];
      best = {
        dist: cum[i] + segLen * t,
        off,
        seg: i,
        point: [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t],
        heading: bearing(pts[i], pts[i + 1]),
      };
    }
  }
  return best;
}

/** Nearest point on the route. `hint` is the last known segment: searched first so a loop or an out-and-back can't make you jump. */
export function project(path: Path, p: LL, hint = 0): Projection {
  const n = path.pts.length;
  if (n < 2) return { dist: 0, off: 0, seg: 0, point: path.pts[0] ?? p, heading: 0 };
  const near = projectOn(path, p, hint - 4, hint + 60);
  if (near && near.off < 40) return near;
  const all = projectOn(path, p, 0, n - 1)!;
  return near && near.off <= all.off + 5 ? near : all;
}

/** The point `dist` metres along the route (clamped) and the heading there. */
export function pointAt(path: Path, dist: number): { point: LL; heading: number; seg: number } {
  const { pts, cum, total } = path;
  if (pts.length < 2) return { point: pts[0] ?? [0, 0], heading: 0, seg: 0 };
  const d = Math.max(0, Math.min(total, dist));
  let lo = 0;
  let hi = cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= d) lo = mid;
    else hi = mid;
  }
  const segLen = cum[lo + 1] - cum[lo];
  const t = segLen === 0 ? 0 : (d - cum[lo]) / segLen;
  return {
    point: [pts[lo][0] + (pts[lo + 1][0] - pts[lo][0]) * t, pts[lo][1] + (pts[lo + 1][1] - pts[lo][1]) * t],
    heading: bearing(pts[lo], pts[lo + 1]),
    seg: lo,
  };
}

/** Where each step begins along the route (steps carry distances only, so they are scaled to the real path length). */
export function stepStarts(steps: Step[], total: number): number[] {
  const sum = steps.reduce((s, x) => s + Math.max(0, x.distance), 0);
  const k = sum > 0 ? total / sum : 1;
  const out: number[] = [];
  let at = 0;
  for (const s of steps) {
    out.push(at);
    at += Math.max(0, s.distance) * k;
  }
  return out;
}

export type Upcoming = { index: number; text: string; distance: number; kind: ManeuverKind; arrive: boolean };

/** The instruction to show now: the next manoeuvre ahead, with the distance until it. */
export function upcoming(steps: Step[], starts: number[], dist: number, total: number): Upcoming {
  if (!steps.length) return { index: 0, text: "Follow the route", distance: Math.max(0, total - dist), kind: "straight", arrive: false };
  let idx = steps.length - 1;
  for (let i = 1; i < steps.length; i++) {
    if (starts[i] > dist + 3) {
      idx = i;
      break;
    }
  }
  if (dist < 20 && steps.length > 1) idx = 0;
  const nextStart = idx === 0 ? (starts[1] ?? total) : (starts[idx] ?? total);
  const text = steps[idx].text;
  const arrive = idx === steps.length - 1 && /arrive/i.test(text);
  return { index: idx, text, distance: Math.max(0, Math.round(nextStart - dist)), kind: maneuverKind(text), arrive };
}

export type ManeuverKind = "straight" | "left" | "right" | "slight-left" | "slight-right" | "sharp-left" | "sharp-right" | "uturn" | "roundabout" | "arrive";

/** Arrow to draw for an instruction (steps come as plain text from the router). */
export function maneuverKind(text: string): ManeuverKind {
  const t = text.toLowerCase();
  if (/arrive/.test(t)) return "arrive";
  if (/roundabout|rotary/.test(t)) return "roundabout";
  if (/u-?turn/.test(t)) return "uturn";
  if (/sharp(ly)? left/.test(t)) return "sharp-left";
  if (/sharp(ly)? right/.test(t)) return "sharp-right";
  if (/slight(ly)? left/.test(t)) return "slight-left";
  if (/slight(ly)? right/.test(t)) return "slight-right";
  if (/\bleft\b/.test(t)) return "left";
  if (/\bright\b/.test(t)) return "right";
  return "straight";
}

/** What is left of the trip, from how far along you are. */
export function remaining(totalMeters: number, totalSeconds: number, dist: number): { meters: number; seconds: number } {
  const meters = Math.max(0, totalMeters - dist);
  const frac = totalMeters > 0 ? meters / totalMeters : 0;
  return { meters, seconds: Math.round(totalSeconds * frac) };
}

/** Clock time of arrival, e.g. "19:42". */
export function arrivalClock(now: Date, seconds: number): string {
  const t = new Date(now.getTime() + seconds * 1000);
  return `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
}

/** What the voice says: "In 300 metres, turn left onto X". */
export function spoken(text: string, distance: number, imperial = false): string {
  const t = text.charAt(0).toLowerCase() + text.slice(1);
  if (/arrive/i.test(text)) return distance > 40 ? `In ${say(distance, imperial)}, you will arrive at your destination` : "You have arrived";
  if (distance < 30) return text;
  return `In ${say(distance, imperial)}, ${t}`;
}

function say(m: number, imperial: boolean): string {
  if (imperial) {
    const ft = m * 3.28084;
    if (ft < 900) return `${Math.max(50, Math.round(ft / 50) * 50)} feet`;
    const mi = m / 1609.344;
    return `${mi < 10 ? mi.toFixed(1) : Math.round(mi)} miles`;
  }
  if (m < 950) return `${Math.max(50, Math.round(m / 50) * 50)} metres`;
  const km = m / 1000;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} kilometres`;
}

/** Off the route for real (not GPS noise): more than this many metres away. */
export const OFF_ROUTE_M = { drive: 55, bike: 40, walk: 30 } as const;
/** How long an off-route excursion must last before a reroute fires (v1.67.0). */
export const OFF_ROUTE_SUSTAIN_MS = 10_000;
/** Along-route metres left at (or under) which the trip counts as arrived. */
export const ARRIVE_WITHIN_M = 30;

/**
 * Sustained off-route tracking (v1.67.0). Feed every GPS fix: returns the
 * timestamp the current excursion beyond `limit` metres began, or null while
 * on/near the line. A single stray fix starts the clock, but drifting back
 * inside the limit resets it — so GPS noise never triggers a reroute, only a
 * real, sustained detour does.
 */
export function offRouteSince(prev: number | null, off: number, limit: number, now: number): number | null {
  if (!(off > limit)) return null;
  return prev ?? now;
}

/** True when an off-route excursion has lasted at least `sustainMs`. */
export function offRouteDue(since: number | null, now: number, sustainMs: number = OFF_ROUTE_SUSTAIN_MS): boolean {
  return since != null && now - since >= sustainMs;
}

/**
 * Arrived = almost nothing left along the route AND genuinely under way
 * (travelled past the threshold), so a route that starts at the destination
 * doesn't "arrive" before it begins.
 */
export function hasArrived(remainM: number, travelledM: number, threshold: number = ARRIVE_WITHIN_M): boolean {
  return travelledM > threshold && remainM <= threshold;
}

/** 0..1 progress along the route. */
export function routeProgress(dist: number, total: number): number {
  if (!(total > 0)) return 0;
  return Math.max(0, Math.min(1, dist / total));
}
/** Metres out from a manoeuvre at which the voice speaks. */
export const ANNOUNCE_M = { drive: [600, 200, 50], bike: [200, 60], walk: [80, 25] } as const;
/** Cruising speed used by the demo drive, m/s. */
export const DEMO_SPEED = { drive: 15, bike: 6, walk: 1.8 } as const;
