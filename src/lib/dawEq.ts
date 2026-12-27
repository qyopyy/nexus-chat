// 999 Studio — what the rack's filters do, as numbers (1.103.0). Pure: no
// DOM and no audio context, so the EQ graph can be drawn, dragged and
// tested without one.
//
// The formulas are the ones the browser's own filter node uses (the Audio
// EQ Cookbook, as the Web Audio specification writes them down), so the
// curve on screen is the curve the engine plays. One oddity is kept on
// purpose: for low-pass and high-pass filters the specification reads Q in
// decibels, for a peak it reads Q as a plain number.

import { type DawFx, clamp, cutoffHz, lowCutHz } from "./daw.ts";

export type EqFilter = "highpass" | "lowpass" | "lowshelf" | "highshelf" | "peaking";

export interface Coeffs {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

/** The filter's coefficients, normalised so a0 = 1. */
export function biquadCoeffs(type: EqFilter, hz: number, sampleRate: number, q: number, gainDb = 0): Coeffs {
  const w0 = (2 * Math.PI * clamp(hz, 1, sampleRate * 0.4999)) / sampleRate;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  const A = Math.pow(10, gainDb / 40);
  let b0: number;
  let b1: number;
  let b2: number;
  let a0: number;
  let a1: number;
  let a2: number;
  if (type === "lowpass" || type === "highpass") {
    const alpha = sin / (2 * Math.pow(10, q / 20));
    if (type === "lowpass") {
      b0 = (1 - cos) / 2;
      b1 = 1 - cos;
      b2 = (1 - cos) / 2;
    } else {
      b0 = (1 + cos) / 2;
      b1 = -(1 + cos);
      b2 = (1 + cos) / 2;
    }
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else if (type === "peaking") {
    const alpha = sin / (2 * Math.max(0.0001, q));
    b0 = 1 + alpha * A;
    b1 = -2 * cos;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a1 = -2 * cos;
    a2 = 1 - alpha / A;
  } else {
    // shelves, slope 1
    const alpha = (sin / 2) * Math.SQRT2;
    const k = 2 * Math.sqrt(A) * alpha;
    if (type === "lowshelf") {
      b0 = A * (A + 1 - (A - 1) * cos + k);
      b1 = 2 * A * (A - 1 - (A + 1) * cos);
      b2 = A * (A + 1 - (A - 1) * cos - k);
      a0 = A + 1 + (A - 1) * cos + k;
      a1 = -2 * (A - 1 + (A + 1) * cos);
      a2 = A + 1 + (A - 1) * cos - k;
    } else {
      b0 = A * (A + 1 + (A - 1) * cos + k);
      b1 = -2 * A * (A - 1 + (A + 1) * cos);
      b2 = A * (A + 1 + (A - 1) * cos - k);
      a0 = A + 1 - (A - 1) * cos + k;
      a1 = 2 * (A - 1 - (A + 1) * cos);
      a2 = A + 1 - (A - 1) * cos - k;
    }
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

/** How much a filter raises or lowers a frequency, in dB. */
export function magnitudeDb(c: Coeffs, hz: number, sampleRate: number): number {
  const w = (2 * Math.PI * hz) / sampleRate;
  const c1 = Math.cos(w);
  const s1 = Math.sin(w);
  const c2 = Math.cos(2 * w);
  const s2 = Math.sin(2 * w);
  const nr = c.b0 + c.b1 * c1 + c.b2 * c2;
  const ni = -(c.b1 * s1 + c.b2 * s2);
  const dr = 1 + c.a1 * c1 + c.a2 * c2;
  const di = -(c.a1 * s1 + c.a2 * s2);
  const mag = Math.sqrt((nr * nr + ni * ni) / (dr * dr + di * di));
  return 20 * Math.log10(Math.max(mag, 1e-9));
}

/** The rack's EQ bands, as the engine sets them up. */
export const EQ_BANDS = {
  low: { hz: 110, label: "Low" },
  mid: { hz: 1400, label: "Mid", q: 0.9 },
  high: { hz: 7500, label: "High" },
} as const;

export const EQ_RANGE_DB = 12;
export const GRAPH_MIN_HZ = 20;
export const GRAPH_MAX_HZ = 20000;

/** `n` frequencies from 20 Hz to 20 kHz, evenly spaced to the ear. */
export function graphFreqs(n: number): number[] {
  return Array.from({ length: n }, (_, i) => GRAPH_MIN_HZ * Math.pow(GRAPH_MAX_HZ / GRAPH_MIN_HZ, i / (n - 1)));
}

/** Where a frequency sits across the graph, 0 (20 Hz) .. 1 (20 kHz). */
export function hzToX(hz: number): number {
  return clamp(Math.log(hz / GRAPH_MIN_HZ) / Math.log(GRAPH_MAX_HZ / GRAPH_MIN_HZ), 0, 1);
}

export function xToHz(x: number): number {
  return GRAPH_MIN_HZ * Math.pow(GRAPH_MAX_HZ / GRAPH_MIN_HZ, clamp(x, 0, 1));
}

/** The low-cut knob position for a frequency (the inverse of lowCutHz). */
export function lowCutKnob(hz: number): number {
  return hz <= 21 ? 0 : clamp(Math.log(hz / 20) / Math.log(25), 0, 1);
}

type EqSettings = Pick<DawFx, "eqOn" | "lowCut" | "eqLow" | "eqMid" | "eqHigh">;

/** What the EQ does at each frequency, in dB. Flat when it is switched off. */
export function eqResponseDb(fx: EqSettings, freqs: readonly number[], sampleRate = 48000): number[] {
  if (!fx.eqOn) return freqs.map(() => 0);
  const filters: Coeffs[] = [
    biquadCoeffs("lowshelf", EQ_BANDS.low.hz, sampleRate, 0.707, fx.eqLow * EQ_RANGE_DB),
    biquadCoeffs("peaking", EQ_BANDS.mid.hz, sampleRate, EQ_BANDS.mid.q, fx.eqMid * EQ_RANGE_DB),
    biquadCoeffs("highshelf", EQ_BANDS.high.hz, sampleRate, 0.707, fx.eqHigh * EQ_RANGE_DB),
  ];
  // With the low cut off the engine parks its high-pass at 10 Hz, under the graph's left edge; it is left out of the picture.
  if (fx.lowCut >= 0.01) filters.push(biquadCoeffs("highpass", lowCutHz(fx.lowCut), sampleRate, 0.707));
  return freqs.map((hz) => filters.reduce((db, c) => db + magnitudeDb(c, hz, sampleRate), 0));
}

/** What the rack's low-pass filter does at each frequency, in dB. Flat when it is switched off, and when it is fully open with no resonance: the engine parks it out of the way then. */
export function filterResponseDb(fx: Pick<DawFx, "filterOn" | "cutoff" | "reso">, freqs: readonly number[], sampleRate = 48000): number[] {
  if (!fx.filterOn || (fx.cutoff > 0.995 && fx.reso < 0.01)) return freqs.map(() => 0);
  const c = biquadCoeffs("lowpass", cutoffHz(fx.cutoff), sampleRate, 0.707 + fx.reso * 12);
  return freqs.map((hz) => magnitudeDb(c, hz, sampleRate));
}

/** Echo levels for the delay picture: how loud each repeat is against the dry sound, until it has faded. */
export function echoLevels(mix: number, feedback: number, max = 8): number[] {
  const out: number[] = [];
  let level = clamp(mix, 0, 1) * 0.9;
  const fb = clamp(feedback, 0, 0.9);
  for (let i = 0; i < max && level > 0.012; i++) {
    out.push(level);
    level *= fb;
  }
  return out;
}


/**
 * Phaser: the level at one frequency with the sweep at its middle, in dB. It is the dry sound plus `wet` of
 * the same sound through all-pass stages (each leaves the level alone and turns the phase), scaled by `trim`.
 * Where the stages have turned the phase half-way round, the two cancel: that is a notch.
 */
export function phaserResponseDb(hz: number, wet: number, trim: number, stagesHz: readonly number[], q: number, sampleRate = 48000): number {
  const w = (2 * Math.PI * clamp(hz, 1, sampleRate * 0.4999)) / sampleRate;
  const c1 = Math.cos(w);
  const s1 = -Math.sin(w);
  const c2 = Math.cos(2 * w);
  const s2 = -Math.sin(2 * w);
  let re = 1;
  let im = 0;
  for (const f0 of stagesHz) {
    const w0 = (2 * Math.PI * clamp(f0, 1, sampleRate * 0.4999)) / sampleRate;
    const alpha = Math.sin(w0) / (2 * Math.max(0.0001, q));
    const k = -2 * Math.cos(w0);
    // (1 - a) + k z^-1 + (1 + a) z^-2  over  (1 + a) + k z^-1 + (1 - a) z^-2
    const nr = 1 - alpha + k * c1 + (1 + alpha) * c2;
    const ni = k * s1 + (1 + alpha) * s2;
    const dr = 1 + alpha + k * c1 + (1 - alpha) * c2;
    const di = k * s1 + (1 - alpha) * s2;
    const den = dr * dr + di * di || 1e-12;
    const hr = (nr * dr + ni * di) / den;
    const hi = (ni * dr - nr * di) / den;
    [re, im] = [re * hr - im * hi, re * hi + im * hr];
  }
  const mag = Math.hypot(1 + wet * re, wet * im) * trim;
  return 20 * Math.log10(Math.max(mag, 1e-6));
}
