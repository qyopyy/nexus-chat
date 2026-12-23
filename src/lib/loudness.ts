/**
 * Loudness Checker (slate 2026-12-23) — an ON-DEVICE ESTIMATE of loudness.
 * This is NOT a certified BS.1770 meter: it uses a K-weighting-style
 * approximation (high shelf + high pass) and momentary block gating to get
 * close enough for release prep guidance. Numbers are labelled estimates
 * everywhere they are shown.
 */

export type LoudnessResult = {
  /** integrated loudness estimate, LUFS */
  integratedLufs: number;
  /** RMS level, dBFS */
  rmsDb: number;
  /** sample peak, dBFS */
  peakDb: number;
  /** true-peak approximation via 4x oversampling, dBTP */
  truePeakDbtp: number;
  durationSec: number;
};

const toDb = (lin: number) => (lin > 0 ? 20 * Math.log10(lin) : -Infinity);

/**
 * K-weighting approximation: one-pole high-pass (~38Hz) followed by a
 * +4dB high shelf approximation (simple first-order high boost). Applied
 * per channel; returns weighted mono sum samples.
 */
function kWeight(channels: Float32Array[], sampleRate: number): Float32Array {
  const len = channels[0]?.length ?? 0;
  const out = new Float32Array(len);
  if (len === 0) return out;
  const hpCoef = Math.exp((-2 * Math.PI * 38) / sampleRate);
  const shelfCoef = Math.exp((-2 * Math.PI * 1680) / sampleRate);
  for (const ch of channels) {
    let hpPrevIn = 0;
    let hpPrevOut = 0;
    let lpState = 0;
    for (let i = 0; i < len; i++) {
      const x = ch[i];
      // high-pass
      const hp = hpCoef * (hpPrevOut + x - hpPrevIn);
      hpPrevIn = x;
      hpPrevOut = hp;
      // shelf: signal + boosted high frequencies (x - lowpassed x) * gain
      lpState = shelfCoef * lpState + (1 - shelfCoef) * hp;
      const high = hp - lpState;
      out[i] += hp + high * 1.15; // ~ +4dB shelf on highs
    }
  }
  return out;
}

/** 4x oversampled peak via cubic (Catmull-Rom) interpolation. */
export function truePeakApprox(samples: ArrayLike<number>): number {
  let peak = 0;
  const n = samples.length;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(samples[i] || 0);
    if (a > peak) peak = a;
    const x0 = samples[Math.max(0, i - 1)] || 0;
    const x1 = samples[i] || 0;
    const x2 = samples[Math.min(n - 1, i + 1)] || 0;
    const x3 = samples[Math.min(n - 1, i + 2)] || 0;
    for (let t = 0.25; t < 1; t += 0.25) {
      const v =
        0.5 *
        (2 * x1 +
          (-x0 + x2) * t +
          (2 * x0 - 5 * x1 + 4 * x2 - x3) * t * t +
          (-x0 + 3 * x1 - 3 * x2 + x3) * t * t * t);
      const av = Math.abs(v);
      if (av > peak) peak = av;
    }
  }
  return peak;
}

/**
 * Analyse channel data (Float32Arrays) into a loudness estimate.
 * Integrated loudness uses 400ms blocks with a -70 LUFS absolute gate and
 * a -10 LU relative gate, mirroring BS.1770 gating in simplified form.
 */
export function analyseLoudness(channels: Float32Array[], sampleRate: number): LoudnessResult | null {
  if (channels.length === 0 || !channels[0] || channels[0].length === 0 || !(sampleRate > 0)) return null;
  const len = channels[0].length;
  const durationSec = len / sampleRate;

  let sumSq = 0;
  let peak = 0;
  let tp = 0;
  for (const ch of channels) {
    for (let i = 0; i < len; i++) {
      const v = ch[i];
      sumSq += v * v;
      const a = Math.abs(v);
      if (a > peak) peak = a;
    }
    tp = Math.max(tp, truePeakApprox(ch));
  }
  const rmsDb = toDb(Math.sqrt(sumSq / (len * channels.length)));

  // Integrated (gated) on K-weighted signal.
  const weighted = kWeight(channels, sampleRate);
  const blockSize = Math.max(1, Math.round(sampleRate * 0.4));
  const hop = Math.max(1, Math.round(blockSize / 4));
  const blockPowers: number[] = [];
  for (let start = 0; start + blockSize <= weighted.length; start += hop) {
    let s = 0;
    for (let i = 0; i < blockSize; i++) {
      const v = weighted[start + i];
      s += v * v;
    }
    const p = s / blockSize;
    if (p > 0) blockPowers.push(p);
  }
  const loudnessOf = (p: number) => -0.691 + 10 * Math.log10(p);
  let integrated = -Infinity;
  if (blockPowers.length > 0) {
    const absGated = blockPowers.filter((p) => loudnessOf(p) > -70);
    if (absGated.length > 0) {
      const meanAbs = absGated.reduce((a, b) => a + b, 0) / absGated.length;
      const relThreshold = loudnessOf(meanAbs) - 10;
      const relGated = absGated.filter((p) => loudnessOf(p) > relThreshold);
      const use = relGated.length > 0 ? relGated : absGated;
      integrated = loudnessOf(use.reduce((a, b) => a + b, 0) / use.length);
    }
  }

  return {
    integratedLufs: Math.round(integrated * 10) / 10,
    rmsDb: Math.round(rmsDb * 10) / 10,
    peakDb: Math.round(toDb(peak) * 10) / 10,
    truePeakDbtp: Math.round(toDb(tp) * 10) / 10,
    durationSec: Math.round(durationSec * 10) / 10,
  };
}

export type LoudnessTarget = { id: string; name: string; lufs: number; maxTruePeak: number };

export const LOUDNESS_TARGETS: LoudnessTarget[] = [
  { id: "spotify", name: "Spotify", lufs: -14, maxTruePeak: -1 },
  { id: "apple", name: "Apple Music", lufs: -16, maxTruePeak: -1 },
  { id: "youtube", name: "YouTube", lufs: -14, maxTruePeak: -1 },
  { id: "podcast", name: "Podcast (spoken)", lufs: -16, maxTruePeak: -1 },
];

export type TargetVerdict = {
  target: LoudnessTarget;
  /** gain change (dB) the platform normalisation will roughly apply */
  gainDeltaDb: number;
  status: "pass" | "loud" | "quiet" | "clipping-risk";
  guidance: string;
};

export function verdictFor(result: LoudnessResult, target: LoudnessTarget): TargetVerdict {
  const gainDeltaDb = Math.round((target.lufs - result.integratedLufs) * 10) / 10;
  if (result.truePeakDbtp > target.maxTruePeak) {
    return {
      target,
      gainDeltaDb,
      status: "clipping-risk",
      guidance: `True peak estimate ${result.truePeakDbtp.toFixed(1)} dBTP is above ${target.name}'s ${target.maxTruePeak} dBTP ceiling — lower the limiter ceiling before upload.`,
    };
  }
  if (Math.abs(gainDeltaDb) <= 1) {
    return { target, gainDeltaDb, status: "pass", guidance: `Within 1 LU of the ${target.name} target (${target.lufs} LUFS) — good to go.` };
  }
  if (gainDeltaDb < 0) {
    return {
      target,
      gainDeltaDb,
      status: "loud",
      guidance: `${Math.abs(gainDeltaDb).toFixed(1)} dB hotter than the ${target.name} target — normalisation will turn it down by about that much. No need to re-master unless it clips.`,
    };
  }
  return {
    target,
    gainDeltaDb,
    status: "quiet",
    guidance: `${gainDeltaDb.toFixed(1)} dB under the ${target.name} target — normalisation will turn it up, but quiet masters can sound weak next to others. Consider raising gain if you have headroom.`,
  };
}
