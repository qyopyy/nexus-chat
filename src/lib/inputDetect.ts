/**
 * Input detection, extended (1.44.0).
 *
 * microphone.ts (1.35.0) classifies inputs as default / bluetooth /
 * usb / headset / built-in from the device label. This module builds
 * on it for the pro call/settings surfaces:
 *
 *  - audio interfaces (Scarlett, GoXLR, Apollo…) get their own kind —
 *    they matter for music calls and were previously lumped into USB
 *  - brand + model detection (Shure SM7B/SM58, Blue Yeti, AirPods,
 *    Focusrite Scarlett, GoXLR, Rode, Elgato Wave…) for display
 *  - track info formatting ("48 kHz · stereo") from getSettings()
 *  - a pure silence tracker: the selected mic producing ~no signal
 *    for a while while unmuted means a dead/disconnected input
 *  - fallback picking when the selected device disappears, and a
 *    remembered "last good" device id per browser
 *
 * Everything here is pure (storage is injectable) and label-based:
 * browsers only expose labels after a mic permission grant, and iOS
 * never exposes the output route — the honest limits from 1.35.0
 * still apply.
 */

import { classifyMicKind, preferredMicDevice, type MicDevice, type MicKind } from "./microphone.ts";

export type InputKind = MicKind | "interface";

const INTERFACE_RE = /scarlett|focusrite|goxlr|go xlr|audio interface|presonus|pre sonus|\bmotu\b|apollo|audient|steinberg|ur22|ur44|komplete audio|ssl 2|behringer u|umc\d|claret|id4|id14|volt \d/;

export function detectInputKind(label: string | null | undefined, deviceId: string | null | undefined): InputKind {
  const l = (label ?? "").toLowerCase();
  if (deviceId !== "default" && INTERFACE_RE.test(l)) return "interface";
  return classifyMicKind(label, deviceId);
}

export const INPUT_KIND_LABELS: Record<InputKind, string> = {
  default: "System default",
  bluetooth: "Bluetooth",
  usb: "USB",
  headset: "Headset",
  builtin: "Built-in",
  interface: "Audio interface",
  unknown: "Microphone",
};

export type InputBrand = { brand: string; model: string };

const BRAND_PATTERNS: { re: RegExp; brand: string; model: string }[] = [
  { re: /sm7b|sm-7b|shure.*\b7b\b/, brand: "Shure", model: "SM7B" },
  { re: /sm58|sm-58/, brand: "Shure", model: "SM58" },
  { re: /shure/, brand: "Shure", model: "Microphone" },
  { re: /yeti/, brand: "Blue", model: "Yeti" },
  { re: /blue microphones|blue usb/, brand: "Blue", model: "Microphone" },
  { re: /airpods pro/, brand: "Apple", model: "AirPods Pro" },
  { re: /airpods max/, brand: "Apple", model: "AirPods Max" },
  { re: /airpods/, brand: "Apple", model: "AirPods" },
  { re: /scarlett/, brand: "Focusrite", model: "Scarlett" },
  { re: /focusrite|claret/, brand: "Focusrite", model: "Interface" },
  { re: /goxlr|go xlr/, brand: "TC Helicon", model: "GoXLR" },
  { re: /røde|rode|nt-usb|podmic|nt1/, brand: "Rode", model: "Microphone" },
  { re: /elgato|wave[: ]?[13x]|wave mic/, brand: "Elgato", model: "Wave" },
  { re: /hyperx|quadcast/, brand: "HyperX", model: "QuadCast" },
  { re: /apollo|universal audio/, brand: "Universal Audio", model: "Apollo" },
  { re: /presonus|pre sonus/, brand: "PreSonus", model: "Interface" },
  { re: /\bmotu\b/, brand: "MOTU", model: "Interface" },
  { re: /audient/, brand: "Audient", model: "Interface" },
  { re: /jabra/, brand: "Jabra", model: "Headset" },
  { re: /galaxy buds/, brand: "Samsung", model: "Galaxy Buds" },
  { re: /pixel buds/, brand: "Google", model: "Pixel Buds" },
  { re: /logitech|blue yeti/, brand: "Logitech", model: "Microphone" },
];

/** Brand + model from a device label, or null when nothing is recognised. */
export function detectInputBrand(label: string | null | undefined): InputBrand | null {
  const l = (label ?? "").toLowerCase();
  if (!l) return null;
  for (const p of BRAND_PATTERNS) if (p.re.test(l)) return { brand: p.brand, model: p.model };
  return null;
}

export type InputDescription = {
  kind: InputKind;
  kindLabel: string;
  brand: string | null;
  model: string | null;
  /** "Shure SM7B" style short title when a model is known, else null. */
  title: string | null;
};

export function describeInput(label: string | null | undefined, deviceId: string | null | undefined): InputDescription {
  const kind = detectInputKind(label, deviceId);
  const b = detectInputBrand(label);
  return {
    kind,
    kindLabel: INPUT_KIND_LABELS[kind],
    brand: b?.brand ?? null,
    model: b?.model ?? null,
    title: b ? `${b.brand} ${b.model}` : null,
  };
}

/** "48 kHz · stereo" from a live track's getSettings(); null when nothing is known. */
export function formatTrackInfo(settings: { sampleRate?: number; channelCount?: number } | null | undefined): string | null {
  if (!settings) return null;
  const parts: string[] = [];
  if (settings.sampleRate && settings.sampleRate > 0) {
    const khz = settings.sampleRate / 1000;
    parts.push(`${Number.isInteger(khz) ? khz : khz.toFixed(1)} kHz`);
  }
  if (settings.channelCount === 1) parts.push("mono");
  else if (settings.channelCount === 2) parts.push("stereo");
  else if (settings.channelCount && settings.channelCount > 2) parts.push(`${settings.channelCount} ch`);
  return parts.length ? parts.join(" · ") : null;
}

// ------------------------------------------------------------------ silence

export type SilenceState = { silentSince: number | null; warned: boolean; recovered: boolean };

export const SILENCE_RMS = 0.0009;
export const SILENCE_AFTER_MS = 15_000;

const FRESH_SILENCE: SilenceState = { silentSince: null, warned: false, recovered: false };

/**
 * Track a mic that should be live but produces (almost) no signal.
 * `active` is false whenever silence is expected (muted, deafened,
 * push-to-talk idle, not in a call) — those reset the tracker. Once
 * warned, it stays warned until real signal returns. `recovered`
 * records that the one automatic recovery attempt for this silence
 * episode has been spent (see silenceRecoveryDue).
 */
export function nextSilenceState(
  state: SilenceState,
  level: number,
  now: number,
  opts: { active: boolean; threshold?: number; afterMs?: number },
): SilenceState {
  if (!opts.active) return state.silentSince === null && !state.warned && !state.recovered ? state : FRESH_SILENCE;
  const threshold = opts.threshold ?? SILENCE_RMS;
  if (level >= threshold) return state.silentSince === null && !state.warned && !state.recovered ? state : FRESH_SILENCE;
  if (state.silentSince === null) return { silentSince: now, warned: false, recovered: state.recovered };
  const warned = state.warned || now - state.silentSince >= (opts.afterMs ?? SILENCE_AFTER_MS);
  return warned === state.warned ? state : { silentSince: state.silentSince, warned, recovered: state.recovered };
}

/**
 * Watchdog recovery (1.61.0): the mic has been silent long enough to
 * warn and no recovery has been attempted yet for this episode — the
 * caller should re-acquire the microphone once (default input). One
 * attempt per episode, so a genuinely silent room never loops.
 */
export function silenceRecoveryDue(state: SilenceState): boolean {
  return state.warned && !state.recovered;
}

/** Mark the recovery attempt as spent, whatever its outcome. */
export function silenceRecoveryDone(state: SilenceState): SilenceState {
  return state.recovered ? state : { ...state, recovered: true };
}

// ------------------------------------------------------------------ fallback

/**
 * When the selected device disappears, the input to fall back to:
 * the system-default route when listed, else the first remaining
 * device. The gone device itself is never returned.
 */
export function pickFallbackInput(devices: readonly MicDevice[], goneDeviceId: string | null | undefined): MicDevice | null {
  const rest = devices.filter((d) => d.deviceId !== goneDeviceId);
  return preferredMicDevice(rest);
}

// ------------------------------------------------------------------ last good device

export const LAST_GOOD_MIC_KEY = "nexus.lastGoodMic";

type StorageLike = { getItem(k: string): string | null; setItem(k: string, v: string): void };

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

/** Remember the concrete device id that most recently delivered a live mic. "default" is a route, not a device — never stored. */
export function rememberLastGoodMic(deviceId: string | null | undefined, storage: StorageLike | null = defaultStorage()): void {
  if (!deviceId || deviceId === "default" || !storage) return;
  try {
    storage.setItem(LAST_GOOD_MIC_KEY, deviceId);
  } catch {
    /* private mode */
  }
}

export function lastGoodMicId(storage: StorageLike | null = defaultStorage()): string | null {
  if (!storage) return null;
  try {
    const v = storage.getItem(LAST_GOOD_MIC_KEY);
    return v && v !== "default" ? v : null;
  } catch {
    return null;
  }
}
