// 999 Studio — how loud a mix is, and bringing it to a level (1.111.0).
//
// Loudness is measured the way streaming services and broadcasters do it (ITU-R BS.1770: K-weighting, 400 ms blocks,
// silence and quiet parts gated out), the peak is the "true" one between the samples. Getting louder than the peaks allow
// goes through a limiter that looks ahead, so nothing clips. No React, no Web Audio: this runs in the tests too.

export interface Loudness {
  /** integrated loudness, LUFS; -Infinity for silence */
  lufs: number;
  /** highest peak between the samples, dBTP; -Infinity for silence */
  peak: number;
}

export interface LevelOptions {
  signal?: { aborted: boolean };
  /** lets the screen draw; the tests pass nothing and it naps */
  pause?: () => Promise<void>;
  onProgress?: (ratio: number) => void;
}

export interface LoudnessTarget {
  id: string;
  label: string;
  /** null leaves the mix as it is */
  lufs: number | null;
  blurb: string;
}

/** Peaks stay this far under full scale: MP3, AAC and Ogg overshoot a little when they are played back. */
export const PEAK_CEILING = -1;

export const LOUDNESS_TARGETS: LoudnessTarget[] = [
  { id: "mix", label: "As mixed", lufs: null, blurb: "The level you hear in the studio." },
  { id: "stream", label: "Streaming (−14)", lufs: -14, blurb: "The level Spotify plays songs at. It turns louder ones down, so being louder wins nothing there." },
  { id: "loud", label: "Louder (−11)", lufs: -11, blurb: "Closer to what most rap and pop masters measure. Streaming services turn it down again." },
  { id: "club", label: "Club (−9)", lufs: -9, blurb: "For DJs and for sending a beat out loud. Some punch is traded for level." },
];

export const loudnessTarget = (id: string | null | undefined): LoudnessTarget => LOUDNESS_TARGETS.find((t) => t.id === id) ?? LOUDNESS_TARGETS[0];

const db = (x: number) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
const gainOf = (d: number) => 10 ** (d / 20);

/** Gives way to the screen every now and then. False once the work was called off. */
function pacer(opts: LevelOptions): () => Promise<boolean> {
  let last = Date.now();
  return async () => {
    if (opts.signal?.aborted) return false;
    if (Date.now() - last > 60) {
      await (opts.pause ? opts.pause() : new Promise<void>((r) => setTimeout(r, 0)));
      last = Date.now();
    }
    return !opts.signal?.aborted;
  };
}

// ---------------------------------------------------------------------------
// Loudness

/** The two K-weighting filters for a sample rate: a shelf for the head, a high pass for what isn't heard as loud. */
function kWeighting(rate: number): [number[], number[]] {
  const k1 = Math.tan((Math.PI * 1681.974450955533) / rate);
  const q1 = 0.7071752369554196;
  const vh = 10 ** (3.999843853973347 / 20);
  const vb = vh ** 0.4996667741545416;
  const a1 = 1 + k1 / q1 + k1 * k1;
  const shelf = [(vh + (vb * k1) / q1 + k1 * k1) / a1, (2 * (k1 * k1 - vh)) / a1, (vh - (vb * k1) / q1 + k1 * k1) / a1, (2 * (k1 * k1 - 1)) / a1, (1 - k1 / q1 + k1 * k1) / a1];
  const k2 = Math.tan((Math.PI * 38.13547087602444) / rate);
  const q2 = 0.5003270373238773;
  const a2 = 1 + k2 / q2 + k2 * k2;
  return [shelf, [1, -2, 1, (2 * (k2 * k2 - 1)) / a2, (1 - k2 / q2 + k2 * k2) / a2]];
}

/** Gain over time, one value every BLOCK samples with straight lines between them; null is no change. */
type Curve = Float32Array | null;
const BLOCK = 16;

/**
 * Energy of the K-weighted sound in steps of a tenth of a second, all channels added up. `gain` and `curve` are applied on
 * the way in, so a louder version can be measured without making it.
 */
async function energies(channels: readonly Float32Array[], rate: number, gain: number, curve: Curve, go: () => Promise<boolean>): Promise<Float64Array | null> {
  const hop = Math.round(rate / 10);
  const total = channels[0]?.length ?? 0;
  const bins = new Float64Array(Math.floor(total / hop));
  const [s, h] = kWeighting(rate);
  for (const x of channels) {
    let a1 = 0;
    let a2 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let b = 0; b < bins.length; b++) {
      let sum = 0;
      const end = (b + 1) * hop;
      for (let i = b * hop; i < end; i++) {
        let v = x[i] * gain;
        if (curve) {
          const c = i >> 4;
          v *= curve[c] + ((curve[c + 1] - curve[c]) * (i & 15)) / BLOCK;
        }
        // transposed direct form II, twice
        const y = s[0] * v + a1;
        a1 = s[1] * v - s[3] * y + a2;
        a2 = s[2] * v - s[4] * y;
        const z = y + b1;
        b1 = -2 * y - h[3] * z + b2;
        b2 = y - h[4] * z;
        sum += z * z;
      }
      bins[b] += sum;
      if ((b & 63) === 63 && !(await go())) return null;
    }
  }
  for (let b = 0; b < bins.length; b++) bins[b] /= hop;
  return bins;
}

/** Integrated loudness from tenth-of-a-second energies: 400 ms blocks every 100 ms, gated twice. */
export function integrated(bins: Float64Array): number {
  const lufs = (e: number) => (e > 0 ? -0.691 + 10 * Math.log10(e) : -Infinity);
  const blocks: number[] = [];
  for (let b = 0; b + 4 <= bins.length; b++) blocks.push((bins[b] + bins[b + 1] + bins[b + 2] + bins[b + 3]) / 4);
  // shorter than one block: take what there is
  if (!blocks.length && bins.length) blocks.push(bins.reduce((a, e) => a + e, 0) / bins.length);
  const heard = blocks.filter((e) => lufs(e) > -70);
  if (!heard.length) return -Infinity;
  const mean = (l: number[]) => l.reduce((a, e) => a + e, 0) / l.length;
  const gate = lufs(mean(heard)) - 10;
  const loud = heard.filter((e) => lufs(e) > gate);
  return lufs(mean(loud.length ? loud : heard));
}

// ---------------------------------------------------------------------------
// Peaks between the samples

const TAPS = 32;
const PHASES = 4;
/** Three filters that read the wave a quarter, a half and three quarters of the way to the next sample. */
const BETWEEN: Float64Array[] = (() => {
  const bessel = (x: number) => {
    let sum = 1;
    let term = 1;
    for (let k = 1; k < 30; k++) {
      term *= (x / (2 * k)) ** 2;
      sum += term;
    }
    return sum;
  };
  const beta = 6;
  const out: Float64Array[] = [];
  for (let p = 1; p < PHASES; p++) {
    const f = new Float64Array(TAPS);
    let sum = 0;
    for (let t = 0; t < TAPS; t++) {
      const at = t - (TAPS / 2 - 1) - p / PHASES;
      const w = at / (TAPS / 2);
      const win = Math.abs(w) < 1 ? bessel(beta * Math.sqrt(1 - w * w)) / bessel(beta) : 0;
      f[t] = (Math.sin(Math.PI * at) / (Math.PI * at)) * win;
      sum += f[t];
    }
    for (let t = 0; t < TAPS; t++) f[t] /= sum;
    out.push(f);
  }
  return out;
})();
const [Q1, Q2, Q3] = BETWEEN;
/** a filter can't make more out of its input than this */
const OVER = Math.max(...BETWEEN.map((f) => f.reduce((a, v) => a + Math.abs(v), 0)));

/**
 * The highest value in each stretch of BLOCK samples, between the samples too, over all channels. Stretches that can't
 * reach `from` are only read at the samples: most of a song never gets near its peaks.
 */
async function peakBlocks(channels: readonly Float32Array[], from: number, go: () => Promise<boolean>): Promise<Float32Array | null> {
  const total = channels[0]?.length ?? 0;
  const count = Math.ceil(total / BLOCK);
  const out = new Float32Array(count);
  const flat = new Float32Array(count);
  for (const x of channels) {
    for (let b = 0; b < count; b++) {
      let m = 0;
      const end = Math.min(total, (b + 1) * BLOCK);
      for (let i = b * BLOCK; i < end; i++) {
        const v = x[i];
        if (v > m) m = v;
        else if (-v > m) m = -v;
      }
      flat[b] = m;
      if (m > out[b]) out[b] = m;
    }
    for (let b = 0; b < count; b++) {
      if ((b & 4095) === 4095 && !(await go())) return null;
      const near = Math.max(flat[b], b > 0 ? flat[b - 1] : 0, b + 1 < count ? flat[b + 1] : 0);
      if (near * OVER <= from) continue;
      let m = out[b];
      const end = Math.min(total, (b + 1) * BLOCK);
      for (let i = b * BLOCK; i < end; i++) {
        const first = i - (TAPS / 2 - 1);
        const t0 = first < 0 ? -first : 0;
        const t1 = first + TAPS > total ? total - first : TAPS;
        let u = 0;
        let v = 0;
        let w = 0;
        for (let t = t0; t < t1; t++) {
          const s = x[first + t];
          u += Q1[t] * s;
          v += Q2[t] * s;
          w += Q3[t] * s;
        }
        if (u < 0) u = -u;
        if (v < 0) v = -v;
        if (w < 0) w = -w;
        if (v > u) u = v;
        if (w > u) u = w;
        if (u > m) m = u;
      }
      out[b] = m;
    }
  }
  return out;
}

const highest = (blocks: Float32Array) => {
  let m = 0;
  for (let b = 0; b < blocks.length; b++) if (blocks[b] > m) m = blocks[b];
  return m;
};
const sampleTop = (channels: readonly Float32Array[]) => {
  let m = 0;
  for (const x of channels) for (let i = 0; i < x.length; i++) if (x[i] > m) m = x[i]; else if (-x[i] > m) m = -x[i];
  return m;
};

/** How loud a mix is and how high its peaks go. Null when called off. */
export async function measureLoudness(channels: readonly Float32Array[], rate: number, opts: LevelOptions = {}): Promise<Loudness | null> {
  const go = pacer(opts);
  const bins = await energies(channels, rate, 1, null, go);
  if (!bins) return null;
  opts.onProgress?.(0.5);
  const blocks = await peakBlocks(channels, sampleTop(channels), go);
  if (!blocks) return null;
  opts.onProgress?.(1);
  return { lufs: integrated(bins), peak: db(highest(blocks)) };
}

// ---------------------------------------------------------------------------
// Bringing it to a level

/** Stretches the limiter looks ahead: 5 × 16 samples, just under two milliseconds. */
const AHEAD = 5;

/** The gain that keeps every stretch under `ceiling` after `gain`: down in time for a peak, back up over about a tenth of a second. */
function limiterCurve(peaks: Float32Array, gain: number, ceiling: number, rate: number): Curve {
  const n = peaks.length;
  const need = new Float32Array(n + 2).fill(1);
  let any = false;
  for (let b = 0; b < n; b++) {
    const top = peaks[b] * gain;
    if (top > ceiling) {
      need[b] = ceiling / top;
      any = true;
    }
  }
  if (!any) return null;
  const back = 1 - Math.exp(-BLOCK / (rate * 0.09));
  const held = new Float32Array(n + 1);
  let g = 1;
  for (let b = 0; b <= n; b++) {
    // the lowest gain wanted from the stretch just past to the last one that can be seen coming
    let low = 1;
    for (let k = Math.max(0, b - 1); k <= Math.min(n - 1, b + AHEAD); k++) if (need[k] < low) low = need[k];
    g = Math.min(low, g + (1 - g) * back);
    held[b] = g;
  }
  // Averaged over the way there, the gain comes down in a line and is where it has to be when the peak arrives.
  const out = new Float32Array(n + 2);
  let sum = held[0] * (AHEAD + 1);
  for (let b = 0; b <= n; b++) {
    sum += held[b] - held[Math.max(0, b - AHEAD - 1)];
    out[b] = sum / (AHEAD + 1);
  }
  out[n + 1] = out[n];
  return out;
}

export interface Levelled {
  channels: Float32Array[];
  before: Loudness;
  after: Loudness;
  /** dB it was turned up (or down) by */
  gain: number;
  /** the most the limiter took off a peak, dB */
  limited: number;
}

/** The most a peak may be pushed into the limiter, dB: past this a mix only gets flatter, not louder. */
const MOST = 9;

/**
 * Bring a mix to `target` LUFS with its peaks under `ceiling` dBTP. The mix itself is left alone. When the level can't be
 * reached without flattening it, it goes as far as is sensible, and `after` says where that is. Null when called off.
 */
export async function toLoudness(channels: readonly Float32Array[], rate: number, target: number, opts: LevelOptions = {}, ceiling = PEAK_CEILING): Promise<Levelled | null> {
  const go = pacer(opts);
  const total = channels[0]?.length ?? 0;
  const bins = await energies(channels, rate, 1, null, go);
  if (!bins) return null;
  opts.onProgress?.(0.2);
  const lufs = integrated(bins);
  const top = gainOf(ceiling);
  if (!Number.isFinite(lufs)) return { channels: channels.map((c) => c.slice()), before: { lufs, peak: -Infinity }, after: { lufs, peak: -Infinity }, gain: 0, limited: 0 };
  let gain = target - lufs;
  // Only stretches that could reach the ceiling at the highest gain ever tried need the slow look.
  const blocks = await peakBlocks(channels, Math.min(sampleTop(channels), top / gainOf(Math.max(gain, 0) + 6)), go);
  if (!blocks) return null;
  opts.onProgress?.(0.45);
  const peak = db(highest(blocks));
  const most = ceiling - peak + MOST;
  gain = Math.min(gain, most);
  let curve = limiterCurve(blocks, gainOf(gain), top, rate);
  let after = lufs + gain;
  // A limited mix is a little quieter than its gain says: turn it up by what is missing, a few times.
  for (let round = 0; curve && round < 5; round++) {
    const now = await energies(channels, rate, gainOf(gain), curve, go);
    if (!now) return null;
    opts.onProgress?.(0.45 + 0.09 * (round + 1));
    after = integrated(now);
    const missing = target - after;
    if (Math.abs(missing) < 0.05 || (missing > 0 && gain >= most - 0.001)) break;
    const next = Math.min(most, gain + missing * 1.25);
    if (round === 4 || Math.abs(next - gain) < 0.01) break;
    gain = next;
    curve = limiterCurve(blocks, gainOf(gain), top, rate);
  }
  const g = gainOf(gain);
  const out: Float32Array[] = [];
  for (const x of channels) {
    const y = new Float32Array(total);
    for (let i = 0; i < total; i++) {
      let v = x[i] * g;
      if (curve) {
        const c = i >> 4;
        v *= curve[c] + ((curve[c + 1] - curve[c]) * (i & 15)) / BLOCK;
      }
      y[i] = v;
      if ((i & 0x3ffff) === 0x3ffff && !(await go())) return null;
    }
    out.push(y);
  }
  // A gain that moves can lift a peak between two samples by a hair: look once more, and take that hair off.
  const last = await peakBlocks(out, top * 0.98, go);
  if (!last) return null;
  let now = highest(last);
  if (now > top) {
    const less = top / now;
    for (const y of out) for (let i = 0; i < total; i++) y[i] *= less;
    after += db(less);
    now = top;
  }
  let limited = 0;
  if (curve) for (let b = 0; b < curve.length; b++) limited = Math.min(limited, db(curve[b]));
  opts.onProgress?.(1);
  return { channels: out, before: { lufs, peak }, after: { lufs: after, peak: db(now) }, gain, limited: Math.abs(limited) };
}

/** "−13.9 LUFS, peaks at −1.2 dB" */
export function loudnessText(l: Loudness): string {
  if (!Number.isFinite(l.lufs)) return "silence";
  const n = (x: number) => (Math.round(x * 10) / 10).toFixed(1).replace("-", "−");
  return `${n(l.lufs)} LUFS, peaks at ${n(l.peak)} dB`;
}
