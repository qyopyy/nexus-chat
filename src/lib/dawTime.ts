// 999 Studio — effects that keep time with the song (Half Speed and Chop).
//
// Both are driven by a wave that repeats once per stretch of song: Half Speed by a ramp (how far behind
// the sound is played, growing at half the speed of time), Chop by its row of level steps. The audio
// engine plays such a wave with an oscillator, which wants it as a Fourier series, so this file draws
// one cycle of each wave, turns it into a series, and can start the series part-way through a cycle
// (playback rarely starts on the first beat of a stretch). No audio in here: the engine, the pictures
// in the rack and the tests all read the same cycles.

import { type ChopPattern, clamp } from "./daw.ts";

/** Half Speed: how long the jump back to "no lag" takes at the end of each stretch, in seconds, when the stretch is short enough to allow it. */
export const HALF_FLY_SEC = 0.006;
/** Half Speed: how long the sound takes to fade out before that jump, and back in after it. */
export const HALF_FADE_SEC = 0.006;

/** Samples in one drawn cycle. A power of two, at least four times the harmonics kept. */
export const CYCLE_SAMPLES = 8192;
/** Harmonics kept for the ramp (it must stay a straight line to a hair's breadth) and for a level row. */
export const RAMP_HARMONICS = 2000;
export const LEVEL_HARMONICS = 1024;

const smooth = (x: number) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};
/** 0 → 1 with no corner at either end (a bell's running total), for edges a short series can follow. */
const ease = (x: number) => {
  const t = clamp(x, 0, 1);
  return t - Math.sin(2 * Math.PI * t) / (2 * Math.PI);
};
/** The same, rounder still: the running total of a bell with a flatter foot. */
const easeWide = (x: number) => {
  const t = clamp(x, 0, 1);
  return t - (8 * Math.sin(2 * Math.PI * t) - Math.sin(4 * Math.PI * t)) / (12 * Math.PI);
};

/**
 * Half Speed: the share of a stretch its jump back takes, and the share each fade beside it takes.
 * A few thousandths of a second where the stretch is short; for a long one they grow with it, because
 * the wave that draws them has a fixed number of harmonics and must not ring into the sound.
 */
export function halfEdges(windowSec: number): { fly: number; fade: number } {
  const w = Math.max(0.05, windowSec);
  return { fly: Math.max(HALF_FLY_SEC / w, 0.006), fade: Math.max(HALF_FADE_SEC / w, 0.004) };
}

/**
 * Half Speed: how far behind the sound is played at each point of a stretch, as a share of half the
 * stretch (0 = now, 1 = half a stretch ago). It climbs in a straight line, which is what plays the
 * sound at half speed, and over the last `fly` of the stretch it comes back down to 0. The way down is
 * the straight line less a rounded step, so everywhere before it the line is exact.
 */
export function halfLagAt(u: number, fly: number): number {
  const f = clamp(fly, 0.0005, 0.25);
  const x = u - Math.floor(u);
  if (x <= 1 - f) return x;
  return x - easeWide((x - (1 - f)) / f);
}

/**
 * Half Speed: the level of the slowed sound at each point of a stretch: silent while the lag comes
 * back down (the sound would race forwards there), fading out over `fade` before and in over `fade` after.
 */
export function halfLevelAt(u: number, fly: number, fade: number): number {
  const f = clamp(fly, 0.0005, 0.25);
  const d = clamp(fade, 0.0005, 0.25);
  const x = u - Math.floor(u);
  if (x >= 1 - f) return 0;
  if (x < d) return ease(x / d);
  if (x > 1 - f - d) return ease((1 - f - x) / d);
  return 1;
}

/**
 * Chop: the level at each point of a pattern's row. Every edge between two levels takes `edge` of the
 * row (never more than half a slot), centred on the step, so no slot is shortened more than another.
 * A rising pattern starts each slot at its level and climbs to full by the slot's end.
 */
export function chopLevelAt(pattern: ChopPattern, u: number, edge: number): number {
  const n = pattern.slots.length;
  const x = (u - Math.floor(u)) * n;
  const i = Math.min(n - 1, Math.floor(x));
  const within = x - i;
  const e = clamp(edge * n, 0.0001, 0.5); // the edge, in slots
  const level = (k: number) => clamp(pattern.slots[((k % n) + n) % n], 0, 1);
  if (pattern.rise) {
    // the drop at the start of the slot is the only edge; the climb is the shape itself
    const climb = (w: number) => {
      const t = clamp(w, 0, 1);
      return 1 - (1 - t) * (1 - t);
    };
    const here = level(i) + (1 - level(i)) * climb(within);
    // the slot before ended at full: come down from there to this slot's own curve
    return within < e ? 1 + (here - 1) * smooth(within / e) : here;
  }
  const a = level(i);
  if (within < e / 2) {
    const b = level(i - 1);
    return b + (a - b) * smooth(0.5 + within / e);
  }
  if (within > 1 - e / 2) {
    const b = level(i + 1);
    return a + (b - a) * smooth((within - (1 - e / 2)) / e);
  }
  return a;
}

/** One cycle of a wave, sampled. */
export function drawCycle(at: (u: number) => number, samples = CYCLE_SAMPLES): Float32Array {
  const out = new Float32Array(samples);
  for (let i = 0; i < samples; i++) out[i] = at(i / samples);
  return out;
}

/** A wave as its average plus harmonics: value(u) = mean + Σ real[k]·cos(2πku) + imag[k]·sin(2πku). Index 0 is unused. */
export interface Series {
  mean: number;
  real: Float32Array;
  imag: Float32Array;
  /** names the wave and where it begins, for anything that wants to keep what it built from it */
  key?: string;
}

/** In-place transform of a cycle held as real and imaginary parts; the length must be a power of two. */
function transform(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

/** The series of a sampled cycle, up to `harmonics` (at most a quarter of the samples, which must be a power of two). */
export function cycleSeries(cycle: Float32Array, harmonics: number): Series {
  const n = cycle.length;
  if (n < 8 || (n & (n - 1)) !== 0) throw new Error("a cycle needs a power-of-two number of samples");
  const kMax = Math.max(1, Math.min(harmonics, Math.floor(n / 4)));
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = cycle[i];
  transform(re, im);
  const real = new Float32Array(kMax + 1);
  const imag = new Float32Array(kMax + 1);
  // X[k] = Σ x·e^(−2πik·i/n): the cosine part is its real part, the sine part is minus its imaginary part
  for (let k = 1; k <= kMax; k++) {
    real[k] = (2 * re[k]) / n;
    imag[k] = (-2 * im[k]) / n;
  }
  return { mean: re[0] / n, real, imag };
}

/** The same wave, begun `phase` of a cycle in: turned(v) = wave(phase + v). */
export function turnSeries(s: Series, phase: number): Series {
  const real = new Float32Array(s.real.length);
  const imag = new Float32Array(s.imag.length);
  const p = phase - Math.floor(phase);
  for (let k = 1; k < s.real.length; k++) {
    const c = Math.cos(2 * Math.PI * k * p);
    const d = Math.sin(2 * Math.PI * k * p);
    real[k] = s.real[k] * c + s.imag[k] * d;
    imag[k] = -s.real[k] * d + s.imag[k] * c;
  }
  return { mean: s.mean, real, imag, key: s.key ? `${s.key}@${p.toFixed(6)}` : undefined };
}

/** What a series comes to at one point of the cycle (for tests and pictures). */
export function seriesAt(s: Series, u: number): number {
  let v = s.mean;
  for (let k = 1; k < s.real.length; k++) v += s.real[k] * Math.cos(2 * Math.PI * k * u) + s.imag[k] * Math.sin(2 * Math.PI * k * u);
  return v;
}

const cache = new Map<string, Series>();
const keep = (key: string, make: () => Series): Series => {
  const hit = cache.get(key);
  if (hit) return hit;
  if (cache.size > 48) cache.clear();
  const s = { ...make(), key };
  cache.set(key, s);
  return s;
};

/** Half Speed's two waves for a stretch of `windowSec` seconds: the lag ramp and the level. */
export function halfSeries(windowSec: number): { lag: Series; level: Series; fly: number; fade: number } {
  const w = Math.max(0.05, windowSec);
  const { fly, fade } = halfEdges(w);
  const key = `${Math.round(fly * 1e6)}:${Math.round(fade * 1e6)}`;
  return {
    lag: keep(`lag${key}`, () => cycleSeries(drawCycle((u) => halfLagAt(u, fly)), RAMP_HARMONICS)),
    level: keep(`lvl${key}`, () => cycleSeries(drawCycle((u) => halfLevelAt(u, fly, fade)), LEVEL_HARMONICS)),
    fly,
    fade,
  };
}

/** Chop's wave for a pattern whose row lasts `rowSec` seconds, with edges `edgeSec` long. */
export function chopSeries(pattern: ChopPattern, rowSec: number, edgeSec: number): Series {
  // never so sharp that the wave cannot follow it
  const edge = clamp(edgeSec / Math.max(0.05, rowSec), 0.0015, 0.25);
  return keep(`chop${pattern.id}:${Math.round(edge * 20000)}`, () => cycleSeries(drawCycle((u) => chopLevelAt(pattern, u, edge)), LEVEL_HARMONICS));
}

/** Where in a stretch of `lengthSteps` steps a song position falls, 0..1. */
export function phaseOfStep(step: number, lengthSteps: number): number {
  if (!(lengthSteps > 0)) return 0;
  const p = step / lengthSteps;
  const f = p - Math.floor(p);
  // a position that is on the line to within rounding starts the stretch, it does not end the last one
  return f > 1 - 1e-7 || f < 1e-7 ? 0 : f;
}
