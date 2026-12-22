/**
 * Microphone profiles + vocal presets (1.43.0).
 *
 * Extends the 1.37.0 audio engine idea (audioEq.ts presets/profiles for
 * *playback*) to the *outgoing* voice chain: a vocal preset is a 10-band
 * EQ curve (same EQ_FREQS as audioEq) plus dynamics, an optional gate and
 * de-ess, tuned for a class of microphone.
 *
 * The headline preset — **Grammy Award Master** — is exclusive to the
 * Shure SM7B: it only unlocks when the active mic profile is the SM7B,
 * either auto-detected from the device label or picked by hand. Every
 * other preset is *tuned for* a mic but never locked.
 *
 * Pure logic only; `src/lib/voiceChain.ts` renders the resolved spec into
 * AudioNodes and `src/lib/call.ts` inserts it into the live mic chain.
 */

import { normalizeGains, type EqDynamics } from "./audioEq.ts";
import { specIsActive, voiceFxModel, type FxBand, type FxDynamics, type VoiceFxModel } from "./voiceFxModels.ts";

// ------------------------------------------------------------------ mic profiles

export type MicProfileId = "sm7b" | "sm58" | "blue-yeti" | "airpods" | "iphone" | "usb-condenser" | "headset";
export type MicProfileChoice = "auto" | MicProfileId;

export const MIC_PROFILES: { id: MicProfileId; label: string; blurb: string }[] = [
  { id: "sm7b", label: "Shure SM7B", blurb: "The broadcast dynamic. Unlocks the Grammy Award Master vocal preset." },
  { id: "sm58", label: "Shure SM58", blurb: "The live-stage dynamic — punchy mids, proximity warmth." },
  { id: "blue-yeti", label: "Blue Yeti", blurb: "USB condenser with a bright top and lots of room — tamed here." },
  { id: "airpods", label: "AirPods", blurb: "Call mics are thin and compressed — clarity first." },
  { id: "iphone", label: "iPhone mic", blurb: "Voice-memo style: present, a little nasal, very forward." },
  { id: "usb-condenser", label: "USB condenser", blurb: "Generic USB/studio condenser (AT2020, NT-USB, interfaces…)." },
  { id: "headset", label: "Gaming headset", blurb: "Boom mics sit close and hot — game-chat clarity." },
];

export const micProfileLabel = (id: MicProfileId | null | undefined): string =>
  MIC_PROFILES.find((p) => p.id === id)?.label ?? "Unknown mic";

/**
 * Guess the mic profile from a device label (getUserMedia track label /
 * enumerateDevices label). Order matters: SM7B before generic Shure/USB,
 * Yeti before generic USB.
 */
export function detectMicProfile(label: string | null | undefined): MicProfileId | null {
  const l = (label ?? "").toLowerCase();
  if (!l) return null;
  if (/sm7b|sm-7b|shure.*7b/.test(l)) return "sm7b";
  if (/sm58|sm-58|shure.*58/.test(l)) return "sm58";
  if (/yeti|blue.*usb/.test(l)) return "blue-yeti";
  if (/airpods/.test(l)) return "airpods";
  if (/iphone/.test(l)) return "iphone";
  if (/headset|g\d{3,}|arctis|hyperx|kraken|gaming/.test(l)) return "headset";
  if (/usb|condenser|at2020|nt-usb|scarlett|focusrite|interface|rode/.test(l)) return "usb-condenser";
  return null;
}

/** The profile in force: a manual choice wins; "auto" follows detection (may stay null = unknown). */
export function effectiveMicProfile(choice: MicProfileChoice | string | null | undefined, detected: MicProfileId | null): MicProfileId | null {
  if (choice && choice !== "auto") return choice as MicProfileId;
  return detected;
}

// ------------------------------------------------------------------ vocal presets

export type VocalPreset = {
  id: string;
  label: string;
  blurb: string;
  /** 10-band EQ on audioEq's EQ_FREQS, dB */
  gains: number[];
  dynamics?: EqDynamics;
  /** gate-style downward expansion threshold, dB — keeps room noise out between phrases */
  gateDb?: number;
  /** extra highshelf de-ess at ~9 kHz, dB */
  deessDb?: number;
  /** tuned for this mic (suggestion only) */
  forMic?: MicProfileId;
  /** hard lock: selectable only on this mic profile */
  requiresMic?: MicProfileId;
};

const V = (
  id: string,
  label: string,
  blurb: string,
  gains: number[],
  extra: Partial<Pick<VocalPreset, "dynamics" | "gateDb" | "deessDb" | "forMic" | "requiresMic">> = {},
): VocalPreset => ({ id, label, blurb, gains: normalizeGains(gains), ...extra });

export const VOCAL_PRESETS: VocalPreset[] = [
  V("natural", "Natural voice", "No preset EQ — just the Voice FX model (or nothing).", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  V(
    "grammy-vocal",
    "Grammy Award Master",
    "The full mastering-grade vocal chain — tonal balance, controlled lows, air, glue compression, a real gate and de-ess — voiced for the Shure SM7B. SM7B only.",
    [1, 1.5, 1, 0.5, 0, 1, 1.5, 2, 2.5, 3],
    {
      dynamics: { threshold: -19, knee: 16, ratio: 3, attack: 0.01, release: 0.24, makeupDb: 1.6 },
      gateDb: -44,
      deessDb: -3,
      requiresMic: "sm7b",
    },
  ),
  V(
    "sm7b-broadcast",
    "SM7B Broadcast",
    "Radio-ready SM7B: proximity warmth kept, presence pushed, firm level ride.",
    [2, 2, 1.5, 0.5, 0, 1, 2, 2.5, 1.5, 1],
    { dynamics: { threshold: -18, knee: 10, ratio: 4, attack: 0.004, release: 0.16, makeupDb: 2.2 }, gateDb: -40, deessDb: -2, forMic: "sm7b" },
  ),
  V(
    "sm58-live",
    "SM58 Live",
    "Stage dynamic voicing: feedback-shy top, mid punch, quick compression so shouts don't clip.",
    [1.5, 1.5, 1, 0.5, 1, 2, 2.5, 2, 0.5, -1],
    { dynamics: { threshold: -16, knee: 8, ratio: 5, attack: 0.002, release: 0.12, makeupDb: 2 }, gateDb: -38, forMic: "sm58" },
  ),
  V(
    "yeti-warm",
    "Blue Yeti Warm",
    "Tames the Yeti's bright, roomy edge: warmth in, harshness and room ring out.",
    [2, 2, 1.5, 1, 0.5, 0, -0.5, -1.5, -2.5, -3],
    { dynamics: { threshold: -21, knee: 14, ratio: 3, attack: 0.006, release: 0.2, makeupDb: 1.4 }, gateDb: -42, deessDb: -2, forMic: "blue-yeti" },
  ),
  V(
    "airpods-clear",
    "AirPods Call Clear",
    "Maximum intelligibility for earbud mics: thin lows cut, presence way forward.",
    [-4, -3, -1.5, 0, 1, 2.5, 3.5, 3.5, 2, 0.5],
    { dynamics: { threshold: -18, knee: 10, ratio: 4, attack: 0.003, release: 0.14, makeupDb: 2.4 }, gateDb: -36, forMic: "airpods" },
  ),
  V(
    "iphone-memo",
    "iPhone Voice Memo",
    "That demo-tape feel: forward mids, gentle top, light squash — ideas sound finished.",
    [-2, -1, 0, 1, 2, 2.5, 2, 1.5, 1, 0.5],
    { dynamics: { threshold: -20, knee: 12, ratio: 3.5, attack: 0.004, release: 0.16, makeupDb: 1.8 }, gateDb: -40, deessDb: -1.5, forMic: "iphone" },
  ),
  V(
    "usb-bright",
    "USB Condenser Bright",
    "Airy and detailed for USB condensers, with de-ess to keep the sparkle polite.",
    [0.5, 0.5, 0, 0, 0.5, 1.5, 2.5, 3.5, 4, 4],
    { dynamics: { threshold: -22, knee: 14, ratio: 2.5, attack: 0.006, release: 0.2, makeupDb: 1.2 }, gateDb: -44, deessDb: -3.5, forMic: "usb-condenser" },
  ),
  V(
    "headset-game",
    "Headset Game Chat",
    "Boom-mic discipline: plosive lows cut, callouts forward, fast gate for keyboard noise.",
    [-3, -2, -1, 0, 1, 2, 3, 2.5, 1.5, 0],
    { dynamics: { threshold: -17, knee: 8, ratio: 5, attack: 0.002, release: 0.11, makeupDb: 2.2 }, gateDb: -34, forMic: "headset" },
  ),
];

export const vocalPreset = (id: string | null | undefined): VocalPreset =>
  VOCAL_PRESETS.find((p) => p.id === id) ?? VOCAL_PRESETS[0]!;

export type PresetGate = { ok: boolean; reason: string | null };

/** SM7B gate: a `requiresMic` preset unlocks only on that exact active mic profile. */
export function canUseVocalPreset(preset: VocalPreset, activeMic: MicProfileId | null): PresetGate {
  if (!preset.requiresMic) return { ok: true, reason: null };
  if (activeMic === preset.requiresMic) return { ok: true, reason: null };
  return {
    ok: false,
    reason: `${micProfileLabel(preset.requiresMic)} only — connect an SM7B or pick it as your mic profile to unlock ${preset.label}.`,
  };
}

/** What actually renders: the requested preset, or Natural when it's locked on this mic. */
export function resolveActivePreset(requestedId: string | null | undefined, activeMic: MicProfileId | null): VocalPreset {
  const p = vocalPreset(requestedId);
  return canUseVocalPreset(p, activeMic).ok ? p : VOCAL_PRESETS[0]!;
}

// ------------------------------------------------------------------ resolved chain

export type VocalChainSpec = {
  /** anything audible beyond the plain chain */
  active: boolean;
  model: VoiceFxModel;
  preset: VocalPreset;
  /** preset 10-band EQ (audioEq EQ_FREQS) */
  eqGains: number[];
  /** model colour bands, after the preset EQ */
  bands: FxBand[];
  highpass?: number;
  lowpass?: number;
  /** preset dynamics win over the model's; null = no dynamics stage */
  dynamics: FxDynamics | null;
  gateDb: number | null;
  /** preset de-ess wins; else the model's; 0 = none */
  deessDb: number;
  pitchRatio: number;
  robot: boolean;
  echo?: { delaySec: number; feedback: number; wet: number };
  reverb?: { wet: number; durationSec: number; decay: number };
};

/**
 * Merge a Voice FX model + a vocal preset (+ the mic it runs on) into the
 * single chain the audio graph renders. A locked preset silently resolves
 * to Natural here — the UI shows the lock, the chain never lies.
 */
export function resolveVocalChain(modelId: string | null | undefined, presetId: string | null | undefined, activeMic: MicProfileId | null): VocalChainSpec {
  const model = voiceFxModel(modelId);
  const preset = resolveActivePreset(presetId, activeMic);
  const spec = model.spec;
  const dynamics: FxDynamics | null = preset.dynamics
    ? { ...preset.dynamics }
    : spec.dynamics
      ? { ...spec.dynamics }
      : null;
  const deessDb = preset.deessDb ?? spec.deessDb ?? 0;
  const eqActive = preset.gains.some((g) => g !== 0);
  return {
    active: specIsActive(spec) || eqActive || !!dynamics || preset.gateDb !== undefined || deessDb !== 0,
    model,
    preset,
    eqGains: [...preset.gains],
    bands: spec.bands,
    highpass: spec.highpass,
    lowpass: spec.lowpass,
    dynamics,
    gateDb: preset.gateDb ?? null,
    deessDb,
    pitchRatio: spec.pitchRatio,
    robot: !!spec.robot,
    echo: spec.echo,
    reverb: spec.reverb,
  };
}

/**
 * Ordered stages of the merged chain, input → output. voiceChain.ts wires
 * nodes in exactly this order; tests pin the routing invariants.
 */
export function describeVocalGraph(spec: VocalChainSpec): string[] {
  const out: string[] = ["source"];
  if (spec.highpass !== undefined) out.push("highpass");
  if (spec.lowpass !== undefined) out.push("lowpass");
  if (spec.eqGains.some((g) => g !== 0)) out.push("preset-eq");
  for (let i = 0; i < spec.bands.length; i++) out.push("band");
  if (spec.gateDb !== null) out.push("gate");
  if (spec.dynamics) out.push("dynamics");
  if (spec.deessDb !== 0) out.push("deess");
  if (spec.pitchRatio !== 1 || spec.robot) out.push("pitch");
  if (spec.echo) out.push("echo");
  if (spec.reverb) out.push("reverb");
  out.push("destination");
  return out;
}
