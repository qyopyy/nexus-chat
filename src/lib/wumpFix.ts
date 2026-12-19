/** GPS sample filter for Wump Live. Drops stale, coarse, and teleport jumps, then lightly smooths jitter. */

export type WumpFix = {
  lat: number;
  lng: number;
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
  at: number;
};

export type FixQuality = "good" | "fair" | "weak" | "unknown";

export type FixDecision = {
  ok: boolean;
  reason?: "invalid" | "coarse" | "jump" | "downgrade";
  fix: WumpFix;
};

const EARTH_M = 6_371_000;
/** Faster than a highway sprint — treat as a bad sample unless the last fix is old. */
const MAX_SPEED_MPS = 68;
const JUMP_FLOOR_M = 85;
const COARSE_M = 2_400;
const STALE_MS = 18_000;
const DOWNGRADE_RATIO = 3.4;

export function metersBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function validCoord(lat: number, lng: number) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

export function fixQuality(accuracy: number | null | undefined): FixQuality {
  if (accuracy == null || !Number.isFinite(accuracy) || accuracy < 0) return "unknown";
  if (accuracy <= 25) return "good";
  if (accuracy <= 80) return "fair";
  return "weak";
}

export function fixQualityLabel(accuracy: number | null | undefined) {
  const q = fixQuality(accuracy);
  if (q === "good") return "GPS good";
  if (q === "fair") return "GPS fair";
  if (q === "weak") return "GPS weak";
  return "GPS";
}

export function accuracyLabel(accuracy: number | null | undefined) {
  if (accuracy == null || !Number.isFinite(accuracy) || accuracy < 0) return null;
  if (accuracy < 10) return `±${Math.max(1, Math.round(accuracy))} m`;
  if (accuracy < 1000) return `±${Math.round(accuracy)} m`;
  return `±${(accuracy / 1000).toFixed(1)} km`;
}

export function trailShouldBreak(
  prev: { lat: number; lng: number } | null,
  next: { lat: number; lng: number },
  maxJumpM = 160,
) {
  if (!prev) return false;
  return metersBetween(prev, next) > maxJumpM;
}

function accuracyOf(fix: WumpFix) {
  return fix.accuracy != null && Number.isFinite(fix.accuracy) && fix.accuracy > 0 ? fix.accuracy : 45;
}

function smoothToward(prev: WumpFix, next: WumpFix): WumpFix {
  const dist = metersBetween(prev, next);
  const gate = Math.max(accuracyOf(prev), accuracyOf(next), 8);
  if (dist > gate * 1.15) return next;
  const prevW = 1 / accuracyOf(prev) ** 2;
  const nextW = 1 / accuracyOf(next) ** 2;
  const w = nextW / (prevW + nextW);
  const blend = Math.min(0.82, Math.max(0.28, w));
  return {
    ...next,
    lat: prev.lat + (next.lat - prev.lat) * blend,
    lng: prev.lng + (next.lng - prev.lng) * blend,
    accuracy: Math.min(accuracyOf(prev), accuracyOf(next)),
  };
}

export function acceptFix(
  prev: WumpFix | null,
  sample: {
    lat: number;
    lng: number;
    accuracy?: number | null;
    heading?: number | null;
    speed?: number | null;
    at?: number;
  },
): FixDecision {
  const at = sample.at ?? Date.now();
  const next: WumpFix = {
    lat: sample.lat,
    lng: sample.lng,
    accuracy: sample.accuracy != null && Number.isFinite(sample.accuracy) ? sample.accuracy : null,
    heading: sample.heading != null && Number.isFinite(sample.heading) ? sample.heading : null,
    speed: sample.speed != null && Number.isFinite(sample.speed) ? sample.speed : null,
    at,
  };
  if (!validCoord(next.lat, next.lng)) return { ok: false, reason: "invalid", fix: next };
  if (!prev) {
    if (next.accuracy != null && next.accuracy > COARSE_M) return { ok: false, reason: "coarse", fix: next };
    return { ok: true, fix: next };
  }

  const age = Math.max(0, at - prev.at);
  const dist = metersBetween(prev, next);
  const stale = age >= STALE_MS;
  const nextAcc = next.accuracy;
  const prevAcc = prev.accuracy;

  if (!stale && nextAcc != null && nextAcc > COARSE_M && (prevAcc == null || prevAcc < 400)) {
    return { ok: false, reason: "coarse", fix: prev };
  }

  if (!stale && prevAcc != null && nextAcc != null && nextAcc > 80 && nextAcc > prevAcc * DOWNGRADE_RATIO && dist < nextAcc) {
    return { ok: false, reason: "downgrade", fix: prev };
  }

  const dt = Math.max(age / 1000, 0.35);
  const implied = dist / dt;
  const jumpGate = Math.max(JUMP_FLOOR_M, accuracyOf(prev) + accuracyOf(next) + 25);
  if (!stale && dist > jumpGate && implied > MAX_SPEED_MPS) {
    return { ok: false, reason: "jump", fix: prev };
  }

  return { ok: true, fix: smoothToward(prev, next) };
}

let lastAccepted: WumpFix | null = null;

export function resetWumpFix() {
  lastAccepted = null;
}

export function peekWumpFix() {
  return lastAccepted;
}

/** Shared Live filter so watch samples and heartbeats cannot overwrite a better recent fix. */
export function takeWumpFix(sample: {
  lat: number;
  lng: number;
  accuracy?: number | null;
  heading?: number | null;
  speed?: number | null;
  at?: number;
}): WumpFix | null {
  const decision = acceptFix(lastAccepted, sample);
  if (!decision.ok) return null;
  lastAccepted = decision.fix;
  return decision.fix;
}

export function splitTrail(
  points: [number, number][],
  maxJumpM = 160,
): [number, number][][] {
  const segments: [number, number][][] = [];
  let current: [number, number][] = [];
  for (const point of points) {
    const prev = current[current.length - 1];
    if (prev && trailShouldBreak({ lat: prev[0], lng: prev[1] }, { lat: point[0], lng: point[1] }, maxJumpM)) {
      if (current.length >= 2) segments.push(current);
      current = [point];
      continue;
    }
    current.push(point);
  }
  if (current.length >= 2) segments.push(current);
  return segments;
}
