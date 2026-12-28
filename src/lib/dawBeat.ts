// 999 Studio (1.110.0) — what a beat is: its tempo, where its first beat
// lies, and its key, worked out from the sound alone. So a beat someone
// brings in can set the song: the grid, the metronome, AutoPitch and the
// loops then fit it. No DOM and no Web Audio, so it is unit tested; it runs
// in slices so the screen stays alive.

import { type ScaleId, clamp } from "./daw.ts";
import { decimate, downmix } from "./dawTune.ts";

export interface Tempo {
  /** beats per minute, to a tenth */
  bpm: number;
  /** 0..1: how clearly the sound keeps this tempo */
  sure: number;
  /** seconds into the sound where its first beat falls (0 ≤ first < one beat) */
  first: number;
}
export interface SongKey {
  /** pitch class 0..11 */
  root: number;
  scale: Extract<ScaleId, "major" | "minor">;
  sure: number;
}
export interface BeatInfo {
  tempo: Tempo | null;
  key: SongKey | null;
}
export interface BeatOptions {
  signal?: { aborted: boolean };
  /** let the page breathe: called between slices of work */
  pause?: () => Promise<void>;
}

/** The slowest and fastest a song is taken for. Twice or half of it is the same beat, written another way. */
export const TEMPO_LOW = 68;
export const TEMPO_HIGH = 176;
/** how much of a sound is listened to: enough bars to tell 140 from 140.5 */
const LISTEN_SEC = 100;

const nap = () => new Promise<void>((r) => setTimeout(r, 0));

/** the turns an FFT of a size needs, worked out once */
const turns = new Map<number, { re: Float32Array; im: Float32Array }>();
function turnsOf(n: number): { re: Float32Array; im: Float32Array } {
  let t = turns.get(n);
  if (!t) {
    t = { re: new Float32Array(n >> 1), im: new Float32Array(n >> 1) };
    for (let k = 0; k < n >> 1; k++) {
      t.re[k] = Math.cos((-2 * Math.PI * k) / n);
      t.im[k] = Math.sin((-2 * Math.PI * k) / n);
    }
    turns.set(n, t);
  }
  return t;
}

/** In-place radix-2 FFT. */
export function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const a = re[i];
      re[i] = re[j];
      re[j] = a;
      const b = im[i];
      im[i] = im[j];
      im[j] = b;
    }
  }
  const t = turnsOf(n);
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const by = n / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0, w = 0; k < half; k++, w += by) {
        const wr = t.re[w];
        const wi = t.im[w];
        const p = i + k;
        const j = p + half;
        const xr = re[j] * wr - im[j] * wi;
        const xi = re[j] * wi + im[j] * wr;
        re[j] = re[p] - xr;
        im[j] = im[p] - xi;
        re[p] += xr;
        im[p] += xi;
      }
    }
  }
}

const hann = (n: number) => Float32Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));

/** Around 11 kHz mono: enough for drums' onsets and for every note that says something about the key. */
function prepare(channels: readonly Float32Array[], rate: number): { x: Float32Array; rate: number } {
  const max = Math.floor(LISTEN_SEC * rate);
  // from a little way in, where the drums usually are, when there is more than is needed
  const length = channels[0].length;
  const from = length > max ? Math.min(length - max, Math.floor(8 * rate)) : 0;
  const mono = downmix(channels.map((c) => c.subarray(from, from + max)));
  const factor = Math.max(1, Math.round(rate / 11025));
  return { x: factor > 1 ? decimate(mono, factor) : mono, rate: rate / factor };
}

const FRAME = 512;
/** Bands an onset is looked for in: kick and bass, body, snare and voice, hats. */
const BANDS = [
  [20, 160],
  [160, 700],
  [700, 2500],
  [2500, 5400],
] as const;

/** How much is starting at each moment: the growth in loudness, band by band. `low` is the lowest band alone. */
async function onsets(x: Float32Array, rate: number, opts: BeatOptions): Promise<{ all: Float32Array; low: Float32Array; hop: number }> {
  const hop = Math.round(rate / 100);
  const frames = Math.max(0, Math.floor((x.length - FRAME) / hop) + 1);
  const win = hann(FRAME);
  const re = new Float32Array(FRAME);
  const im = new Float32Array(FRAME);
  const edges = BANDS.map(([a, b]) => [Math.max(1, Math.round((a * FRAME) / rate)), Math.max(2, Math.min(FRAME / 2, Math.round((b * FRAME) / rate)))]);
  const levels = BANDS.map(() => new Float32Array(frames));
  for (let f = 0; f < frames; f++) {
    const at = f * hop;
    for (let i = 0; i < FRAME; i++) {
      re[i] = x[at + i] * win[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let b = 0; b < edges.length; b++) {
      let sum = 0;
      for (let k = edges[b][0]; k < edges[b][1]; k++) sum += re[k] * re[k] + im[k] * im[k];
      levels[b][f] = Math.log1p(100 * Math.sqrt(sum / (edges[b][1] - edges[b][0])));
    }
    if (f % 600 === 599) {
      if (opts.signal?.aborted) break;
      await (opts.pause ?? nap)();
    }
  }
  const all = new Float32Array(frames);
  const low = new Float32Array(frames);
  for (let b = 0; b < levels.length; b++) {
    const rise = new Float32Array(frames);
    let mean = 0;
    // against the frame before the last: a frame holds five steps of 10 ms, so a hit takes a few of them to arrive
    for (let f = 2; f < frames; f++) {
      rise[f] = Math.max(0, levels[b][f] - levels[b][f - 2]);
      mean += rise[f];
    }
    mean /= Math.max(1, frames);
    if (mean <= 1e-9) continue;
    for (let f = 0; f < frames; f++) {
      all[f] += rise[f] / mean / levels.length;
      if (b === 0) low[f] = rise[f] / mean;
    }
  }
  // take away the slow swell: what counts is what stands out from its surroundings
  for (const env of [all, low]) {
    const reach = 40;
    const sums = new Float64Array(frames + 1);
    for (let f = 0; f < frames; f++) sums[f + 1] = sums[f] + env[f];
    const flat = Float32Array.from(env, (v, f) => {
      const a = Math.max(0, f - reach);
      const b = Math.min(frames, f + reach + 1);
      return Math.max(0, v - (sums[b] - sums[a]) / (b - a));
    });
    env.set(flat);
  }
  return { all, low, hop };
}

/** How strongly `env` repeats `hz` times a second, and where in its turn the repeats lie. */
function pulse(env: Float32Array, step: number, hz: number): { size: number; phase: number } {
  const w = 2 * Math.PI * hz * step;
  // turning a pointer a little for every frame is much quicker than a sine for each
  const cs = Math.cos(w);
  const sn = Math.sin(w);
  let c = 1;
  let s = 0;
  let re = 0;
  let im = 0;
  for (let f = 0; f < env.length; f++) {
    re += env[f] * c;
    im -= env[f] * s;
    const n = c * cs - s * sn;
    s = s * cs + c * sn;
    c = n;
    if ((f & 1023) === 1023) {
      const g = 1 / Math.hypot(c, s);
      c *= g;
      s *= g;
    }
  }
  return { size: Math.hypot(re, im), phase: Math.atan2(im, re) };
}

/** Is the sound listened to from its very start? (prepare) */
const skippedNone = (channels: readonly Float32Array[], rate: number) => channels[0].length <= LISTEN_SEC * rate;

/** The tempo of a sound, or null when it keeps none that can be told. */
export async function findTempo(channels: readonly Float32Array[], rate: number, opts: BeatOptions = {}): Promise<Tempo | null> {
  if (!channels.length || channels[0].length < rate * 3) return null;
  const heard = prepare(channels, rate);
  const { all, low, hop } = await onsets(heard.x, heard.rate, opts);
  const step = hop / heard.rate;
  let total = 0;
  for (const v of all) total += v;
  if (total <= 0 || opts.signal?.aborted) return null;

  // A tempo is a beat, and its halves and quarters: hats and snares count for it too.
  const score = (bpm: number) => {
    const hz = bpm / 60;
    const one = pulse(all, step, hz).size;
    const two = pulse(all, step, hz * 2).size;
    const four = pulse(all, step, hz * 4).size;
    const bar = pulse(all, step, hz / 2).size;
    return (one + 0.75 * two + 0.5 * four + 0.4 * bar) / total;
  };
  /** people write a song at 140 rather than 70 or 280: the middle of the range is likelier */
  const likely = (bpm: number) => Math.exp(-0.5 * (Math.log2(bpm / 118) / 0.62) ** 2);
  // the longer the sound, the narrower each peak: step finely enough not to jump over one
  const span = all.length * step;
  const fine = Math.min(0.5, 20 / span);
  let best = { bpm: 0, value: 0 };
  let n = 0;
  for (let bpm = TEMPO_LOW; bpm <= TEMPO_HIGH; bpm += fine) {
    const value = score(bpm) * likely(bpm);
    if (value > best.value) best = { bpm, value };
    if (++n % 24 === 0) {
      if (opts.signal?.aborted) return null;
      await (opts.pause ?? nap)();
    }
  }
  if (!best.bpm) return null;
  // to the top of the peak
  let bpm = best.bpm;
  let top = score(bpm);
  for (let d = fine / 2; d > 0.01; d /= 2) {
    for (const t of [bpm - d, bpm + d]) {
      const v = score(t);
      if (v > top) {
        top = v;
        bpm = t;
      }
    }
  }
  // Nearly every beat is made at a whole number. A hair beside one is the measuring, not the music.
  const whole = Math.round(bpm);
  if (Math.abs(bpm - whole) < Math.max(0.12, 6 / span)) bpm = whole;
  bpm = Math.round(bpm * 10) / 10;

  // Where the beat lies: slide a comb of beats over what starts, the kick counting twice.
  const beat = 60 / bpm / step;
  const late = (FRAME / 2 / heard.rate - 0.012) / step;
  const comb = (at: number) => {
    let sum = 0;
    for (let f = at; f < all.length; f += beat) {
      const i = Math.round(f);
      sum += (all[i] ?? 0) + 2 * (low[i] ?? 0);
    }
    return sum;
  };
  let first = 0;
  let most = -1;
  let early = 0;
  let earlyMost = -1;
  for (let at = 0; at < beat; at += 0.5) {
    const sum = comb(at);
    if (sum > most) {
      most = sum;
      first = at;
    }
    // Most files start on their first beat, give or take what an MP3 puts before it.
    const sec = (((at + late) * step) % (beat * step) + beat * step) % (beat * step);
    if ((sec < 0.07 || sec > beat * step - 0.015) && sum > earlyMost) {
      earlyMost = sum;
      early = at;
    }
  }
  // An off-beat bass can be louder than the kick it answers. When the start of the file fits nearly as well, it is the beat.
  if (skippedNone(channels, rate) && earlyMost > most * 0.45) first = early;
  // a hit shows up in the frame it is loudest in, a little after it starts
  const skipped = channels[0].length > LISTEN_SEC * rate ? Math.min(channels[0].length / rate - LISTEN_SEC, 8) : 0;
  const beatSec = 60 / bpm;
  const start = (((first * step + FRAME / 2 / heard.rate - 0.012 + skipped) % beatSec) + beatSec) % beatSec;
  return { bpm, sure: clamp((top - 0.35) / 0.9, 0, 1), first: beatSec - start < 0.02 ? 0 : Math.round(start * 1000) / 1000 };
}

// How much each step of the scale is heard in music in major and in minor (Krumhansl and Kessler), the minor one
// with the weight on root, minor third and fifth that hip-hop and electronic music put there.
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.6, 2.3, 3.4, 5.4, 2.4, 3.6, 2.4, 5.0, 3.9, 2.5, 3.5, 2.9];

function likeness(chroma: ArrayLike<number>, profile: readonly number[], root: number): number {
  let mx = 0;
  let my = 0;
  for (let i = 0; i < 12; i++) {
    mx += chroma[i] / 12;
    my += profile[i] / 12;
  }
  let xy = 0;
  let xx = 0;
  let yy = 0;
  for (let i = 0; i < 12; i++) {
    const a = chroma[(i + root) % 12] - mx;
    const b = profile[i] - my;
    xy += a * b;
    xx += a * a;
    yy += b * b;
  }
  return xx > 0 && yy > 0 ? xy / Math.sqrt(xx * yy) : 0;
}

/** The key of a sound with more than one note in it, or null when there are hardly any notes (drums alone). */
export async function findKey(channels: readonly Float32Array[], rate: number, opts: BeatOptions = {}): Promise<SongKey | null> {
  if (!channels.length || channels[0].length < rate * 2) return null;
  const heard = prepare(channels, rate);
  const size = 8192;
  const hop = size / 2;
  if (heard.x.length < size) return null;
  const win = hann(size);
  const re = new Float32Array(size);
  const im = new Float32Array(size);
  const chroma = new Float64Array(12);
  const bass = new Float64Array(12);
  /** the lowest note of the opening: songs mostly start on their own note */
  const opening = new Float64Array(12);
  let openingLeft = Math.ceil((2.2 * heard.rate) / hop);
  let tonal = 0;
  let noisy = 0;
  const kLow = Math.ceil((31 * size) / heard.rate); // an 808 goes down to about B0
  const kHigh = Math.floor((1700 * size) / heard.rate);
  for (let at = 0, n = 0; at + size <= heard.x.length; at += hop, n++) {
    for (let i = 0; i < size; i++) {
      re[i] = heard.x[at + i] * win[i];
      im[i] = 0;
    }
    fft(re, im);
    const mag = new Float32Array(kHigh + 3);
    let loud = 0;
    for (let k = kLow - 2; k < mag.length; k++) {
      mag[k] = Math.hypot(re[k], im[k]);
      loud = Math.max(loud, mag[k]);
    }
    if (loud > 1e-4) {
      const before = tonal;
      let lowest = true;
      for (let k = kLow; k <= kHigh; k++) {
        const m = mag[k];
        noisy += m / loud;
        // a note is a peak that stands well clear of what is beside it; a drum is a hill
        if (m < mag[k - 1] || m <= mag[k + 1] || m < loud * 0.02 || m < 2.2 * (mag[k - 2] + mag[k + 2]) * 0.5) continue;
        const d = (0.5 * (mag[k - 1] - mag[k + 1])) / (mag[k - 1] - 2 * m + mag[k + 1]);
        const hz = ((k + d) * heard.rate) / size;
        const note = 69 + 12 * Math.log2(hz / 440);
        const near = Math.round(note);
        const off = Math.abs(note - near);
        if (off > 0.4) continue;
        const weight = Math.sqrt(m / loud) * (1 - off) * (hz < 90 ? 0.8 : 1);
        const pc = ((near % 12) + 12) % 12;
        chroma[pc] += weight;
        if (hz < 260) bass[pc] += weight;
        if (lowest && hz < 260 && openingLeft > 0) opening[pc] += weight;
        lowest = false;
        tonal += m / loud;
      }
      if (tonal > before) openingLeft -= 1; // drums or silence at the start don't use the opening up
    }
    if (n % 6 === 5) {
      if (opts.signal?.aborted) return null;
      await (opts.pause ?? nap)();
    }
  }
  let sum = 0;
  for (const v of chroma) sum += v;
  if (sum <= 0 || tonal / Math.max(1e-9, noisy) < 0.015) return null;
  let bassSum = 0;
  for (const v of bass) bassSum += v;
  const mix = Array.from(chroma, (v, i) => v / sum + (bassSum > 0 ? (0.5 * bass[i]) / bassSum : 0));
  // A minor and C major are the same seven notes, so what the bass sits on and what the song opens with decide between
  // them, and between two equals the minor one, which is what most beats are in.
  let openingSum = 0;
  for (const v of opening) openingSum += v;
  const home = (root: number) => (bassSum > 0 ? (0.25 * bass[root]) / bassSum : 0) + (openingSum > 0 ? (0.2 * opening[root]) / openingSum : 0);
  const all: SongKey[] = [];
  for (let root = 0; root < 12; root++) {
    all.push({ root, scale: "major", sure: likeness(mix, MAJOR, root) + home(root) });
    all.push({ root, scale: "minor", sure: likeness(mix, MINOR, root) + home(root) + 0.02 });
  }
  all.sort((a, b) => b.sure - a.sure);
  const [best, next] = all;
  if (best.sure < 0.4) return null;
  return { root: best.root, scale: best.scale, sure: clamp((best.sure - next.sure) * 4 + (best.sure - 0.6) * 0.6, 0, 1) };
}

export async function readBeat(channels: readonly Float32Array[], rate: number, opts: BeatOptions = {}): Promise<BeatInfo> {
  const tempo = await findTempo(channels, rate, opts);
  const key = opts.signal?.aborted ? null : await findKey(channels, rate, opts);
  return { tempo, key };
}
