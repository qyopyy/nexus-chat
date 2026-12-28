// 999 Studio (1.110.0) — taking the background out of a take: the room, a fan, the hiss of a phone. The quiet moments between
// the words say what the noise sounds like, pitch by pitch; everything that isn't clearly louder than that is turned down.
// The recording itself is left alone, the cleaned one is a new sound. No Web Audio: this runs in the tests too.

import { fft } from "./dawBeat.ts";

const SIZE = 2048;
const HOP = 512;
const BINS = SIZE / 2 + 1;

export interface CleanOptions {
  /** 0 a little, 1 as much as it can */
  amount: number;
  signal?: { aborted: boolean };
  onProgress?: (ratio: number) => void;
  /** lets the screen draw */
  tick?: () => Promise<void>;
}

export interface Cleaned {
  channels: Float32Array[];
  /** level of the noise between the words before, dBFS */
  noise: number;
  /** how much lower it is now, dB */
  less: number;
}

const HANN = Float32Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
const nap = () => new Promise<void>((r) => setTimeout(r, 0));

/** Average level of each stretch of a recording, and which of them are only background. Null when none are. */
function quietFrames(mono: Float32Array): { at: number[]; level: number } | null {
  const count = Math.floor((mono.length - SIZE) / HOP) + 1;
  if (count < 24) return null;
  const level = new Float32Array(count);
  for (let f = 0; f < count; f++) {
    let sum = 0;
    for (let i = f * HOP; i < f * HOP + SIZE; i += 2) sum += mono[i] * mono[i];
    level[f] = Math.sqrt((sum * 2) / SIZE);
  }
  // Digital silence (what fills up a take, or a gate) says nothing about the room.
  const heard = Array.from(level.keys()).filter((f) => level[f] > 1e-5);
  if (heard.length < 24) return null;
  const sorted = heard.map((f) => level[f]).sort((a, b) => a - b);
  const low = sorted[Math.floor(sorted.length * 0.08)];
  const loud = sorted[Math.floor(sorted.length * 0.9)];
  // Without pauses there is nothing to learn from: a beat, a long held chord.
  if (loud < low * 4) return null;
  const at = heard.filter((f) => level[f] <= low * 1.35);
  return at.length < 6 ? null : { at, level: low };
}

/**
 * The take without its background. `null` in `result` says why nothing was done: "off" when it was called off, "none" when no
 * steady background was found.
 */
export async function cleanTake(channels: readonly Float32Array[], rate: number, opts: CleanOptions): Promise<{ result: Cleaned } | { result: null; why: "off" | "none" }> {
  const total = channels[0]?.length ?? 0;
  const tick = opts.tick ?? nap;
  const mono = channels.length === 1 ? channels[0] : Float32Array.from({ length: total }, (_, i) => (channels[0][i] + channels[1][i]) / 2);
  const quiet = quietFrames(mono);
  if (!quiet) return { result: null, why: "none" };

  const amount = Math.min(1, Math.max(0, opts.amount));
  const over = 1.5 + amount * 1.7;
  const floor = 10 ** (-(7 + amount * 23) / 20);
  const rumble = (62 / rate) * SIZE; // under this no voice has anything to say
  const re = new Float32Array(SIZE);
  const im = new Float32Array(SIZE);
  const load = (x: Float32Array, at: number) => {
    for (let i = 0; i < SIZE; i++) {
      const k = at + i;
      re[i] = k >= 0 && k < total ? x[k] * HANN[i] : 0;
      im[i] = 0;
    }
    fft(re, im);
  };

  let last = Date.now();
  const rest = async () => {
    if (Date.now() - last < 70) return !opts.signal?.aborted;
    await tick();
    last = Date.now();
    return !opts.signal?.aborted;
  };

  const out: Float32Array[] = [];
  let before = 0;
  let after = 0;
  for (let c = 0; c < channels.length; c++) {
    const x = channels[c];
    // What the noise is made of: the average of the quiet stretches, and a little more for how much it moves.
    const noise = new Float64Array(BINS);
    const picks = quiet.at.filter((_, i) => i % Math.max(1, Math.floor(quiet.at.length / 160)) === 0);
    for (const f of picks) {
      load(x, f * HOP);
      for (let b = 0; b < BINS; b++) noise[b] += re[b] * re[b] + im[b] * im[b];
      if (!(await rest())) return { result: null, why: "off" };
    }
    for (let b = 0; b < BINS; b++) noise[b] = Math.sqrt(noise[b] / picks.length);

    const y = new Float32Array(total);
    const gain = new Float32Array(BINS).fill(1);
    const now = new Float32Array(BINS);
    const frames = Math.ceil((total + SIZE) / HOP);
    for (let f = 0; f < frames; f++) {
      const at = f * HOP - (SIZE - HOP);
      load(x, at);
      for (let b = 0; b < BINS; b++) {
        const m = Math.sqrt(re[b] * re[b] + im[b] * im[b]);
        // a soft knee: well above the noise nothing is touched, near it it fades
        const k = m > 1e-12 ? 1 - (over * noise[b]) / m : 0;
        now[b] = b < rumble ? floor : Math.max(floor, Math.min(1, k * 1.35));
      }
      for (let b = 0; b < BINS; b++) {
        // neighbours together, up at once and down softly: single pitches blinking on and off are what makes a cleaned take sound like water
        const near = (now[Math.max(0, b - 1)] + now[b] * 2 + now[Math.min(BINS - 1, b + 1)]) / 4;
        gain[b] = Math.max(near, gain[b] * 0.72);
      }
      for (let b = 0; b < BINS; b++) {
        re[b] *= gain[b];
        im[b] *= -gain[b]; // turned round for the way back
        if (b > 0 && b < SIZE / 2) {
          re[SIZE - b] = re[b];
          im[SIZE - b] = -im[b];
        }
      }
      fft(re, im);
      // four windows lie over every sample, and their squares add up to 1.5
      for (let i = 0; i < SIZE; i++) {
        const k = at + i;
        if (k >= 0 && k < total) y[k] += (re[i] / SIZE) * HANN[i] * (1 / 1.5);
      }
      if ((f & 15) === 15) {
        if (!(await rest())) return { result: null, why: "off" };
        if ((f & 63) === 63) opts.onProgress?.((c + f / frames) / channels.length);
      }
    }
    for (const f of picks) {
      for (let i = f * HOP + 256; i < f * HOP + SIZE - 256; i += 3) {
        before += x[i] * x[i];
        after += y[i] * y[i];
      }
    }
    out.push(y);
  }
  opts.onProgress?.(1);
  return { result: { channels: out, noise: 20 * Math.log10(quiet.level), less: Math.max(0, 10 * Math.log10(before / Math.max(after, before * 1e-9))) } };
}
