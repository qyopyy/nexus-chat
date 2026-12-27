/**
 * Voice-note effects (nightly 2026-12-27) — replaces the slate's
 * "voice scrub + speed" slot: VoicePlayer already scrubs and plays
 * at 1.5x/2x, so tonight's voice feature is effects on the way OUT.
 * Pick Deep, Chipmunk, Robot or Echo before sending and the note is
 * rendered through the effect offline (WebAudio) into the file that
 * actually gets sent — the label in the UI says exactly that.
 *
 * Pure parameter module — no imports — unit-testable. The renderer
 * in the component layer consumes these numbers verbatim.
 */

export type VoiceFxId = "none" | "deep" | "chipmunk" | "robot" | "echo";

export type VoiceFxDef = {
  id: VoiceFxId;
  label: string;
  blurb: string;
  /** Playback-rate resample factor (pitch and length change together, like tape). */
  rate: number;
  /** Optional band-pass centre (Hz) for the robot voice; null = no band-pass. */
  bandpassHz: number | null;
  /** Echo: delay seconds + feedback mix (0 = no echo). */
  delaySec: number;
  delayMix: number;
};

export const VOICE_FX: VoiceFxDef[] = [
  { id: "none", label: "Natural", blurb: "Your voice, untouched", rate: 1, bandpassHz: null, delaySec: 0, delayMix: 0 },
  { id: "deep", label: "Deep", blurb: "Pitched down, movie-trailer style", rate: 0.72, bandpassHz: null, delaySec: 0, delayMix: 0 },
  { id: "chipmunk", label: "Chipmunk", blurb: "Pitched up and squeaky", rate: 1.45, bandpassHz: null, delaySec: 0, delayMix: 0 },
  { id: "robot", label: "Robot", blurb: "Narrow band, metal edges", rate: 0.94, bandpassHz: 1100, delaySec: 0, delayMix: 0 },
  { id: "echo", label: "Echo", blurb: "A slap-back echo tail", rate: 1, bandpassHz: null, delaySec: 0.16, delayMix: 0.35 },
];

export function voiceFxDef(id: unknown): VoiceFxDef {
  return VOICE_FX.find((f) => f.id === id) ?? VOICE_FX[0];
}

/** Output duration after the rate change (seconds). */
export function fxDuration(srcSec: number, fx: VoiceFxDef): number {
  if (!Number.isFinite(srcSec) || srcSec <= 0) return 0;
  return Math.round((srcSec / fx.rate) * 100) / 100;
}

/** Whether rendering is needed at all (Natural passes the original file through). */
export function fxNeedsRender(id: unknown): boolean {
  return voiceFxDef(id).id !== "none";
}
