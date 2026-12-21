/**
 * Acetate equalizer + headphone profiles — pure logic, no browser APIs.
 *
 * The player graph (AcetatePlayerBar) is: media element → 10 BiquadFilters
 * → DynamicsCompressor (preset glue / loudness normalization) → dry+wet
 * spatial convolver mix → destination. Everything the graph needs —
 * preset curves, dynamics settings, headphone offsets, spatial mix — is
 * decided here so it can be unit-tested.
 *
 * Honest limits: ANC / transparency on AirPods are controlled by iOS and
 * the earbuds themselves; no web API can switch them. The AirPods Pro
 * profile here only shapes EQ defaults, normalization and spatial audio.
 */

export const EQ_FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;
export const EQ_BANDS = EQ_FREQS.length;
export const EQ_MIN = -12;
export const EQ_MAX = 12;

export const clampGain = (n: number): number => {
  const v = Number.isFinite(n) ? n : 0;
  return Math.round(Math.max(EQ_MIN, Math.min(EQ_MAX, v)) * 10) / 10;
};

/** Coerce any input into exactly EQ_BANDS clamped gains. */
export function normalizeGains(input: readonly number[] | null | undefined): number[] {
  const out: number[] = [];
  for (let i = 0; i < EQ_BANDS; i++) out.push(clampGain(input?.[i] ?? 0));
  return out;
}

/**
 * Migrate the old 5-band EQ ([80, 250, 1k, 4k, 12k]) onto the 10-band
 * curve by log-frequency interpolation, so saved EQs survive the upgrade.
 */
export function migrateEq5(gains5: readonly number[]): number[] {
  const oldFreqs = [80, 250, 1000, 4000, 12000];
  const g = oldFreqs.map((_, i) => clampGain(gains5[i] ?? 0));
  return EQ_FREQS.map((f) => {
    if (f <= oldFreqs[0]) return g[0];
    if (f >= oldFreqs[oldFreqs.length - 1]) return g[g.length - 1];
    for (let i = 0; i < oldFreqs.length - 1; i++) {
      const a = oldFreqs[i], b = oldFreqs[i + 1];
      if (f >= a && f <= b) {
        const t = (Math.log(f) - Math.log(a)) / (Math.log(b) - Math.log(a));
        return clampGain(g[i] + (g[i + 1] - g[i]) * t);
      }
    }
    return 0;
  });
}

export type EqDynamics = {
  threshold: number; // dB
  knee: number; // dB
  ratio: number;
  attack: number; // s
  release: number; // s
  makeupDb: number; // applied as a plain gain after the compressor
};

export type EqPreset = {
  id: string;
  label: string;
  blurb: string;
  gains: number[];
  dynamics?: EqDynamics;
};

const P = (id: string, label: string, blurb: string, gains: number[], dynamics?: EqDynamics): EqPreset => ({
  id, label, blurb, gains: normalizeGains(gains), dynamics,
});

export const EQ_PRESETS: EqPreset[] = [
  P("flat", "Flat", "No change — the master as it was made.", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  P("bass", "Bass Boost", "Low-end lift for small speakers and quiet listening.", [5, 5, 4, 3, 1, 0, 0, 0, 0, 0]),
  P("vocal", "Vocal", "Presence bump so voices and hooks sit forward.", [-2, -1, 0, 1, 3, 4, 4, 3, 1, 0]),
  P("treble", "Treble", "Air and detail up top, low end trimmed.", [-3, -2, -1, 0, 0, 1, 3, 4, 5, 5]),
  P("phonk", "Phonk", "Cowbell presence, Memphis low-end, slight top grit.", [4, 4, 3, 1, 0, 2, 3, 3, 2, 1]),
  P("hardtechno", "Hard Techno", "Kick weight, industrial mids scooped, hats forward.", [5, 4, 2, 0, -2, 0, 2, 4, 4, 3]),
  P("lofi", "Lo-fi", "Rolled-off top, warm low-mids, gentle everything.", [3, 3, 2, 2, 1, 0, -2, -4, -6, -8]),
  P(
    "grammy",
    "Grammy Award Master",
    "A polished mastering chain: gentle tonal balance, low-end control, air — plus glue compression and a touch of makeup gain, the way a mastering engineer would finish a record.",
    [1.5, 1, 0.5, 0, 0.5, 1, 1.5, 2, 2.5, 3],
    { threshold: -18, knee: 18, ratio: 3, attack: 0.012, release: 0.24, makeupDb: 1.8 },
  ),
];

export const eqPreset = (id: string | null | undefined): EqPreset => EQ_PRESETS.find((p) => p.id === id) ?? EQ_PRESETS[0];

/** Gentle bus compression used when loudness normalization is on but the preset has no dynamics of its own. */
export const NORMALIZE_DYNAMICS: EqDynamics = { threshold: -14, knee: 24, ratio: 2, attack: 0.008, release: 0.3, makeupDb: 0 };

/** Dynamics the graph should run: preset glue wins, else normalization settings, else bypass (null). */
export function activeDynamics(presetId: string, loudnessNorm: boolean): EqDynamics | null {
  const preset = eqPreset(presetId);
  if (preset.dynamics) return preset.dynamics;
  return loudnessNorm ? NORMALIZE_DYNAMICS : null;
}

// ------------------------------------------------------------------ headphone profiles

export type HeadphoneProfileId = "auto" | "airpods-pro" | "bluetooth" | "wired" | "speaker";

export type HeadphoneProfile = {
  id: Exclude<HeadphoneProfileId, "auto">;
  label: string;
  blurb: string;
  /** small per-band offsets added on top of the chosen preset */
  offsets: number[];
  /** suggested starting point: spatial audio on */
  spatial: boolean;
  /** suggested starting point: loudness normalization on */
  normalize: boolean;
};

export const HEADPHONE_PROFILES: HeadphoneProfile[] = [
  {
    id: "airpods-pro",
    label: "AirPods Pro",
    blurb: "Tuned for AirPods Pro: a touch of sub and air to offset the earbuds' mid-forward stock tuning. ANC and transparency stay on the earbuds/iPhone — no app can switch them.",
    offsets: normalizeGains([1.5, 1, 0.5, 0, 0, 0.5, 1, 1.5, 2, 2]),
    spatial: true,
    normalize: true,
  },
  {
    id: "bluetooth",
    label: "Bluetooth headphones",
    blurb: "Generic Bluetooth buds and cans: gentle low lift and top air for codec softness.",
    offsets: normalizeGains([2, 1.5, 1, 0, 0, 0, 1, 1.5, 2, 2]),
    spatial: false,
    normalize: true,
  },
  {
    id: "wired",
    label: "Wired headphones",
    blurb: "Wired sets are usually the flattest — almost no correction, normalization off unless you want it.",
    offsets: normalizeGains([0.5, 0.5, 0, 0, 0, 0, 0, 0.5, 0.5, 0.5]),
    spatial: false,
    normalize: false,
  },
  {
    id: "speaker",
    label: "Phone / laptop speaker",
    blurb: "Small speakers can't make real bass — the curve trades sub for upper-bass punch and vocal clarity.",
    offsets: normalizeGains([-4, -2, 2, 3, 2, 2, 2, 1, 0, 0]),
    spatial: false,
    normalize: true,
  },
];

export const headphoneProfile = (id: string | null | undefined): HeadphoneProfile =>
  HEADPHONE_PROFILES.find((p) => p.id === id) ?? HEADPHONE_PROFILES[1];

/**
 * Suggest a concrete profile from detected audio inputs (see
 * microphone.ts classifyMicDevices). AirPods-named Bluetooth inputs get
 * the AirPods Pro profile; other Bluetooth gets the generic one; a
 * headset/wired label gets Wired. Returns null when nothing is known —
 * the caller then keeps the user's saved choice.
 */
export function suggestHeadphoneProfile(devices: readonly { kind: string; label: string }[]): HeadphoneProfile["id"] | null {
  let bluetooth = false;
  for (const d of devices) {
    const label = (d.label ?? "").toLowerCase();
    if (/airpods/.test(label)) return "airpods-pro";
    if (d.kind === "bluetooth" || /bluetooth|wireless|galaxy buds|pixel buds/.test(label)) bluetooth = true;
    if (d.kind === "headset" || /wired|headset|earphones/.test(label)) return "wired";
  }
  return bluetooth ? "bluetooth" : null;
}

/** The concrete profile in force: an explicit choice wins; "auto" follows the detected suggestion, else Bluetooth-generic. */
export function effectiveProfile(choice: HeadphoneProfileId, suggested: HeadphoneProfile["id"] | null): HeadphoneProfile {
  if (choice !== "auto") return headphoneProfile(choice);
  return headphoneProfile(suggested ?? "bluetooth");
}

/** Preset curve + headphone offsets = what the filters actually get. */
export function effectiveGains(presetGains: readonly number[], profile: HeadphoneProfile): number[] {
  const base = normalizeGains(presetGains);
  return base.map((g, i) => clampGain(g + (profile.offsets[i] ?? 0)));
}

// ------------------------------------------------------------------ spatial

/**
 * Spatial audio, web-style: a short generated stereo impulse through a
 * convolver, mixed low under the dry signal — a room/width feel, not
 * head-tracked spatial (the web has no access to AirPods head tracking).
 */
export const SPATIAL_WET = 0.22;
export const spatialImpulseSpec = () => ({ durationSec: 0.45, decay: 3.2, wet: SPATIAL_WET });

/** Build the stereo impulse buffer data (deterministic-ish noise decay) for a convolver. */
export function spatialImpulse(sampleRate: number, rand: () => number = Math.random): { left: Float32Array; right: Float32Array } {
  const { durationSec, decay } = spatialImpulseSpec();
  const len = Math.max(1, Math.floor(sampleRate * durationSec));
  const left = new Float32Array(len);
  const right = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / len;
    const env = Math.pow(1 - t, decay);
    left[i] = (rand() * 2 - 1) * env;
    right[i] = (rand() * 2 - 1) * env;
  }
  return { left, right };
}
