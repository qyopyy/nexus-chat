// 999 Studio — AutoPitch (2.0). Pure DSP: no DOM and no Web Audio, so the
// whole chain is unit tested on synthetic voices.
//
// How a take is tuned:
//   1. detectPitch   — the sung pitch every 8 ms (YIN on a decimated copy).
//   2. tuneRatios    — for each moment, the note it should be on (the song's
//                      scale, or any semitone), how hard to pull (strength)
//                      and how fast (retune time), as a pitch ratio.
//   3. pitchMarks    — one mark per vocal-fold period where there is pitch,
//                      every 5 ms elsewhere.
//   4. psola         — TD-PSOLA: two-period grains are lifted at the marks
//                      and laid back down closer together or further apart.
//                      Pitch moves, length and vowel colour (formants) stay.
//                      Where the ratio is 1 the output is the input, sample
//                      for sample, so breaths and consonants pass untouched.
//
// Steps 1 and 3 listen to the take and don't depend on any setting: that is
// hearTake, done once per take. Steps 2 and 4 are tuneTake, done again every
// time a setting or a preset changes.
//
// It works on a finished recording. The live microphone ("Hear myself") has a
// tuner of its own that follows the same rules: public/daw/tuner-worklet.js.

import type { TuneStyle } from "./daw.ts";

export interface TuneParams {
  /** pitch class of the key, 0..11 (0 = C) */
  root: number;
  /** semitone offsets of the scale from the root; null = every semitone */
  scale: readonly number[] | null;
  /** 0..1 how far each note is pulled to its target */
  strength: number;
  /** seconds for the correction to settle; 0 = instant (hard tune) */
  speedSec: number;
  style: TuneStyle;
  /** cents the target notes sit above (+) or below (−) concert pitch; 0 or absent = concert pitch */
  detuneCents?: number;
}

export interface PitchTrack {
  /** seconds between frames */
  hop: number;
  /** seconds of the first frame's centre */
  t0: number;
  /** Hz per frame; 0 where there is no clear pitch */
  f0: Float32Array;
}

export interface TuneOptions {
  /** Called between slices of work; return a promise to let the page breathe. */
  tick?: () => Promise<void> | void;
  onProgress?: (fraction: number) => void;
  /** Set `aborted` to stop early; autoTune then resolves with null. */
  signal?: { aborted: boolean };
}

const F_MIN = 65; // C2
const F_MAX = 1000; // a little above soprano C6
const ANALYSIS_RATE = 11025;
const FRAME_SEC = 0.008;
const UNVOICED_SEC = 0.005;
const YIN_THRESHOLD = 0.15;
const YIN_CEILING = 0.3;
const GATE_RMS = 0.003; // about -50 dBFS

const midiOf = (hz: number) => 69 + 12 * Math.log2(hz / 440);
const hzOf = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

/** Average the channels into one. */
export function downmix(channels: readonly Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0];
  const n = channels[0].length;
  const out = new Float32Array(n);
  for (const ch of channels) for (let i = 0; i < n; i++) out[i] += ch[i];
  const g = 1 / channels.length;
  for (let i = 0; i < n; i++) out[i] *= g;
  return out;
}

/** Work that is done a piece at a time: run it dry in one go, or with `inSlices` let the page breathe in between. */
type Work = Generator<number, void, undefined>;

function atOnce(work: Work): void {
  while (!work.next().done) {
    /* on to the next piece */
  }
}

/** False when it was called off. `from` and `to` are where this work begins and ends on the progress of the whole. */
async function inSlices(work: Work, opts: TuneOptions, from = 0, to = 1): Promise<boolean> {
  for (;;) {
    const step = work.next();
    if (step.done) return !opts.signal?.aborted;
    opts.onProgress?.(from + (to - from) * step.value);
    if (opts.tick) await opts.tick();
    if (opts.signal?.aborted) return false;
  }
}

function* decimation(x: Float32Array, d: number, out: Float32Array): Work {
  const n = x.length;
  const end = out.length * d;
  const a = 0.977; // one-pole high-pass around 40 Hz at the analysis rate
  const mean = new Float32Array(d); // the last d values of the first running mean
  let acc = 0;
  let sum = 0;
  let px = 0;
  let py = 0;
  for (let i = 0; i < end; i++) {
    acc += x[i];
    if (i >= d) acc -= x[i - d];
    const slot = i % d;
    const gone = mean[slot];
    mean[slot] = acc / d;
    sum += mean[slot];
    if (i >= d) sum -= gone;
    if (slot === d - 1) {
      const o = (i - slot) / d;
      out[o] = sum / d;
      const v = out[o];
      py = a * (py + v - px);
      px = v;
      out[o] = py;
    }
    if ((i & 0x3ffff) === 0x3ffff) yield i / n;
  }
}

/** Whole-number decimation with a triangular low-pass (two running means), plus a DC/rumble block. */
export function decimate(x: Float32Array, factor: number): Float32Array {
  const d = Math.max(1, Math.round(factor));
  const out = new Float32Array(Math.floor(x.length / d));
  atOnce(decimation(x, d, out));
  return out;
}

/** YIN pitch tracker over an already decimated signal. */
export async function detectPitch(dec: Float32Array, rate: number, opts: TuneOptions = {}): Promise<PitchTrack> {
  const tauMin = Math.max(2, Math.floor(rate / F_MAX));
  const tauMax = Math.ceil(rate / F_MIN);
  const win = tauMax * 2;
  const hop = Math.max(1, Math.round(rate * FRAME_SEC));
  const span = win + tauMax;
  const frames = dec.length > span ? Math.floor((dec.length - span) / hop) + 1 : 0;
  const f0 = new Float32Array(frames);
  const diff = new Float32Array(tauMax + 1);
  const cm = new Float32Array(tauMax + 1);
  for (let k = 0; k < frames; k++) {
    if (opts.tick && k % 48 === 47) {
      if (opts.signal?.aborted) break;
      opts.onProgress?.(k / frames);
      await opts.tick();
    }
    const s = k * hop;
    let energy = 0;
    for (let j = 0; j < win; j++) energy += dec[s + j] * dec[s + j];
    if (Math.sqrt(energy / win) < GATE_RMS) continue;
    let running = 0;
    cm[0] = 1;
    let pick = -1;
    for (let tau = 1; tau <= tauMax; tau++) {
      let d = 0;
      for (let j = 0; j < win; j++) {
        const e = dec[s + j] - dec[s + j + tau];
        d += e * e;
      }
      diff[tau] = d;
      running += d;
      cm[tau] = running > 0 ? (d * tau) / running : 1;
      // first dip under the threshold: follow it down to its bottom and stop
      if (pick < 0 && tau > tauMin && cm[tau - 1] < YIN_THRESHOLD && cm[tau] >= cm[tau - 1]) {
        pick = tau - 1;
        break;
      }
    }
    if (pick < 0) {
      let best = tauMin;
      for (let tau = tauMin + 1; tau <= tauMax; tau++) if (cm[tau] < cm[best]) best = tau;
      if (cm[best] >= YIN_CEILING) continue;
      pick = best;
    }
    if (pick < tauMin) continue;
    // parabolic refinement between lags
    let tau = pick;
    if (pick > 1 && pick < tauMax) {
      const a = cm[pick - 1];
      const b = cm[pick];
      const c = cm[pick + 1];
      const den = a - 2 * b + c;
      if (den > 1e-12) tau = pick + (0.5 * (a - c)) / den;
    }
    const hz = rate / tau;
    if (hz >= F_MIN && hz <= F_MAX) f0[k] = hz;
  }
  smoothTrack(f0);
  return { hop: hop / rate, t0: (win / 2) / rate, f0 };
}

/** Clean a raw track: fix octave slips, drop blips, bridge tiny gaps, median-smooth. */
export function smoothTrack(f0: Float32Array): void {
  const n = f0.length;
  // octave slips: a frame that sits an octave away from its voiced neighbourhood
  for (let k = 0; k < n; k++) {
    if (f0[k] <= 0) continue;
    const around: number[] = [];
    for (let j = Math.max(0, k - 9); j <= Math.min(n - 1, k + 9); j++) if (j !== k && f0[j] > 0) around.push(f0[j]);
    if (around.length < 4) continue;
    around.sort((a, b) => a - b);
    const med = around[around.length >> 1];
    const r = f0[k] / med;
    if (r > 1.8 && r < 2.2) f0[k] /= 2;
    else if (r > 0.45 && r < 0.56) f0[k] *= 2;
  }
  // voiced blips shorter than 3 frames go; gaps of 1-2 frames inside a note are bridged
  let k = 0;
  while (k < n) {
    const voiced = f0[k] > 0;
    let e = k;
    while (e < n && f0[e] > 0 === voiced) e++;
    const len = e - k;
    if (voiced && len < 3) {
      for (let j = k; j < e; j++) f0[j] = 0;
    } else if (!voiced && len <= 2 && k > 0 && e < n) {
      const a = f0[k - 1];
      const b = f0[e];
      if (a > 0 && b > 0 && Math.abs(Math.log2(b / a)) < 0.25) for (let j = k; j < e; j++) f0[j] = a + ((b - a) * (j - k + 1)) / (len + 1);
    }
    k = e;
  }
  // median of 5 across voiced neighbours
  const src = f0.slice();
  const buf: number[] = [];
  for (let i = 0; i < n; i++) {
    if (src[i] <= 0) continue;
    buf.length = 0;
    for (let j = i - 2; j <= i + 2; j++) if (j >= 0 && j < n && src[j] > 0) buf.push(src[j]);
    buf.sort((a, b) => a - b);
    f0[i] = buf[buf.length >> 1];
  }
}

/** The MIDI notes a voice may land on within its range, ascending. */
function allowedNotes(root: number, scale: readonly number[] | null): number[] {
  const set = new Set((scale ?? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]).map((s) => ((s % 12) + 12) % 12));
  const out: number[] = [];
  for (let m = 24; m <= 96; m++) if (set.has((((m - root) % 12) + 12) % 12)) out.push(m);
  return out;
}

function nearestIndex(sorted: readonly number[], v: number): number {
  let lo = 0;
  let hi = sorted.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] <= v) lo = mid;
    else hi = mid;
  }
  return Math.abs(sorted[lo] - v) <= Math.abs(sorted[hi] - v) ? lo : hi;
}

export interface TuneRatios {
  /** pitch ratio per frame for the lead voice (1 where unvoiced) */
  lead: Float32Array;
  /** pitch ratio per frame for the added voice (duet, octave), or null */
  second: Float32Array | null;
  /** target note (MIDI) per frame, 0 where unvoiced — what the voice is being pulled to */
  target: Float32Array;
}

/** Decide, frame by frame, where the voice should be and how far to move it. */
export function tuneRatios(track: PitchTrack, params: TuneParams): TuneRatios {
  const n = track.f0.length;
  const lead = new Float32Array(n).fill(1);
  const target = new Float32Array(n);
  const wantsSecond = params.style === "duet" || params.style === "octave";
  const second = wantsSecond ? new Float32Array(n).fill(1) : null;
  // A detuned take is tuned to notes that all sit the same few cents off concert pitch.
  const off = Math.max(-100, Math.min(100, params.detuneCents ?? 0)) / 100;
  const notes = allowedNotes(params.root, params.scale).map((m) => m + off);
  if (notes.length === 0) return { lead, second, target };
  const strength = Math.min(1, Math.max(0, params.strength));
  const alpha = params.speedSec <= 0.0005 ? 1 : 1 - Math.exp(-track.hop / params.speedSec);

  // Robot: one note for the whole take — the key's root nearest to where the voice sits.
  let fixed = -1;
  if (params.style === "robot") {
    const voiced: number[] = [];
    for (let k = 0; k < n; k++) if (track.f0[k] > 0) voiced.push(midiOf(track.f0[k]));
    if (voiced.length) {
      voiced.sort((a, b) => a - b);
      const med = voiced[voiced.length >> 1];
      const pc = ((params.root % 12) + 12) % 12;
      fixed = Math.round((med - pc) / 12) * 12 + pc + off;
    }
  }

  // Which note is being sung is read from the pitch with its vibrato taken out: the median over
  // about a vibrato cycle, inside the same stretch of voice. The move itself still uses the raw pitch.
  const midi = new Float32Array(n);
  for (let k = 0; k < n; k++) if (track.f0[k] > 0) midi[k] = midiOf(track.f0[k]);
  const reach = Math.max(1, Math.round(0.1 / track.hop));
  const centre = new Float32Array(n);
  const win: number[] = [];
  for (let k = 0; k < n; k++) {
    if (midi[k] <= 0) continue;
    // the window is a full cycle wide even at the edges of a note: what it lacks on one side it takes on the other
    let lo = k;
    let hi = k;
    while (lo > 0 && k - lo < reach && midi[lo - 1] > 0) lo--;
    while (hi < n - 1 && hi - k < reach && midi[hi + 1] > 0) hi++;
    while (lo > 0 && hi - lo < reach * 2 && midi[lo - 1] > 0) lo--;
    while (hi < n - 1 && hi - lo < reach * 2 && midi[hi + 1] > 0) hi++;
    win.length = 0;
    for (let j = lo; j <= hi; j++) win.push(midi[j]);
    win.sort((a, b) => a - b);
    centre[k] = win.length % 2 ? win[win.length >> 1] : (win[win.length / 2 - 1] + win[win.length / 2]) / 2;
  }

  let cur = -1; // index into notes of the note being held
  let corr = 0; // smoothed correction in semitones
  let gap = 1e9; // frames since the last voiced frame
  const resetAfter = Math.max(1, Math.round(0.06 / track.hop));
  for (let k = 0; k < n; k++) {
    const hz = track.f0[k];
    if (hz <= 0) {
      gap++;
      continue;
    }
    const fresh = gap >= resetAfter;
    gap = 0;
    let goal: number;
    let idx = -1;
    if (fixed >= 0) {
      goal = fixed;
    } else {
      const sung = centre[k];
      idx = nearestIndex(notes, sung);
      // hysteresis: a voice hovering between two notes stays on the one it holds
      if (!fresh && cur >= 0 && idx !== cur && Math.abs(sung - notes[cur]) < Math.abs(sung - notes[idx]) + 0.12) idx = cur;
      cur = idx;
      goal = notes[idx];
    }
    const want = goal - midi[k];
    corr = fresh ? want : corr + (want - corr) * alpha;
    const semis = Math.max(-7, Math.min(7, corr * strength));
    lead[k] = Math.pow(2, semis / 12);
    target[k] = goal;
    if (second) {
      let extra = -12;
      if (params.style === "duet") {
        // a third above inside the scale (two scale steps up); four semitones when chromatic
        extra = params.scale && idx >= 0 && idx + 2 < notes.length ? notes[idx + 2] - notes[idx] : 4;
      }
      second[k] = lead[k] * Math.pow(2, extra / 12);
    }
  }
  return { lead, second, target };
}

export interface PitchMarks {
  /** sample positions, ascending */
  pos: Int32Array;
  /** 1 where the mark sits on a pitch period */
  voiced: Uint8Array;
}

/** f0 at a time in seconds: interpolated inside a note, 0 outside. */
function f0At(track: PitchTrack, sec: number): number {
  const x = (sec - track.t0) / track.hop;
  const n = track.f0.length;
  if (n === 0) return 0;
  const i = Math.floor(x);
  if (i < 0) return x > -1.5 ? track.f0[0] : 0;
  if (i >= n - 1) return x < n + 0.5 ? track.f0[n - 1] : 0;
  const a = track.f0[i];
  const b = track.f0[i + 1];
  if (a > 0 && b > 0) return a + (b - a) * (x - i);
  return x - i < 0.5 ? a : b;
}

function valueAt(track: PitchTrack, values: Float32Array, sec: number): number {
  const x = (sec - track.t0) / track.hop;
  const n = values.length;
  if (n === 0) return 1;
  const i = Math.min(n - 1, Math.max(0, Math.round(x)));
  return values[i];
}

/**
 * Place a mark on every pitch period. Marks follow the waveform itself: each
 * new one sits where the next period best matches the last (coarsely on the
 * decimated signal, then to the sample on the full-rate one).
 */
export async function pitchMarks(mono: Float32Array, dec: Float32Array, factor: number, sampleRate: number, track: PitchTrack, opts: TuneOptions = {}): Promise<PitchMarks> {
  const n = mono.length;
  const pos: number[] = [];
  const voiced: number[] = [];
  const unv = Math.max(8, Math.round(sampleRate * UNVOICED_SEC));
  let t = 0;
  let prevVoiced = false;
  let work = 0;
  while (t < n) {
    if (opts.tick && ++work % 400 === 0) {
      if (opts.signal?.aborted) break;
      opts.onProgress?.(t / n);
      await opts.tick();
    }
    const hz = f0At(track, t / sampleRate);
    if (hz <= 0) {
      pos.push(t);
      voiced.push(0);
      prevVoiced = false;
      t += unv;
      continue;
    }
    const period = sampleRate / hz;
    let at = t;
    if (!prevVoiced) {
      // first mark of a note: the strongest positive peak in its first period
      let best = t;
      let peak = -Infinity;
      const end = Math.min(n, Math.round(t + period));
      for (let i = t; i < end; i++) {
        if (mono[i] > peak) {
          peak = mono[i];
          best = i;
        }
      }
      at = best;
    } else {
      const prev = pos[pos.length - 1];
      const guess = prev + period;
      // coarse: best match of the two neighbourhoods on the decimated signal
      const pd = prev / factor;
      const half = Math.max(4, Math.round(period / factor / 2));
      const reach = Math.max(1, Math.round((period * 0.22) / factor));
      const gd = Math.round(guess / factor);
      let bestShift = 0;
      let bestScore = -Infinity;
      const p0 = Math.round(pd);
      for (let sft = -reach; sft <= reach; sft++) {
        const c = gd + sft;
        if (p0 - half < 0 || c + half >= dec.length) continue;
        let num = 0;
        let den = 1e-9;
        for (let j = -half; j <= half; j++) {
          const a = dec[p0 + j];
          const b = dec[c + j];
          num += a * b;
          den += b * b;
        }
        const score = num / Math.sqrt(den);
        if (score > bestScore) {
          bestScore = score;
          bestShift = sft;
        }
      }
      const coarse = Math.round(guess + bestShift * factor);
      // fine: to the sample, on the full-rate signal
      const fineHalf = Math.max(8, Math.round(period / 3));
      let best = coarse;
      let bestFine = -Infinity;
      for (let sft = -factor; sft <= factor; sft++) {
        const c = coarse + sft;
        if (prev - fineHalf < 0 || c + fineHalf >= n) continue;
        let num = 0;
        for (let j = -fineHalf; j <= fineHalf; j += 2) num += mono[prev + j] * mono[c + j];
        if (num > bestFine) {
          bestFine = num;
          best = c;
        }
      }
      // never run away from the tracked period
      at = Math.min(Math.round(prev + period * 1.3), Math.max(Math.round(prev + period * 0.7), best));
    }
    if (at >= n) break;
    if (pos.length && at <= pos[pos.length - 1]) at = pos[pos.length - 1] + 1;
    pos.push(at);
    voiced.push(1);
    prevVoiced = true;
    t = Math.round(at + period);
  }
  return { pos: Int32Array.from(pos), voiced: Uint8Array.from(voiced) };
}

/**
 * TD-PSOLA. Lays grains taken at `marks` back down at a new spacing so the
 * pitch follows `ratios` while the length stays put. `mix` adds the result
 * into `out` at that gain (used for the lead and for a second voice).
 */
export function psola(x: Float32Array, out: Float32Array, sampleRate: number, marks: PitchMarks, track: PitchTrack, ratios: Float32Array, mix = 1): void {
  atOnce(grains(x, out, sampleRate, marks, track, ratios, mix));
}

function* grains(x: Float32Array, out: Float32Array, sampleRate: number, marks: PitchMarks, track: PitchTrack, ratios: Float32Array, mix: number): Work {
  const n = x.length;
  const m = marks.pos.length;
  if (m < 2) {
    for (let i = 0; i < n; i++) out[i] += x[i] * mix;
    return;
  }
  const y = new Float32Array(n);
  const wsum = new Float32Array(n);
  let ts = marks.pos[0];
  let i = 0;
  const unv = Math.max(8, Math.round(sampleRate * UNVOICED_SEC));
  let laid = 0;
  while (ts < n) {
    if (++laid % 256 === 0) yield (0.9 * ts) / n;
    while (i + 1 < m && Math.abs(marks.pos[i + 1] - ts) <= Math.abs(marks.pos[i] - ts)) i++;
    const centre = marks.pos[i];
    const left = i > 0 ? centre - marks.pos[i - 1] : i + 1 < m ? marks.pos[i + 1] - centre : unv;
    const right = i + 1 < m ? marks.pos[i + 1] - centre : left;
    const c = Math.round(ts);
    for (let j = -left + 1; j < right; j++) {
      const src = centre + j;
      const dst = c + j;
      if (src < 0 || src >= n || dst < 0 || dst >= n) continue;
      const w = j < 0 ? 0.5 * (1 + Math.cos((Math.PI * j) / left)) : 0.5 * (1 + Math.cos((Math.PI * j) / right));
      y[dst] += x[src] * w;
      wsum[dst] += w;
    }
    if (marks.voiced[i]) {
      const r = valueAt(track, ratios, ts / sampleRate);
      const local = right;
      ts += Math.max(8, local / (r > 0 ? r : 1));
    } else {
      ts += right;
    }
  }
  const last = marks.pos[m - 1];
  for (let k = 0; k < n; k++) {
    if ((k & 0x3ffff) === 0x3ffff) yield 0.9 + (0.1 * k) / n;
    const w = wsum[k];
    if (k < marks.pos[0] || k > last) {
      out[k] += (w > 1e-3 ? y[k] / w : x[k]) * mix; // the ends lie under half a grain: they are the take itself
      continue;
    }
    // Grains that overlap add up to more than one and are brought back to it. Pulled apart, for a lower note, they leave a
    // dip between them, and that dip is the lower note: filling it up again (as this did until 1.111.0) gave back the
    // note that was sung, so a voice an octave down stayed where it was.
    const dip = Math.min(1, Math.max(0, (0.995 - w) / 0.1));
    out[k] += (y[k] / (w + Math.max(0, 1 - w) * dip * dip * (3 - 2 * dip))) * mix;
  }
}

/** What AutoPitch hears in a take, whatever it is set to: where the voice has a pitch, which one, and where each period of it begins. */
export interface HeardTake {
  track: PitchTrack;
  /** null when there is no clear pitch anywhere in it */
  marks: PitchMarks | null;
  /** share of the take that had a clear pitch, 0..1 */
  voiced: number;
}

/** Listen to a take. Null when it was called off. */
export async function hearTake(channels: readonly Float32Array[], sampleRate: number, opts: TuneOptions = {}): Promise<HeardTake | null> {
  const mono = downmix(channels);
  const factor = Math.max(1, Math.round(sampleRate / ANALYSIS_RATE));
  const dec = new Float32Array(Math.floor(mono.length / factor));
  if (!(await inSlices(decimation(mono, factor, dec), opts, 0, 0.05))) return null;
  const progress = opts.onProgress;
  const track = await detectPitch(dec, sampleRate / factor, { ...opts, onProgress: progress ? (f) => progress(0.05 + f * 0.7) : undefined });
  if (opts.signal?.aborted) return null;
  let frames = 0;
  for (let k = 0; k < track.f0.length; k++) if (track.f0[k] > 0) frames++;
  if (!frames) return { track, marks: null, voiced: 0 };
  const marks = await pitchMarks(mono, dec, factor, sampleRate, track, { ...opts, onProgress: progress ? (f) => progress(0.75 + f * 0.25) : undefined });
  if (opts.signal?.aborted) return null;
  return { track, marks, voiced: frames / track.f0.length };
}

export interface TuneResult {
  channels: Float32Array[];
  /** share of the take that had a clear pitch, 0..1 */
  voiced: number;
  /** the pitch track the correction was based on */
  track: PitchTrack;
  /** per frame: the note the voice was pulled to (MIDI), 0 where unvoiced */
  target: Float32Array;
}

/** Tune a take that has been listened to. Null when it was called off. Channels share one set of marks, so stereo stays in phase. */
export async function tuneTake(channels: readonly Float32Array[], sampleRate: number, heard: HeardTake, params: TuneParams, opts: TuneOptions = {}): Promise<TuneResult | null> {
  const { track, marks, voiced } = heard;
  const ratios = tuneRatios(track, params);
  if (!marks) return { channels: channels.map((c) => c.slice()), voiced, track, target: ratios.target };
  const out: Float32Array[] = [];
  const secondGain = params.style === "duet" ? 0.5 : 0.6;
  const leadGain = ratios.second ? 0.85 : 1;
  const passes = channels.length * (ratios.second ? 2 : 1);
  let pass = 0;
  for (const x of channels) {
    const dst = new Float32Array(x.length);
    if (!(await inSlices(grains(x, dst, sampleRate, marks, track, ratios.lead, leadGain), opts, pass / passes, (pass + 1) / passes))) return null;
    pass++;
    if (ratios.second) {
      if (!(await inSlices(grains(x, dst, sampleRate, marks, track, ratios.second, secondGain * leadGain), opts, pass / passes, (pass + 1) / passes))) return null;
      pass++;
    }
    out.push(dst);
  }
  opts.onProgress?.(1);
  return { channels: out, voiced, track, target: ratios.target };
}

/** Listen to a recording and tune it, in one go. Null when it was called off. */
export async function autoTune(channels: readonly Float32Array[], sampleRate: number, params: TuneParams, opts: TuneOptions = {}): Promise<TuneResult | null> {
  const progress = opts.onProgress;
  const heard = await hearTake(channels, sampleRate, { ...opts, onProgress: progress ? (f) => progress(f * 0.8) : undefined });
  return heard && tuneTake(channels, sampleRate, heard, params, { ...opts, onProgress: progress ? (f) => progress(0.8 + f * 0.2) : undefined });
}

// ---------------------------------------------------------------------------
// Harmonies and doubles made from one take (1.111.0)

export interface HarmonyVoice {
  /** scale steps away from the sung note: 2 is a third above, 4 a fifth above, -2 a third below, 7 and -7 an octave, 0 the same note */
  steps: number;
  /** cents beside the note, so it doesn't melt into the lead */
  cents: number;
  /** seconds it comes in after the lead */
  lateSec: number;
  /** cents it wanders by, slowly, as a second take would */
  drift: number;
  /** the same number wanders the same way */
  seed: number;
}

/**
 * Pitch ratios for a voice that sings along `steps` of the scale away. `scale` needs seven notes for the steps to mean
 * what a musician means by them (dawPro.chordScale gives them for the five-note ones).
 */
export function harmonyRatios(track: PitchTrack, root: number, scale: readonly number[], voice: HarmonyVoice): Float32Array {
  const n = track.f0.length;
  // The lead's own correction decides which note is sung; a harmony is held to it more firmly than a lead would be.
  const { lead, target } = tuneRatios(track, { root, scale, strength: 0.9, speedSec: 0.045, style: "natural" });
  const out = new Float32Array(n).fill(1);
  const notes = allowedNotes(root, scale);
  const alpha = 1 - Math.exp(-track.hop / 0.03);
  let extra = 0;
  let gap = 1e9;
  const phase = voice.seed * 1.7;
  for (let k = 0; k < n; k++) {
    if (track.f0[k] <= 0 || target[k] <= 0) {
      gap++;
      continue;
    }
    const at = nearestIndex(notes, target[k]);
    const to = Math.max(0, Math.min(notes.length - 1, at + voice.steps));
    const want = notes[to] - notes[at];
    // a new note starts on its interval; inside one, the interval glides
    extra = gap > 5 ? want : extra + (want - extra) * alpha;
    gap = 0;
    const t = k * track.hop;
    const wander = (voice.drift * (Math.sin(t * 2.1 + phase) + 0.6 * Math.sin(t * 5.3 + phase * 2.3))) / 1.6;
    out[k] = lead[k] * Math.pow(2, (extra + (voice.cents + wander) / 100) / 12);
  }
  return out;
}

/**
 * Sing along with a take: one mono recording per voice, as long as the take plus how late the voice comes in. The take is
 * listened to once for all of them. Null when stopped, an empty list when there is no pitch to sing along with.
 */
export async function harmonize(channels: readonly Float32Array[], sampleRate: number, root: number, scale: readonly number[], voices: readonly HarmonyVoice[], opts: TuneOptions = {}): Promise<Float32Array[] | null> {
  const mono = downmix(channels);
  const factor = Math.max(1, Math.round(sampleRate / ANALYSIS_RATE));
  const dec = decimate(mono, factor);
  const progress = opts.onProgress;
  const track = await detectPitch(dec, sampleRate / factor, { ...opts, onProgress: progress ? (f) => progress(f * 0.5) : undefined });
  if (opts.signal?.aborted) return null;
  if (!track.f0.some((f) => f > 0)) return [];
  const marks = await pitchMarks(mono, dec, factor, sampleRate, track, { ...opts, onProgress: progress ? (f) => progress(0.5 + f * 0.2) : undefined });
  const out: Float32Array[] = [];
  for (let v = 0; v < voices.length; v++) {
    if (opts.signal?.aborted) return null;
    const late = Math.max(0, Math.round(voices[v].lateSec * sampleRate));
    const dst = new Float32Array(mono.length + late);
    psola(mono, dst.subarray(late), sampleRate, marks, track, harmonyRatios(track, root, scale, voices[v]));
    out.push(dst);
    progress?.(0.7 + (0.3 * (v + 1)) / voices.length);
    if (opts.tick) await opts.tick();
  }
  return out;
}

/** A short key for caching: two takes tuned with the same key sound the same. */
export function tuneCacheKey(params: TuneParams): string {
  const detune = Math.round(params.detuneCents ?? 0);
  return `t2:${params.root}:${params.scale ? params.scale.join(".") : "chr"}:${params.strength.toFixed(2)}:${params.speedSec.toFixed(3)}:${params.style}${detune ? `:d${detune}` : ""}`;
}

// ---------------------------------------------------------------------------
// Learning the key from a take (1.103.0)

/** The pitch of a recording over time: the first half of autoTune, on its own. */
export async function analysePitch(channels: readonly Float32Array[], sampleRate: number, opts: TuneOptions = {}): Promise<PitchTrack> {
  const mono = downmix(channels);
  const factor = Math.max(1, Math.round(sampleRate / ANALYSIS_RATE));
  return detectPitch(decimate(mono, factor), sampleRate / factor, opts);
}

// How strongly each scale degree belongs to a major and to a minor key (Krumhansl and Kessler's probe-tone ratings).
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

export interface LearnedKey {
  /** pitch class of the key note, 0 = C */
  root: number;
  scale: "major" | "minor";
  /** 0..1: how far ahead of the next best key this one is */
  confidence: number;
  /** seconds of sung pitch the answer rests on */
  voicedSec: number;
}

/** Seconds of clear pitch needed before a key is named. */
export const LEARN_KEY_MIN_SEC = 2;

function correlation(a: readonly number[], b: readonly number[]): number {
  const n = a.length;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i];
    mb += b[i];
  }
  ma /= n;
  mb /= n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da > 0 && db > 0 ? num / Math.sqrt(da * db) : 0;
}

/**
 * Name the key a melody is in from how long it spends on each note: the
 * time on every pitch class is held against what a major and a minor key
 * on each of the twelve notes would spend there, and the best match wins.
 * Null when there is too little sung pitch to tell. A melody that uses few
 * notes fits more than one key; `confidence` says how clear the answer is.
 */
export function learnKey(tracks: PitchTrack | readonly PitchTrack[]): LearnedKey | null {
  const list = Array.isArray(tracks) ? (tracks as readonly PitchTrack[]) : [tracks as PitchTrack];
  const time = new Array<number>(12).fill(0);
  let voicedSec = 0;
  // A singer who is a little flat or sharp throughout is still in a key: find that offset first.
  let sx = 0;
  let sy = 0;
  for (const t of list) {
    for (let k = 0; k < t.f0.length; k++) {
      if (t.f0[k] <= 0) continue;
      const m = midiOf(t.f0[k]);
      const frac = (m - Math.round(m)) * 2 * Math.PI;
      sx += Math.cos(frac);
      sy += Math.sin(frac);
    }
  }
  const offset = Math.atan2(sy, sx) / (2 * Math.PI);
  for (const t of list) {
    for (let k = 0; k < t.f0.length; k++) {
      if (t.f0[k] <= 0) continue;
      const pc = ((Math.round(midiOf(t.f0[k]) - offset) % 12) + 12) % 12;
      time[pc] += t.hop;
      voicedSec += t.hop;
    }
  }
  if (voicedSec < LEARN_KEY_MIN_SEC) return null;
  let best = { root: 0, scale: "major" as "major" | "minor", r: -2 };
  let second = -2;
  for (let root = 0; root < 12; root++) {
    const turned = time.map((_, i) => time[(i + root) % 12]);
    for (const [scale, profile] of [["major", MAJOR_PROFILE], ["minor", MINOR_PROFILE]] as const) {
      const r = correlation(turned, profile);
      if (r > best.r) {
        second = best.r;
        best = { root, scale, r };
      } else if (r > second) {
        second = r;
      }
    }
  }
  return { root: best.root, scale: best.scale, confidence: Math.max(0, Math.min(1, (best.r - second) * 4)), voicedSec };
}

export const _test = { midiOf, hzOf };
