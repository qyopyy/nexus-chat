/**
 * Karaoke share clip (nightly 2026-12-27).
 *
 * A 15-second vertical clip of a Genius page's synced lyrics: the
 * panel records its own canvas while the song plays — the current
 * line big in the middle, the neighbours fading above and below.
 * This module is the pure timing/layout brain: which line is active
 * at time t, which lines are on screen, and how far through the
 * clip we are. The component owns the canvas and MediaRecorder.
 *
 * Pure module — no imports — unit-testable.
 */

export type TimedLine = { t: number | null; text: string };

export const CLIP_SECONDS = 15;
export const CLIP_W = 720;
export const CLIP_H = 1280;

/** Synced lines only, sorted by time. */
export function syncedLines(lines: TimedLine[]): { t: number; text: string }[] {
  return lines
    .filter((l): l is { t: number; text: string } => typeof l.t === "number" && l.text.trim() !== "")
    .sort((a, b) => a.t - b.t);
}

/** Index of the line being sung at `t` (last line whose time has passed), or -1 before the first. */
export function activeLineAt(lines: { t: number; text: string }[], t: number): number {
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].t <= t) idx = i;
    else break;
  }
  return idx;
}

/** The 5-line window drawn on the clip canvas, centred on the active line. */
export function clipWindow(lines: { t: number; text: string }[], t: number): { lines: { t: number; text: string }[]; active: number } {
  if (lines.length === 0) return { lines: [], active: -1 };
  const idx = Math.max(0, activeLineAt(lines, t));
  const from = Math.max(0, Math.min(idx - 2, lines.length - 5));
  const slice = lines.slice(from, from + 5);
  return { lines: slice, active: idx - from };
}

/** 0..1 through the clip; the recorder stops at 1. */
export function clipProgress(startedAt: number, now: number): number {
  return Math.min(1, Math.max(0, (now - startedAt) / (CLIP_SECONDS * 1000)));
}

/** Can this browser record a canvas clip at all? (Checked by the component; kept pure for tests.) */
export function clipSupport(hasMediaRecorder: boolean, hasCaptureStream: boolean): boolean {
  return hasMediaRecorder && hasCaptureStream;
}
