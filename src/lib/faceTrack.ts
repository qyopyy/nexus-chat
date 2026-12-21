/**
 * Pure face-tracking helpers for V-Avatar (tested without a browser).
 * MediaPipe does detection on-device; this layer makes its output stable:
 * neutral-pose calibration, outlier rejection, blink/mouth mapping with
 * hysteresis/deadzone, head pose from the facial transformation matrix,
 * and a tracking-quality score for UI hints. Nothing leaves the device.
 */
export type PoseLike = {
  yaw: number; pitch: number; roll: number;
  blinkL: number; blinkR: number; mouth: number;
  smile: number; gazeX: number; gazeY: number; brow: number;
};
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const KEYS = ["yaw", "pitch", "roll", "blinkL", "blinkR", "mouth", "smile", "gazeX", "gazeY", "brow"] as const;

/** Blink blendshape (0 open..1 closed) -> eye openness 1..0, with a soft knee. */
export function blinkOpenness(score: number, baseline = 0): number {
  const v = clamp((score - baseline - 0.12) / 0.5, 0, 1);
  return 1 - v * v * (3 - 2 * v); // smoothstep: no snap at the ends
}
/** Jaw/mouth blendshapes -> mouth openness, deadzone kills resting jitter. */
export function mouthOpenness(jawOpen: number, funnel = 0, baseline = 0): number {
  const v = Math.max(0, jawOpen - baseline - 0.04) * 1.9 + Math.max(0, funnel - 0.1) * 0.4;
  return clamp(v, 0, 1);
}

/**
 * Head pose from MediaPipe's 4x4 facial transformation matrix (column-major).
 * Returns radians, sign-flipped so the avatar moves like a mirror reflection.
 * Null when the matrix is missing/degenerate (caller falls back to landmarks).
 */
export function poseFromMatrix(m: ArrayLike<number> | undefined | null): { yaw: number; pitch: number; roll: number } | null {
  if (!m || m.length < 16) return null;
  // rotation part, column-major: r[row][col] = m[col*4+row]
  const r00 = m[0], r10 = m[1], r20 = m[2];
  const r21 = m[6], r22 = m[10];
  if (![r00, r10, r20, r21, r22].every(Number.isFinite)) return null;
  const sy = clamp(-r20, -1, 1);
  if (Math.abs(r00) < 1e-6 && Math.abs(r10) < 1e-6) return null;
  return {
    yaw: -Math.asin(sy),
    pitch: Math.atan2(r21, r22),
    roll: -Math.atan2(r10, r00),
  };
}

/** Blend matrix pose (accurate) with landmark pose (stable at extremes). */
export function blendHeadPose(
  landmark: { yaw: number; pitch: number; roll: number },
  matrix: { yaw: number; pitch: number; roll: number } | null,
): { yaw: number; pitch: number; roll: number } {
  if (!matrix) return landmark;
  // matrix radians -> avatar units (landmark yaw ~ +-1 at full turn)
  const m = { yaw: clamp(matrix.yaw * 1.6, -1.2, 1.2), pitch: clamp(matrix.pitch * 1.4, -1, 1), roll: clamp(matrix.roll, -0.9, 0.9) };
  const w = 0.55;
  return {
    yaw: landmark.yaw * (1 - w) + m.yaw * w,
    pitch: landmark.pitch * (1 - w) + m.pitch * w,
    roll: landmark.roll * (1 - w) + m.roll * w,
  };
}

/**
 * Neutral calibration: average the first N good samples (user looking at the
 * camera naturally), then subtract that offset so "straight ahead" is truly
 * straight even if the camera sits off to one side. Recalibratable anytime.
 */
export class PoseCalibrator {
  private sum: PoseLike | null = null;
  private n = 0;
  offset: PoseLike | null = null;
  private needed: number;
  constructor(needed = 18) { this.needed = needed; }
  get calibrating() { return !this.offset; }
  get progress() { return this.offset ? 1 : Math.min(1, this.n / this.needed); }
  recalibrate() { this.sum = null; this.n = 0; this.offset = null; }
  /** feed a raw pose; returns calibrated pose (raw until calibration completes) */
  apply(p: PoseLike): PoseLike {
    if (!this.offset) {
      this.sum ??= { yaw: 0, pitch: 0, roll: 0, blinkL: 0, blinkR: 0, mouth: 0, smile: 0, gazeX: 0, gazeY: 0, brow: 0 };
      for (const k of KEYS) this.sum[k] += p[k];
      this.n++;
      if (this.n >= this.needed) {
        const o = { ...this.sum };
        for (const k of KEYS) o[k] /= this.n;
        // only head/gaze get offsets; expression baselines stay (blink/mouth already mapped)
        this.offset = { ...o, blinkL: 1, blinkR: 1, mouth: 0, smile: 0.3, brow: 0 };
      }
      return p;
    }
    const o = this.offset;
    return {
      ...p,
      yaw: clamp(p.yaw - o.yaw, -1.3, 1.3),
      pitch: clamp(p.pitch - o.pitch, -1.1, 1.1),
      roll: clamp(p.roll - o.roll, -1, 1),
      gazeX: clamp(p.gazeX - o.gazeX, -1, 1),
      gazeY: clamp(p.gazeY - o.gazeY, -1, 1),
    };
  }
}

/**
 * Outlier rejection: a single wild detection (someone walks behind, hand
 * covers face) is held back; if the next detection agrees with it, it was
 * real movement and passes. Prevents one-frame avatar whiplash.
 */
export class OutlierGate {
  private last: PoseLike | null = null;
  private pending: PoseLike | null = null;
  private maxJump: number;
  constructor(maxJump = 0.85) { this.maxJump = maxJump; }
  reset() { this.last = null; this.pending = null; }
  accept(p: PoseLike): PoseLike {
    if (!this.last) { this.last = p; return p; }
    const jump = Math.max(Math.abs(p.yaw - this.last.yaw), Math.abs(p.pitch - this.last.pitch), Math.abs(p.roll - this.last.roll));
    if (jump <= this.maxJump) { this.last = p; this.pending = null; return p; }
    if (this.pending && Math.abs(p.yaw - this.pending.yaw) < 0.35 && Math.abs(p.pitch - this.pending.pitch) < 0.35) {
      this.last = p; this.pending = null; return p; // confirmed real
    }
    this.pending = p;
    return this.last; // hold previous pose this frame
  }
}

export type TrackQuality = { score: number; hint: "good" | "closer" | "center" | "light" | "lost" };
/** Quality from face size/position in frame + optional brightness 0..1. */
export function trackQuality(faceW: number, cx: number, cy: number, brightness?: number): TrackQuality {
  if (!(faceW > 0)) return { score: 0, hint: "lost" };
  let score = 1;
  let hint: TrackQuality["hint"] = "good";
  if (faceW < 0.18) { score -= 0.45; hint = "closer"; }
  else if (faceW > 0.75) { score -= 0.2; hint = "closer"; }
  const off = Math.max(Math.abs(cx - 0.5), Math.abs(cy - 0.5));
  if (off > 0.32) { score -= 0.3; if (hint === "good") hint = "center"; }
  if (brightness !== undefined && brightness < 0.16) { score -= 0.35; hint = "light"; }
  return { score: clamp(score, 0, 1), hint };
}

/** Adaptive detection interval: aim to spend at most ~45% of wall time analysing. */
export function detectIntervalMs(costMs: number, mobile: boolean): number {
  const floor = mobile ? 50 : 33; // <=20fps phones, <=30fps desktop
  return clamp(Math.max(floor, costMs * 2.2), floor, 250);
}
