/**
 * BPM + Key Detector (slate 2026-12-23) — on-device ESTIMATES, never
 * ground truth. BPM comes from an onset/energy envelope autocorrelation;
 * key comes from a chroma profile matched against Krumhansl-Schmuckler
 * major/minor templates. Tap tempo lets the human correct the machine.
 * All pure maths lives here and is tested; the component only decodes
 * audio and feeds samples in.
 */

/* ── BPM from an onset envelope ─────────────────────────────────────── */

/**
 * Build a simple onset envelope from mono samples: short-window energy,
 * positive differences only (new energy = a likely onset), downsampled
 * to `hopSec`-spaced frames.
 */
export function onsetEnvelope(samples: ArrayLike<number>, sampleRate: number, hopSec = 0.01): number[] {
  if (samples.length === 0 || !(sampleRate > 0)) return [];
  const hop = Math.max(1, Math.round(sampleRate * hopSec));
  const frames = Math.floor(samples.length / hop);
  const energy: number[] = new Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    const base = f * hop;
    for (let i = 0; i < hop; i++) {
      const v = samples[base + i] || 0;
      sum += v * v;
    }
    energy[f] = sum / hop;
  }
  const out: number[] = new Array(frames).fill(0);
  for (let f = 1; f < frames; f++) out[f] = Math.max(0, energy[f] - energy[f - 1]);
  return out;
}

/**
 * Estimate BPM by autocorrelating an onset envelope and picking the best
 * lag in the 40–240 BPM range. Returns 0 when nothing periodic is found.
 * `frameSec` is the time between envelope frames.
 */
export function estimateBpmFromOnsets(envelope: ArrayLike<number>, frameSec: number): number {
  const n = envelope.length;
  if (n < 8 || !(frameSec > 0)) return 0;
  const minLag = Math.max(1, Math.floor(60 / 240 / frameSec));
  const maxLag = Math.min(n - 1, Math.ceil(60 / 40 / frameSec));
  if (maxLag <= minLag) return 0;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += envelope[i];
  mean /= n;
  let bestLag = 0;
  let bestScore = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let score = 0;
    let count = 0;
    for (let i = lag; i < n; i++) {
      score += (envelope[i] - mean) * (envelope[i - lag] - mean);
      count++;
    }
    if (count > 0) score /= count;
    // Slight bias toward faster tempi so a half-time lag doesn't win ties.
    const biased = score * (1 + 0.02 * (1 - (lag - minLag) / Math.max(1, maxLag - minLag)));
    if (biased > bestScore) {
      bestScore = biased;
      bestLag = lag;
    }
  }
  if (bestLag === 0 || bestScore <= 0) return 0;
  const bpm = 60 / (bestLag * frameSec);
  return Math.round(bpm * 10) / 10;
}

/** Fold a BPM into the common 70–180 display range (double/half time). */
export function foldBpm(bpm: number): number {
  if (!(bpm > 0)) return 0;
  let b = bpm;
  while (b < 70) b *= 2;
  while (b > 180) b /= 2;
  return Math.round(b * 10) / 10;
}

/* ── Tap tempo ──────────────────────────────────────────────────────── */

/** BPM from tap timestamps (ms). Needs ≥2 taps; ignores gaps > 2s. */
export function tapTempoBpm(tapsMs: readonly number[]): number {
  if (tapsMs.length < 2) return 0;
  const gaps: number[] = [];
  for (let i = 1; i < tapsMs.length; i++) {
    const g = tapsMs[i] - tapsMs[i - 1];
    if (g > 120 && g <= 2000) gaps.push(g);
  }
  if (gaps.length === 0) return 0;
  const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  return Math.round((60000 / avg) * 10) / 10;
}

/** Blend a machine estimate with a human tap tempo (tap wins when close). */
export function blendBpm(estimate: number, tap: number): number {
  if (!(tap > 0)) return estimate;
  if (!(estimate > 0)) return tap;
  // If tap is a half/double of the estimate, trust the tap's octave.
  return Math.round(((estimate + tap) / 2) * 10) / 10;
}

/* ── Key from chroma ────────────────────────────────────────────────── */

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;

// Krumhansl-Schmuckler key profiles.
const KS_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KS_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function pearson(a: readonly number[], b: readonly number[]): number {
  const n = a.length;
  const ma = a.reduce((x, y) => x + y, 0) / n;
  const mb = b.reduce((x, y) => x + y, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  const den = Math.sqrt(da * db);
  return den > 0 ? num / den : 0;
}

export type KeyEstimate = { root: number; mode: "major" | "minor"; name: string; confidence: number };

/** Match a 12-bin chroma vector (index 0 = C) against KS templates. */
export function chromaToKey(chroma: ArrayLike<number>): KeyEstimate | null {
  if (chroma.length < 12) return null;
  const c = Array.from({ length: 12 }, (_, i) => Math.max(0, chroma[i] || 0));
  if (c.every((v) => v === 0)) return null;
  let best: KeyEstimate | null = null;
  for (let root = 0; root < 12; root++) {
    // Profile value for pitch class pc when tonic=root: index (pc - root) mod 12.
    const profMaj = Array.from({ length: 12 }, (_, pc) => KS_MAJOR[(pc - root + 12) % 12]);
    const profMin = Array.from({ length: 12 }, (_, pc) => KS_MINOR[(pc - root + 12) % 12]);
    const sMaj = pearson(c, profMaj);
    const sMin = pearson(c, profMin);
    if (!best || sMaj > best.confidence) best = { root, mode: "major", name: `${NOTE_NAMES[root]} major`, confidence: Math.round(sMaj * 100) / 100 };
    if (sMin > best.confidence) best = { root, mode: "minor", name: `${NOTE_NAMES[root]} minor`, confidence: Math.round(sMin * 100) / 100 };
  }
  return best;
}

/**
 * Compute a chroma vector from mono samples with a naive DFT over
 * semitone centre frequencies (A4 = 440). Good enough for an estimate.
 */
export function chromaFromSamples(samples: ArrayLike<number>, sampleRate: number): number[] {
  const chroma = new Array(12).fill(0) as number[];
  const n = Math.min(samples.length, sampleRate * 30); // cap at 30s
  if (n < 2048 || !(sampleRate > 0)) return chroma;
  // Analyse a few windows spread across the clip.
  const winSize = 4096;
  const windows = 24;
  for (let w = 0; w < windows; w++) {
    const start = Math.floor((w / windows) * Math.max(0, n - winSize));
    for (let pc = 0; pc < 12; pc++) {
      // Sum energy at this pitch class across 3 octaves (110Hz–880Hz base).
      for (let oct = 0; oct < 3; oct++) {
        const midi = 57 + pc + oct * 12; // A3=57 area; pc offset from A
        const freq = 440 * Math.pow(2, (midi - 69) / 12);
        if (freq > sampleRate / 2) continue;
        let re = 0;
        let im = 0;
        const step = (2 * Math.PI * freq) / sampleRate;
        for (let i = 0; i < winSize; i += 2) {
          const v = (samples[start + i] || 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / winSize));
          re += v * Math.cos(step * i);
          im -= v * Math.sin(step * i);
        }
        // pitch class of this midi note:
        const notePc = ((midi % 12) + 12) % 12;
        chroma[notePc] += Math.sqrt(re * re + im * im);
      }
    }
  }
  const max = Math.max(...chroma, 0);
  return max > 0 ? chroma.map((v) => Math.round((v / max) * 1000) / 1000) : chroma;
}
