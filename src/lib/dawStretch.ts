// 999 Studio (1.111.0) — playing a recording faster or slower without changing its pitch: a beat of 93 in a song of 100. The
// sound is laid out again in pieces of a twentieth of a second, each taken from the place near its own where it joins the
// one before most smoothly (WSOLA). No Web Audio: this runs in the tests too.

export interface StretchOptions {
  signal?: { aborted: boolean };
  onProgress?: (ratio: number) => void;
  tick?: () => Promise<void>;
}

/** Further than this it is heard: drums smear, voices warble. */
export const STRETCH_MIN = 0.7;
export const STRETCH_MAX = 1.45;

const nap = () => new Promise<void>((r) => setTimeout(r, 0));

/** The same sound, `ratio` times as long. Null when it was called off. */
export async function stretch(channels: readonly Float32Array[], rate: number, ratio: number, opts: StretchOptions = {}): Promise<Float32Array[] | null> {
  const total = channels[0]?.length ?? 0;
  const size = Math.round(rate * 0.0465) & ~1;
  const hop = size / 2;
  const seek = Math.round(rate * 0.012);
  const outLen = Math.max(1, Math.round(total * ratio));
  const out = channels.map(() => new Float32Array(outLen));
  if (total < size * 2 || Math.abs(ratio - 1) < 1e-4) {
    channels.forEach((c, i) => out[i].set(c.subarray(0, outLen)));
    return out;
  }
  const mono = channels.length === 1 ? channels[0] : Float32Array.from({ length: total }, (_, i) => channels[0][i] + channels[1][i]);
  const window = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  /** how alike the sound at two places is, over half a piece; the louder of the two doesn't win by being loud */
  const alike = (a: number, b: number, step: number): number => {
    let xy = 0;
    let yy = 1e-9;
    for (let i = 0; i < hop; i += step) {
      const x = mono[a + i] ?? 0;
      const y = mono[b + i] ?? 0;
      xy += x * y;
      yy += y * y;
    }
    return xy / Math.sqrt(yy);
  };
  let last = Date.now();
  let from = -hop; // where the piece before was taken
  const pieces = Math.ceil(outLen / hop) + 1;
  for (let m = 0; m < pieces; m++) {
    const to = m * hop - hop;
    let at = Math.round((m * hop) / ratio) - hop;
    if (m > 0) {
      // Near its own place, where it goes on best from the last piece: roughly first, then to the sample.
      const next = from + hop;
      const lo = Math.max(-hop, at - seek);
      const hi = Math.min(total - hop, at + seek);
      let best = -Infinity;
      let pick = at;
      for (let k = lo; k <= hi; k += 6) {
        const s = alike(next, k, 7);
        if (s > best) {
          best = s;
          pick = k;
        }
      }
      best = -Infinity;
      const mid = pick;
      for (let k = Math.max(lo, mid - 6); k <= Math.min(hi, mid + 6); k++) {
        const s = alike(next, k, 3);
        if (s > best) {
          best = s;
          pick = k;
        }
      }
      at = pick;
    }
    for (let c = 0; c < channels.length; c++) {
      const x = channels[c];
      const y = out[c];
      for (let i = 0; i < size; i++) {
        const o = to + i;
        if (o < 0 || o >= outLen) continue;
        const k = at + i;
        if (k >= 0 && k < total) y[o] += x[k] * window[i];
      }
    }
    from = at;
    if ((m & 31) === 31 && Date.now() - last > 70) {
      opts.onProgress?.(m / pieces);
      await (opts.tick ?? nap)();
      last = Date.now();
      if (opts.signal?.aborted) return null;
    }
  }
  opts.onProgress?.(1);
  return opts.signal?.aborted ? null : out;
}

/**
 * How much longer a recording at `heard` beats a minute has to be to run with a song at `song`: at its tempo, or at half or
 * twice of it when that is nearer. Null when it is too far either way.
 */
export function fitRatio(heard: number, song: number): { ratio: number; plays: number } | null {
  let best: { ratio: number; plays: number } | null = null;
  for (const k of [1, 0.5, 2]) {
    const ratio = heard / (song * k);
    if (ratio < STRETCH_MIN || ratio > STRETCH_MAX) continue;
    if (!best || Math.abs(Math.log(ratio)) < Math.abs(Math.log(best.ratio)) - 1e-9) best = { ratio, plays: song * k };
  }
  return best;
}
