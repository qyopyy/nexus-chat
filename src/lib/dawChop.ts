/**
 * 999 Studio — sample chop math (nightly 2026-12-27).
 *
 * Import a loop or a song, slice it into 8 equal pads, tune each
 * slice, and drop the slices onto a track as ordinary audio regions
 * (one stored clip, eight region windows into it — the engine's
 * existing offset/transpose playback does the rest). Equal slices
 * are the honest default: they are exact, predictable, and match
 * how classic chopping starts before you nudge trims by hand.
 *
 * Pure module — no imports — unit-testable.
 */

export type ChopSlice = {
  /** 0-based pad index. */
  index: number;
  /** Seconds into the source where the slice starts. */
  offset: number;
  /** Seconds the slice plays. */
  dur: number;
  /** Semitone shift for this slice (-12..12). */
  transpose: number;
};

export const CHOP_PAD_COUNT = 8;
export const CHOP_TRANSPOSES = [0, 0, 0, 0, 0, 0, 0, 0] as const;

/** Slice a source of `durationSec` into `count` equal slices. */
export function chopSlices(durationSec: number, count = CHOP_PAD_COUNT): ChopSlice[] {
  const dur = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;
  const n = Math.min(16, Math.max(1, Math.round(count) || CHOP_PAD_COUNT));
  if (dur <= 0) return [];
  const each = dur / n;
  return Array.from({ length: n }, (_, i) => ({
    index: i,
    offset: Math.round(i * each * 1000) / 1000,
    dur: Math.round(each * 1000) / 1000,
    transpose: 0,
  }));
}

/** Set one slice's transpose, clamped to ±12 semitones; returns a new list. */
export function setSliceTranspose(slices: ChopSlice[], index: number, semitones: number): ChopSlice[] {
  const t = Math.min(12, Math.max(-12, Math.round(semitones) || 0));
  return slices.map((s) => (s.index === index ? { ...s, transpose: t } : s));
}

/**
 * How many steps one slice occupies when the slices are laid out
 * back-to-back at the project tempo: a slice's seconds converted to
 * steps, at least one step, so a chopped break plays in time.
 */
export function sliceSteps(durSec: number, bpm: number, stepsPerBeat = 4): number {
  const bps = Math.min(240, Math.max(40, bpm || 120)) / 60;
  return Math.max(1, Math.round(durSec * bps * stepsPerBeat));
}

/** Pad label: "1".."8" plus a transpose tag when tuned ("3 +2"). */
export function padLabel(s: ChopSlice): string {
  return s.transpose === 0 ? String(s.index + 1) : `${s.index + 1} ${s.transpose > 0 ? "+" : ""}${s.transpose}`;
}
