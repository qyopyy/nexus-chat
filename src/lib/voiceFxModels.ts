/**
 * Voice FX models (1.43.0) — full processing models for voice calls, as
 * opposed to the older voice-changer presets in voiceChanger.ts (which are
 * pitch/robot novelties plus zip-pack models for the Voice Changer app).
 *
 * A model is a pure *spec*: band-limit filters, colour EQ bands, dynamics,
 * de-ess, pitch/robot (rendered by the existing nexus-voice-fx worklet),
 * echo and generated-impulse reverb. `src/lib/voiceChain.ts` turns a spec
 * into real AudioNodes; everything here is data + decisions so the graph
 * routing and the per-device memory can be unit-tested.
 *
 * Default is OFF ("Natural") — one tap enables a model. The choice is
 * remembered per input device: your SM7B can live on Podcast Warm while
 * your AirPods stay Natural.
 */

// Guarded localStorage helpers (kept local so this module stays loadable
// in the node test runner, like the other tested pure libs).
function loadMap(key: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveMap(key: string, value: Record<string, string>) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

export type FxBand = {
  freq: number;
  type: "peaking" | "lowshelf" | "highshelf";
  gain: number; // dB
  q: number;
};

export type FxDynamics = {
  threshold: number; // dB
  knee: number; // dB
  ratio: number;
  attack: number; // s
  release: number; // s
  makeupDb: number;
};

export type VoiceFxModelSpec = {
  highpass?: number; // Hz
  lowpass?: number; // Hz
  bands: FxBand[];
  dynamics?: FxDynamics;
  /** highshelf cut at ~9 kHz, dB (negative tames sibilance) */
  deessDb?: number;
  /** playback-rate ratio for the pitch worklet (1 = no shift) */
  pitchRatio: number;
  robot?: boolean;
  echo?: { delaySec: number; feedback: number; wet: number };
  reverb?: { wet: number; durationSec: number; decay: number };
};

export type VoiceFxModel = {
  id: string;
  label: string;
  blurb: string;
  spec: VoiceFxModelSpec;
};

const D = (threshold: number, knee: number, ratio: number, attack: number, release: number, makeupDb: number): FxDynamics => ({
  threshold, knee, ratio, attack, release, makeupDb,
});
const B = (freq: number, gain: number, type: FxBand["type"] = "peaking", q = 0.9): FxBand => ({ freq, type, gain, q });

export const VOICE_FX_MODELS: VoiceFxModel[] = [
  {
    id: "off",
    label: "Natural (off)",
    blurb: "No model — your mic exactly as the normal Nexus voice chain hears it.",
    spec: { bands: [], pitchRatio: 1 },
  },
  {
    id: "studio-clean",
    label: "Studio Clean",
    blurb: "Gentle polish: rumble cut, a touch of presence, light glue compression. The safe default for music talk.",
    spec: {
      highpass: 70,
      bands: [B(3200, 1.5), B(9000, 1, "highshelf")],
      dynamics: D(-24, 12, 2.5, 0.004, 0.18, 1),
      deessDb: -2,
      pitchRatio: 1,
    },
  },
  {
    id: "radio-broadcast",
    label: "Radio / Broadcast",
    blurb: "Big announcer energy: warm lows, forward presence, firm broadcast compression.",
    spec: {
      highpass: 100,
      lowpass: 12000,
      bands: [B(200, 2, "lowshelf"), B(3000, 3), B(6000, 1.5)],
      dynamics: D(-18, 8, 4, 0.003, 0.15, 2.5),
      deessDb: -3,
      pitchRatio: 1,
    },
  },
  {
    id: "deep-bass",
    label: "Deep / Bass Boost",
    blurb: "Pitch dropped a few semitones with low-end weight — trailer-voice territory, kept intelligible.",
    spec: {
      highpass: 55,
      bands: [B(120, 6, "lowshelf"), B(250, 2), B(3000, -1)],
      dynamics: D(-22, 10, 3, 0.005, 0.2, 1.5),
      pitchRatio: 0.84,
    },
  },
  {
    id: "bright-pop",
    label: "Bright Pop",
    blurb: "Slight pitch lift, top-end sparkle and snappy compression — cuts through a busy call.",
    spec: {
      highpass: 80,
      bands: [B(6000, 3), B(10000, 4, "highshelf")],
      dynamics: D(-20, 10, 3, 0.003, 0.14, 2),
      deessDb: -2,
      pitchRatio: 1.04,
    },
  },
  {
    id: "lofi-phone",
    label: "Lo-Fi Phone",
    blurb: "Band-limited like an old handset: 400 Hz–3.2 kHz, mid bump, hard squash.",
    spec: {
      highpass: 400,
      lowpass: 3200,
      bands: [B(1000, 2.5, "peaking", 0.7)],
      dynamics: D(-16, 6, 6, 0.002, 0.1, 2),
      pitchRatio: 1,
    },
  },
  {
    id: "echo-room",
    label: "Echo Room",
    blurb: "A slap echo plus a short room reverb — bathroom-choir acoustics on demand.",
    spec: {
      highpass: 70,
      bands: [B(2500, 1)],
      dynamics: D(-24, 12, 2, 0.004, 0.18, 0.5),
      pitchRatio: 1,
      echo: { delaySec: 0.16, feedback: 0.3, wet: 0.18 },
      reverb: { wet: 0.22, durationSec: 0.7, decay: 2.6 },
    },
  },
  {
    id: "robot",
    label: "Robot",
    blurb: "Metallic ring-modulated machine voice through the FX worklet.",
    spec: {
      highpass: 90,
      lowpass: 9000,
      bands: [B(900, -4, "peaking", 1.4), B(2400, 2)],
      dynamics: D(-20, 8, 3, 0.003, 0.12, 1.5),
      pitchRatio: 1,
      robot: true,
    },
  },
  {
    id: "chipmunk-lite",
    label: "Chipmunk Lite",
    blurb: "A gentler pitch-up than the classic Chipmunk — playful, still understandable.",
    spec: {
      highpass: 90,
      bands: [B(4200, 3), B(9000, 1.5, "highshelf")],
      dynamics: D(-22, 10, 2.5, 0.004, 0.16, 1),
      pitchRatio: 1.25,
    },
  },
  {
    id: "arena-reverb",
    label: "Arena / Reverb",
    blurb: "Stadium announcement: long reverb tail, dotted echo, extra air.",
    spec: {
      highpass: 70,
      bands: [B(8000, 2, "highshelf")],
      dynamics: D(-22, 12, 2.5, 0.005, 0.2, 1),
      pitchRatio: 1,
      echo: { delaySec: 0.28, feedback: 0.35, wet: 0.2 },
      reverb: { wet: 0.42, durationSec: 2.4, decay: 3.4 },
    },
  },
  {
    id: "podcast-warm",
    label: "Podcast Warm",
    blurb: "Close-mic warmth: low-shelf body, soft presence, smooth level ride and de-ess.",
    spec: {
      highpass: 60,
      bands: [B(180, 3, "lowshelf"), B(400, 1), B(3000, 1.5)],
      dynamics: D(-22, 14, 3, 0.004, 0.22, 1.8),
      deessDb: -2.5,
      pitchRatio: 1,
    },
  },
];

export type VoiceFxModelId = (typeof VOICE_FX_MODELS)[number]["id"] | string;

export const voiceFxModel = (id: string | null | undefined): VoiceFxModel =>
  VOICE_FX_MODELS.find((m) => m.id === id) ?? VOICE_FX_MODELS[0]!;

export const isFxModelId = (id: string | null | undefined): boolean => VOICE_FX_MODELS.some((m) => m.id === id);

/** True when the spec actually changes the sound (anything but Natural). */
export function specIsActive(spec: VoiceFxModelSpec): boolean {
  return (
    spec.pitchRatio !== 1 ||
    !!spec.robot ||
    spec.bands.some((b) => b.gain !== 0) ||
    !!spec.dynamics ||
    !!spec.echo ||
    !!spec.reverb ||
    spec.highpass !== undefined ||
    spec.lowpass !== undefined ||
    (spec.deessDb ?? 0) !== 0
  );
}

/**
 * Ordered graph stages for a model spec, input → output. The chain builder
 * (voiceChain.ts) wires nodes in exactly this order; tests pin the routing
 * invariants (band-limit early, pitch before time effects, reverb last).
 */
export function describeModelGraph(spec: VoiceFxModelSpec): string[] {
  const out: string[] = ["source"];
  if (spec.highpass !== undefined) out.push("highpass");
  if (spec.lowpass !== undefined) out.push("lowpass");
  for (let i = 0; i < spec.bands.length; i++) out.push("band");
  if (spec.dynamics) out.push("dynamics");
  if ((spec.deessDb ?? 0) !== 0) out.push("deess");
  if (spec.pitchRatio !== 1 || spec.robot) out.push("pitch");
  if (spec.echo) out.push("echo");
  if (spec.reverb) out.push("reverb");
  out.push("destination");
  return out;
}

// ------------------------------------------------------------------ per-device memory

const FX_DEVICE_KEY = "nexus.voiceFxByDevice";

/** The whole per-device map (deviceId → model id), cleaned of unknown ids. */
export function cleanDeviceFxMap(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "string" && isFxModelId(v)) out[k] = v;
  }
  return out;
}

export function loadDeviceFxMap(): Record<string, string> {
  return cleanDeviceFxMap(loadMap(FX_DEVICE_KEY));
}

/** Model remembered for this input device, or null when none was chosen for it. */
export function fxModelForDevice(deviceId: string | null | undefined, map: Record<string, string> = loadDeviceFxMap()): string | null {
  if (!deviceId) return null;
  const id = map[deviceId];
  return id && isFxModelId(id) ? id : null;
}

export function rememberFxForDevice(deviceId: string | null | undefined, modelId: string): Record<string, string> {
  const map = loadDeviceFxMap();
  if (deviceId && isFxModelId(modelId)) {
    map[deviceId] = modelId;
    saveMap(FX_DEVICE_KEY, map);
  }
  return map;
}
