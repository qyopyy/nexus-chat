// 999 Studio — sound catalog (2.0): synth patches, drum kits, effect-rack
// presets and mastering presets.
//
// Pure data, no Web Audio — dawEngine.ts turns these recipes into sound,
// and the unit tests check the catalog is well-formed. Every sound is an
// original recipe: oscillators, FM pairs, filters and envelopes for the
// synths; tuned oscillator + noise designs for the drums (rendered once
// into buffers by the engine). No sample files, no third-party packs.

import { type DawFx, type DrumId, defaultFx } from "./daw.ts";

// ---------------------------------------------------------------------------
// Synth patches

export type Wave = "sine" | "triangle" | "sawtooth" | "square" | "noise";

export interface OscDef {
  wave: Wave;
  /** frequency multiplier of the played note (default 1) */
  ratio?: number;
  /** cents */
  detune?: number;
  gain: number;
  /** two-operator FM: a sine modulator at `ratio`× this oscillator, index decaying over `decay` seconds */
  fm?: { ratio: number; index: number; decay: number };
}

export type PatchCategory = "Keys" | "Pluck" | "Lead" | "Pad" | "Bass" | "Brass & Wind";
export const PATCH_CATEGORIES: PatchCategory[] = ["Keys", "Pluck", "Lead", "Pad", "Bass", "Brass & Wind"];

export interface SynthPatch {
  id: string;
  name: string;
  category: PatchCategory;
  oscs: OscDef[];
  filter: {
    type: "lowpass" | "bandpass" | "highpass";
    /** cutoff in Hz for middle C */
    freq: number;
    q: number;
    /** 0..1 how much the cutoff follows the played pitch */
    track: number;
    /** envelope sweep in octaves above `freq` */
    env: number;
  };
  /** filter envelope: attack / decay seconds, sustain 0..1 of the sweep */
  fenv: { a: number; d: number; s: number };
  /** amp envelope seconds; s = sustain level 0..1 */
  amp: { a: number; d: number; s: number; r: number };
  /** pitch drop into the note: starts `semis` above and lands in `time` seconds */
  pitchEnv?: { semis: number; time: number };
  vibrato?: { rate: number; cents: number; delay: number };
  /** per-voice saturation 0..1 */
  drive?: number;
  gain: number;
  /** on-screen keyboard octave shift this patch opens with (basses sit lower) */
  octave?: number;
}

export const SYNTH_PATCHES: SynthPatch[] = [
  // ---- Keys
  {
    id: "studio-piano",
    name: "Studio Piano",
    category: "Keys",
    oscs: [
      { wave: "sine", gain: 0.62, fm: { ratio: 1, index: 1.5, decay: 0.32 } },
      { wave: "sine", ratio: 2, detune: 3, gain: 0.16, fm: { ratio: 2, index: 0.6, decay: 0.12 } },
      { wave: "triangle", detune: -4, gain: 0.2 },
    ],
    filter: { type: "lowpass", freq: 2600, q: 0.5, track: 0.55, env: 1.6 },
    fenv: { a: 0.001, d: 0.55, s: 0.1 },
    amp: { a: 0.002, d: 1.9, s: 0.08, r: 0.32 },
    gain: 0.22,
  },
  {
    id: "dusty-ep",
    name: "Dusty EP",
    category: "Keys",
    oscs: [
      { wave: "sine", gain: 0.6, fm: { ratio: 1, index: 0.85, decay: 0.7 } },
      { wave: "sine", detune: 6, gain: 0.3, fm: { ratio: 14, index: 0.4, decay: 0.07 } },
    ],
    filter: { type: "lowpass", freq: 2300, q: 0.4, track: 0.5, env: 0.8 },
    fenv: { a: 0.001, d: 0.5, s: 0.2 },
    amp: { a: 0.004, d: 2.2, s: 0.22, r: 0.38 },
    gain: 0.2,
  },
  {
    id: "glass-keys",
    name: "Glass Keys",
    category: "Keys",
    oscs: [
      { wave: "sine", gain: 0.6 },
      { wave: "triangle", ratio: 2, detune: 4, gain: 0.22 },
      { wave: "sine", ratio: 4, detune: -3, gain: 0.07 },
    ],
    filter: { type: "lowpass", freq: 4200, q: 0.5, track: 0.4, env: 0.6 },
    fenv: { a: 0.001, d: 0.4, s: 0.3 },
    amp: { a: 0.004, d: 1.4, s: 0.3, r: 0.5 },
    gain: 0.28,
  },
  {
    id: "crystal-bells",
    name: "Crystal Bells",
    category: "Keys",
    oscs: [
      { wave: "sine", gain: 0.5, fm: { ratio: 3.5, index: 2.2, decay: 1.1 } },
      { wave: "sine", ratio: 2, gain: 0.12, fm: { ratio: 7.1, index: 1.1, decay: 0.3 } },
    ],
    filter: { type: "lowpass", freq: 7000, q: 0.3, track: 0.3, env: 0 },
    fenv: { a: 0.001, d: 0.3, s: 1 },
    amp: { a: 0.002, d: 2.6, s: 0, r: 1.4 },
    gain: 0.31,
  },
  {
    id: "drawbar-organ",
    name: "Drawbar Organ",
    category: "Keys",
    oscs: [
      { wave: "sine", ratio: 0.5, gain: 0.42 },
      { wave: "sine", gain: 0.5 },
      { wave: "sine", ratio: 2, gain: 0.3 },
      { wave: "sine", ratio: 3, gain: 0.16 },
      { wave: "sine", ratio: 4, gain: 0.09 },
    ],
    filter: { type: "lowpass", freq: 5200, q: 0.3, track: 0.2, env: 0 },
    fenv: { a: 0.001, d: 0.2, s: 1 },
    amp: { a: 0.006, d: 0.1, s: 1, r: 0.07 },
    vibrato: { rate: 6.2, cents: 5, delay: 0 },
    gain: 0.1,
  },
  {
    id: "music-box",
    name: "Music Box",
    category: "Keys",
    oscs: [
      { wave: "sine", gain: 0.55, fm: { ratio: 5, index: 0.9, decay: 0.14 } },
      { wave: "sine", ratio: 4, gain: 0.12 },
    ],
    filter: { type: "lowpass", freq: 6500, q: 0.3, track: 0.3, env: 0 },
    fenv: { a: 0.001, d: 0.2, s: 1 },
    amp: { a: 0.001, d: 1.1, s: 0, r: 0.7 },
    gain: 0.35,
    octave: 1,
  },
  // ---- Pluck
  {
    id: "chrome-pluck",
    name: "Chrome Pluck",
    category: "Pluck",
    oscs: [
      { wave: "square", gain: 0.42 },
      { wave: "square", detune: 9, gain: 0.26 },
    ],
    filter: { type: "lowpass", freq: 1700, q: 0.8, track: 0.5, env: 1.6 },
    fenv: { a: 0.001, d: 0.16, s: 0.15 },
    amp: { a: 0.003, d: 0.5, s: 0.18, r: 0.3 },
    gain: 0.36,
  },
  {
    id: "night-pluck",
    name: "Night Pluck",
    category: "Pluck",
    oscs: [
      { wave: "sawtooth", gain: 0.42 },
      { wave: "sawtooth", detune: 12, gain: 0.3 },
      { wave: "sine", ratio: 0.5, gain: 0.2 },
    ],
    filter: { type: "lowpass", freq: 700, q: 1.6, track: 0.6, env: 3.2 },
    fenv: { a: 0.001, d: 0.19, s: 0.05 },
    amp: { a: 0.002, d: 0.42, s: 0, r: 0.28 },
    gain: 0.44,
  },
  {
    id: "nylon-pluck",
    name: "Nylon Pluck",
    category: "Pluck",
    oscs: [
      { wave: "triangle", gain: 0.6 },
      { wave: "sine", ratio: 2, gain: 0.16 },
      { wave: "sawtooth", detune: -5, gain: 0.1 },
    ],
    filter: { type: "lowpass", freq: 1500, q: 0.7, track: 0.6, env: 2.2 },
    fenv: { a: 0.001, d: 0.11, s: 0.1 },
    amp: { a: 0.002, d: 0.75, s: 0, r: 0.35 },
    gain: 0.35,
  },
  {
    id: "bright-mallet",
    name: "Bright Mallet",
    category: "Pluck",
    oscs: [
      { wave: "sine", gain: 0.6, fm: { ratio: 4, index: 1.3, decay: 0.06 } },
      { wave: "sine", ratio: 3, gain: 0.08 },
    ],
    filter: { type: "lowpass", freq: 5200, q: 0.3, track: 0.4, env: 0 },
    fenv: { a: 0.001, d: 0.2, s: 1 },
    amp: { a: 0.001, d: 0.6, s: 0, r: 0.4 },
    gain: 0.43,
  },
  // ---- Lead
  {
    id: "razor-lead",
    name: "Razor Lead",
    category: "Lead",
    oscs: [
      { wave: "sawtooth", detune: -8, gain: 0.4 },
      { wave: "sawtooth", detune: 8, gain: 0.4 },
    ],
    filter: { type: "lowpass", freq: 2200, q: 1.2, track: 0.6, env: 1 },
    fenv: { a: 0.004, d: 0.3, s: 0.5 },
    amp: { a: 0.006, d: 0.2, s: 0.82, r: 0.16 },
    vibrato: { rate: 5.6, cents: 13, delay: 0.25 },
    gain: 0.19,
  },
  {
    id: "arcade-lead",
    name: "Arcade Lead",
    category: "Lead",
    oscs: [
      { wave: "square", gain: 0.44 },
      { wave: "square", ratio: 0.5, gain: 0.22 },
    ],
    filter: { type: "lowpass", freq: 3000, q: 0.6, track: 0.5, env: 0.4 },
    fenv: { a: 0.001, d: 0.2, s: 0.6 },
    amp: { a: 0.003, d: 0.1, s: 0.85, r: 0.1 },
    gain: 0.24,
  },
  {
    id: "ghost-whistle",
    name: "Ghost Whistle",
    category: "Lead",
    oscs: [
      { wave: "sine", gain: 0.62 },
      { wave: "triangle", ratio: 2, gain: 0.08 },
      { wave: "noise", gain: 0.035 },
    ],
    filter: { type: "lowpass", freq: 4800, q: 0.4, track: 0.5, env: 0 },
    fenv: { a: 0.001, d: 0.2, s: 1 },
    amp: { a: 0.035, d: 0.2, s: 0.9, r: 0.22 },
    vibrato: { rate: 5.1, cents: 20, delay: 0.14 },
    gain: 0.3,
    octave: 1,
  },
  {
    id: "super-saw",
    name: "Super Saw",
    category: "Lead",
    oscs: [
      { wave: "sawtooth", detune: -19, gain: 0.2 },
      { wave: "sawtooth", detune: -9, gain: 0.24 },
      { wave: "sawtooth", gain: 0.28 },
      { wave: "sawtooth", detune: 9, gain: 0.24 },
      { wave: "sawtooth", detune: 19, gain: 0.2 },
    ],
    filter: { type: "lowpass", freq: 3200, q: 0.5, track: 0.5, env: 0.8 },
    fenv: { a: 0.01, d: 0.4, s: 0.6 },
    amp: { a: 0.012, d: 0.3, s: 0.85, r: 0.32 },
    gain: 0.18,
  },
  // ---- Pad
  {
    id: "satin-pad",
    name: "Satin Pad",
    category: "Pad",
    oscs: [
      { wave: "sawtooth", detune: -7, gain: 0.36 },
      { wave: "sawtooth", detune: 7, gain: 0.36 },
      { wave: "sine", ratio: 0.5, gain: 0.18 },
    ],
    filter: { type: "lowpass", freq: 1000, q: 0.6, track: 0.4, env: 0.9 },
    fenv: { a: 0.5, d: 1.2, s: 0.6 },
    amp: { a: 0.2, d: 0.6, s: 0.85, r: 0.9 },
    gain: 0.17,
  },
  {
    id: "dark-choir",
    name: "Dark Choir",
    category: "Pad",
    oscs: [
      { wave: "sawtooth", detune: -6, gain: 0.4 },
      { wave: "sawtooth", detune: 6, gain: 0.4 },
      { wave: "noise", gain: 0.05 },
    ],
    filter: { type: "bandpass", freq: 760, q: 1.7, track: 0.25, env: 0.5 },
    fenv: { a: 0.4, d: 1, s: 0.7 },
    amp: { a: 0.32, d: 0.6, s: 0.85, r: 1.2 },
    vibrato: { rate: 4.6, cents: 7, delay: 0.5 },
    gain: 0.29,
  },
  {
    id: "warm-strings",
    name: "Warm Strings",
    category: "Pad",
    oscs: [
      { wave: "sawtooth", detune: -11, gain: 0.3 },
      { wave: "sawtooth", gain: 0.32 },
      { wave: "sawtooth", detune: 11, gain: 0.3 },
    ],
    filter: { type: "lowpass", freq: 1500, q: 0.5, track: 0.5, env: 0.6 },
    fenv: { a: 0.25, d: 0.8, s: 0.7 },
    amp: { a: 0.2, d: 0.5, s: 0.88, r: 0.7 },
    vibrato: { rate: 5.2, cents: 6, delay: 0.4 },
    gain: 0.15,
  },
  {
    id: "halo-pad",
    name: "Halo Pad",
    category: "Pad",
    oscs: [
      { wave: "sine", gain: 0.5 },
      { wave: "sine", ratio: 2, detune: 5, gain: 0.2 },
      { wave: "triangle", detune: 8, gain: 0.24 },
      { wave: "noise", gain: 0.025 },
    ],
    filter: { type: "lowpass", freq: 2200, q: 0.4, track: 0.4, env: 0.5 },
    fenv: { a: 0.6, d: 1.5, s: 0.7 },
    amp: { a: 0.5, d: 0.8, s: 0.9, r: 1.7 },
    gain: 0.16,
  },
  // ---- Bass
  {
    id: "sub-808",
    name: "808 Sub",
    category: "Bass",
    oscs: [
      { wave: "sine", gain: 0.9 },
      { wave: "triangle", gain: 0.12 },
    ],
    filter: { type: "lowpass", freq: 900, q: 0.4, track: 0.3, env: 0 },
    fenv: { a: 0.001, d: 0.2, s: 1 },
    amp: { a: 0.002, d: 2.4, s: 0.3, r: 0.22 },
    pitchEnv: { semis: 13, time: 0.055 },
    drive: 0.42,
    gain: 0.27,
    octave: -2,
  },
  {
    id: "velvet-bass",
    name: "Velvet Bass",
    category: "Bass",
    oscs: [
      { wave: "triangle", gain: 0.7 },
      { wave: "square", ratio: 0.5, gain: 0.22 },
    ],
    filter: { type: "lowpass", freq: 950, q: 0.7, track: 0.4, env: 1 },
    fenv: { a: 0.001, d: 0.2, s: 0.3 },
    amp: { a: 0.004, d: 0.5, s: 0.7, r: 0.14 },
    gain: 0.36,
    octave: -2,
  },
  {
    id: "reese-bass",
    name: "Reese Bass",
    category: "Bass",
    oscs: [
      { wave: "sawtooth", detune: -15, gain: 0.45 },
      { wave: "sawtooth", detune: 15, gain: 0.45 },
      { wave: "sine", ratio: 0.5, gain: 0.3 },
    ],
    filter: { type: "lowpass", freq: 520, q: 2.4, track: 0.3, env: 0.4 },
    fenv: { a: 0.01, d: 0.4, s: 0.6 },
    amp: { a: 0.006, d: 0.2, s: 1, r: 0.12 },
    gain: 0.19,
    octave: -2,
  },
  {
    id: "rubber-bass",
    name: "Rubber Bass",
    category: "Bass",
    oscs: [
      { wave: "square", gain: 0.5 },
      { wave: "sine", ratio: 0.5, gain: 0.3 },
    ],
    filter: { type: "lowpass", freq: 260, q: 5, track: 0.4, env: 3 },
    fenv: { a: 0.001, d: 0.15, s: 0.12 },
    amp: { a: 0.003, d: 0.3, s: 0.55, r: 0.1 },
    gain: 0.36,
    octave: -2,
  },
  {
    id: "pick-bass",
    name: "Pick Bass",
    category: "Bass",
    oscs: [
      { wave: "triangle", gain: 0.62 },
      { wave: "sawtooth", gain: 0.24 },
    ],
    filter: { type: "lowpass", freq: 620, q: 0.9, track: 0.5, env: 2.4 },
    fenv: { a: 0.001, d: 0.09, s: 0.2 },
    amp: { a: 0.002, d: 0.6, s: 0.35, r: 0.12 },
    gain: 0.53,
    octave: -2,
  },
  // ---- Brass & Wind
  {
    id: "brass-stab",
    name: "Brass Stab",
    category: "Brass & Wind",
    oscs: [
      { wave: "sawtooth", detune: -5, gain: 0.42 },
      { wave: "sawtooth", detune: 5, gain: 0.42 },
    ],
    filter: { type: "lowpass", freq: 620, q: 1, track: 0.5, env: 2.6 },
    fenv: { a: 0.045, d: 0.3, s: 0.45 },
    amp: { a: 0.02, d: 0.2, s: 0.82, r: 0.16 },
    gain: 0.19,
  },
  {
    id: "breath-flute",
    name: "Breath Flute",
    category: "Brass & Wind",
    oscs: [
      { wave: "sine", gain: 0.6 },
      { wave: "triangle", gain: 0.14 },
      { wave: "noise", gain: 0.06 },
    ],
    filter: { type: "lowpass", freq: 3200, q: 0.5, track: 0.6, env: 0.4 },
    fenv: { a: 0.05, d: 0.3, s: 0.7 },
    amp: { a: 0.06, d: 0.2, s: 0.88, r: 0.2 },
    vibrato: { rate: 4.8, cents: 11, delay: 0.3 },
    gain: 0.21,
    octave: 1,
  },
];

const PATCH_BY_ID = new Map(SYNTH_PATCHES.map((p) => [p.id, p]));

export function getPatch(id: string | undefined): SynthPatch {
  return (id && PATCH_BY_ID.get(id)) || SYNTH_PATCHES.find((p) => p.id === "chrome-pluck")!;
}

export function patchName(id: string | undefined): string {
  return getPatch(id).name;
}

// ---------------------------------------------------------------------------
// Drum kits — each pad is a small synthesis recipe the engine renders to a buffer.

export type DrumSpec =
  | { t: "kick"; f0: number; f1: number; pitchDecay: number; decay: number; click: number; drive: number; gain: number }
  | { t: "snare"; tone: number; toneDecay: number; noiseHz: number; noiseQ: number; decay: number; snap: number; gain: number }
  | { t: "clap"; hz: number; q: number; decay: number; spread: number; gain: number }
  | { t: "snap"; hz: number; decay: number; gain: number }
  | { t: "rim"; hz: number; decay: number; gain: number }
  | { t: "metal"; hz: number; decay: number; metal: number; hp: number; gain: number }
  | { t: "shaker"; hz: number; decay: number; gain: number }
  | { t: "tom"; f0: number; f1: number; decay: number; gain: number }
  | { t: "bell"; f1: number; f2: number; decay: number; gain: number };

export interface DrumKit {
  id: string;
  name: string;
  blurb: string;
  /** optional kit-wide colour: lowpass in Hz and saturation 0..1 */
  lowpass?: number;
  drive?: number;
  voices: Record<DrumId, DrumSpec>;
}

export const DRUM_KITS: DrumKit[] = [
  {
    id: "trap-999",
    name: "999 Trap",
    blurb: "Tight clicky kick, cracking snare, glassy hats.",
    voices: {
      kick: { t: "kick", f0: 172, f1: 47, pitchDecay: 0.05, decay: 0.34, click: 0.5, drive: 0.35, gain: 1 },
      kick2: { t: "kick", f0: 120, f1: 41, pitchDecay: 0.09, decay: 0.75, click: 0.2, drive: 0.5, gain: 0.95 },
      snare: { t: "snare", tone: 205, toneDecay: 0.07, noiseHz: 2300, noiseQ: 0.6, decay: 0.19, snap: 0.6, gain: 0.8 },
      snare2: { t: "snare", tone: 250, toneDecay: 0.05, noiseHz: 3400, noiseQ: 0.8, decay: 0.12, snap: 0.9, gain: 0.7 },
      clap: { t: "clap", hz: 1350, q: 1.5, decay: 0.2, spread: 0.011, gain: 0.8 },
      snap: { t: "snap", hz: 2600, decay: 0.06, gain: 0.6 },
      rim: { t: "rim", hz: 1750, decay: 0.03, gain: 0.55 },
      hat: { t: "metal", hz: 9200, decay: 0.04, metal: 0.55, hp: 7200, gain: 0.5 },
      ohat: { t: "metal", hz: 8800, decay: 0.36, metal: 0.55, hp: 6800, gain: 0.45 },
      shaker: { t: "shaker", hz: 6800, decay: 0.08, gain: 0.4 },
      tomL: { t: "tom", f0: 150, f1: 78, decay: 0.3, gain: 0.75 },
      tomM: { t: "tom", f0: 205, f1: 110, decay: 0.26, gain: 0.72 },
      tomH: { t: "tom", f0: 275, f1: 150, decay: 0.22, gain: 0.7 },
      crash: { t: "metal", hz: 6400, decay: 1.5, metal: 0.4, hp: 4200, gain: 0.5 },
      ride: { t: "metal", hz: 7800, decay: 0.7, metal: 0.8, hp: 5200, gain: 0.36 },
      perc: { t: "bell", f1: 587, f2: 845, decay: 0.2, gain: 0.5 },
    },
  },
  {
    id: "classic-808",
    name: "808 Classic",
    blurb: "Long boomy kick, analog snare, cowbell and metallic hats.",
    voices: {
      kick: { t: "kick", f0: 128, f1: 44, pitchDecay: 0.07, decay: 0.85, click: 0.18, drive: 0.15, gain: 1 },
      kick2: { t: "kick", f0: 150, f1: 52, pitchDecay: 0.04, decay: 0.3, click: 0.25, drive: 0.1, gain: 0.95 },
      snare: { t: "snare", tone: 178, toneDecay: 0.09, noiseHz: 1900, noiseQ: 0.5, decay: 0.22, snap: 0.35, gain: 0.8 },
      snare2: { t: "snare", tone: 238, toneDecay: 0.06, noiseHz: 2600, noiseQ: 0.6, decay: 0.15, snap: 0.5, gain: 0.72 },
      clap: { t: "clap", hz: 1100, q: 1.2, decay: 0.26, spread: 0.012, gain: 0.8 },
      snap: { t: "snap", hz: 2200, decay: 0.07, gain: 0.55 },
      rim: { t: "rim", hz: 1650, decay: 0.028, gain: 0.55 },
      hat: { t: "metal", hz: 8400, decay: 0.05, metal: 1, hp: 6600, gain: 0.46 },
      ohat: { t: "metal", hz: 8000, decay: 0.42, metal: 1, hp: 6200, gain: 0.42 },
      shaker: { t: "shaker", hz: 6000, decay: 0.09, gain: 0.4 },
      tomL: { t: "tom", f0: 130, f1: 82, decay: 0.42, gain: 0.78 },
      tomM: { t: "tom", f0: 175, f1: 118, decay: 0.36, gain: 0.74 },
      tomH: { t: "tom", f0: 235, f1: 160, decay: 0.3, gain: 0.7 },
      crash: { t: "metal", hz: 5800, decay: 1.7, metal: 0.9, hp: 3800, gain: 0.44 },
      ride: { t: "metal", hz: 7000, decay: 0.8, metal: 1, hp: 5000, gain: 0.34 },
      perc: { t: "bell", f1: 540, f2: 800, decay: 0.28, gain: 0.55 },
    },
  },
  {
    id: "boom-bap",
    name: "Boom Bap",
    blurb: "Thuddy saturated kick, fat snare, dusty hats.",
    lowpass: 11000,
    drive: 0.22,
    voices: {
      kick: { t: "kick", f0: 142, f1: 54, pitchDecay: 0.045, decay: 0.3, click: 0.3, drive: 0.55, gain: 1 },
      kick2: { t: "kick", f0: 110, f1: 48, pitchDecay: 0.06, decay: 0.42, click: 0.12, drive: 0.6, gain: 0.95 },
      snare: { t: "snare", tone: 172, toneDecay: 0.1, noiseHz: 1500, noiseQ: 0.5, decay: 0.24, snap: 0.5, gain: 0.85 },
      snare2: { t: "snare", tone: 215, toneDecay: 0.07, noiseHz: 2100, noiseQ: 0.7, decay: 0.16, snap: 0.75, gain: 0.74 },
      clap: { t: "clap", hz: 1000, q: 1.1, decay: 0.22, spread: 0.013, gain: 0.78 },
      snap: { t: "snap", hz: 2000, decay: 0.07, gain: 0.55 },
      rim: { t: "rim", hz: 1500, decay: 0.035, gain: 0.6 },
      hat: { t: "metal", hz: 6800, decay: 0.05, metal: 0.25, hp: 5200, gain: 0.48 },
      ohat: { t: "metal", hz: 6400, decay: 0.3, metal: 0.25, hp: 4800, gain: 0.42 },
      shaker: { t: "shaker", hz: 5200, decay: 0.1, gain: 0.42 },
      tomL: { t: "tom", f0: 140, f1: 84, decay: 0.32, gain: 0.78 },
      tomM: { t: "tom", f0: 190, f1: 116, decay: 0.28, gain: 0.74 },
      tomH: { t: "tom", f0: 250, f1: 158, decay: 0.24, gain: 0.7 },
      crash: { t: "metal", hz: 5200, decay: 1.3, metal: 0.3, hp: 3400, gain: 0.46 },
      ride: { t: "metal", hz: 6200, decay: 0.6, metal: 0.6, hp: 4400, gain: 0.34 },
      perc: { t: "bell", f1: 420, f2: 640, decay: 0.16, gain: 0.5 },
    },
  },
  {
    id: "club-house",
    name: "Club House",
    blurb: "Four-on-the-floor kick, bright snare, sizzling hats and ride.",
    voices: {
      kick: { t: "kick", f0: 205, f1: 50, pitchDecay: 0.035, decay: 0.42, click: 0.55, drive: 0.25, gain: 1 },
      kick2: { t: "kick", f0: 160, f1: 46, pitchDecay: 0.05, decay: 0.55, click: 0.3, drive: 0.3, gain: 0.95 },
      snare: { t: "snare", tone: 190, toneDecay: 0.06, noiseHz: 3100, noiseQ: 0.5, decay: 0.2, snap: 0.5, gain: 0.78 },
      snare2: { t: "snare", tone: 260, toneDecay: 0.04, noiseHz: 4200, noiseQ: 0.7, decay: 0.11, snap: 0.8, gain: 0.68 },
      clap: { t: "clap", hz: 1500, q: 1.3, decay: 0.24, spread: 0.01, gain: 0.82 },
      snap: { t: "snap", hz: 2900, decay: 0.05, gain: 0.55 },
      rim: { t: "rim", hz: 1900, decay: 0.025, gain: 0.5 },
      hat: { t: "metal", hz: 10200, decay: 0.045, metal: 0.3, hp: 8200, gain: 0.48 },
      ohat: { t: "metal", hz: 9800, decay: 0.28, metal: 0.3, hp: 7600, gain: 0.46 },
      shaker: { t: "shaker", hz: 7600, decay: 0.07, gain: 0.42 },
      tomL: { t: "tom", f0: 160, f1: 92, decay: 0.28, gain: 0.75 },
      tomM: { t: "tom", f0: 215, f1: 128, decay: 0.24, gain: 0.72 },
      tomH: { t: "tom", f0: 290, f1: 172, decay: 0.2, gain: 0.7 },
      crash: { t: "metal", hz: 7000, decay: 1.6, metal: 0.45, hp: 4600, gain: 0.48 },
      ride: { t: "metal", hz: 8600, decay: 0.55, metal: 0.7, hp: 6000, gain: 0.38 },
      perc: { t: "bell", f1: 660, f2: 990, decay: 0.14, gain: 0.48 },
    },
  },
  {
    id: "lofi-dust",
    name: "Lo-Fi Dust",
    blurb: "Soft rounded kick, muted snare, worn-tape hats.",
    lowpass: 6200,
    drive: 0.3,
    voices: {
      kick: { t: "kick", f0: 118, f1: 50, pitchDecay: 0.06, decay: 0.3, click: 0.1, drive: 0.4, gain: 1 },
      kick2: { t: "kick", f0: 98, f1: 46, pitchDecay: 0.08, decay: 0.4, click: 0.05, drive: 0.45, gain: 0.95 },
      snare: { t: "snare", tone: 165, toneDecay: 0.09, noiseHz: 1250, noiseQ: 0.6, decay: 0.2, snap: 0.3, gain: 0.82 },
      snare2: { t: "snare", tone: 200, toneDecay: 0.06, noiseHz: 1700, noiseQ: 0.8, decay: 0.13, snap: 0.5, gain: 0.72 },
      clap: { t: "clap", hz: 900, q: 1, decay: 0.2, spread: 0.014, gain: 0.74 },
      snap: { t: "snap", hz: 1800, decay: 0.07, gain: 0.55 },
      rim: { t: "rim", hz: 1300, decay: 0.04, gain: 0.62 },
      hat: { t: "metal", hz: 5600, decay: 0.045, metal: 0.2, hp: 4200, gain: 0.5 },
      ohat: { t: "metal", hz: 5400, decay: 0.24, metal: 0.2, hp: 4000, gain: 0.44 },
      shaker: { t: "shaker", hz: 4600, decay: 0.11, gain: 0.44 },
      tomL: { t: "tom", f0: 128, f1: 80, decay: 0.3, gain: 0.76 },
      tomM: { t: "tom", f0: 170, f1: 108, decay: 0.26, gain: 0.72 },
      tomH: { t: "tom", f0: 224, f1: 146, decay: 0.22, gain: 0.7 },
      crash: { t: "metal", hz: 4600, decay: 1.1, metal: 0.3, hp: 3000, gain: 0.44 },
      ride: { t: "metal", hz: 5400, decay: 0.5, metal: 0.5, hp: 3800, gain: 0.34 },
      perc: { t: "bell", f1: 392, f2: 590, decay: 0.18, gain: 0.5 },
    },
  },
  {
    id: "drill-uk",
    name: "Drill",
    blurb: "Hard short kick, sharp high snare, ticking hats.",
    voices: {
      kick: { t: "kick", f0: 186, f1: 50, pitchDecay: 0.035, decay: 0.24, click: 0.65, drive: 0.6, gain: 1 },
      kick2: { t: "kick", f0: 132, f1: 42, pitchDecay: 0.08, decay: 0.62, click: 0.25, drive: 0.55, gain: 0.95 },
      snare: { t: "snare", tone: 232, toneDecay: 0.05, noiseHz: 2900, noiseQ: 0.7, decay: 0.16, snap: 0.85, gain: 0.8 },
      snare2: { t: "snare", tone: 290, toneDecay: 0.035, noiseHz: 3800, noiseQ: 0.9, decay: 0.1, snap: 1, gain: 0.7 },
      clap: { t: "clap", hz: 1600, q: 1.7, decay: 0.17, spread: 0.009, gain: 0.78 },
      snap: { t: "snap", hz: 3000, decay: 0.05, gain: 0.58 },
      rim: { t: "rim", hz: 2000, decay: 0.024, gain: 0.55 },
      hat: { t: "metal", hz: 9800, decay: 0.03, metal: 0.45, hp: 8000, gain: 0.5 },
      ohat: { t: "metal", hz: 9200, decay: 0.3, metal: 0.45, hp: 7200, gain: 0.44 },
      shaker: { t: "shaker", hz: 7200, decay: 0.06, gain: 0.4 },
      tomL: { t: "tom", f0: 156, f1: 80, decay: 0.26, gain: 0.76 },
      tomM: { t: "tom", f0: 212, f1: 112, decay: 0.22, gain: 0.72 },
      tomH: { t: "tom", f0: 286, f1: 154, decay: 0.18, gain: 0.7 },
      crash: { t: "metal", hz: 6800, decay: 1.4, metal: 0.4, hp: 4400, gain: 0.48 },
      ride: { t: "metal", hz: 8200, decay: 0.6, metal: 0.8, hp: 5600, gain: 0.34 },
      perc: { t: "bell", f1: 700, f2: 1040, decay: 0.12, gain: 0.46 },
    },
  },
];

const KIT_BY_ID = new Map(DRUM_KITS.map((k) => [k.id, k]));

export function getKit(id: string | undefined): DrumKit {
  return (id && KIT_BY_ID.get(id)) || DRUM_KITS[0];
}

export function kitName(id: string | undefined): string {
  return getKit(id).name;
}

/** Pads that silence another pad when they fire (a closed hat chokes the open hat). */
export const DRUM_CHOKES: Partial<Record<DrumId, DrumId[]>> = { hat: ["ohat"], shaker: [] };

// ---------------------------------------------------------------------------
// Effect-rack presets

export type FxCategory = "Voice" | "Guitar" | "Bass" | "Keys & Synth" | "Drums";
export const FX_CATEGORIES: FxCategory[] = ["Voice", "Guitar", "Bass", "Keys & Synth", "Drums"];

export interface FxPreset {
  id: string;
  name: string;
  category: FxCategory;
  blurb: string;
  fx: Partial<DawFx>;
}

export const FX_PRESETS: FxPreset[] = [
  // Voice
  { id: "vox-clean", name: "Clean Vocal", category: "Voice", blurb: "Low cut, gentle compression, a touch of plate.", fx: { lowCut: 0.44, eqHigh: 0.22, compOn: true, compAmt: 0.5, reverbOn: true, reverbAmt: 0.16, reverbType: "plate" } },
  { id: "vox-radio", name: "Radio Ready", category: "Voice", blurb: "Forward, bright and heavily controlled.", fx: { lowCut: 0.5, eqMid: 0.18, eqHigh: 0.36, compOn: true, compAmt: 0.78, delayOn: true, delayAmt: 0.1, delayDiv: "1/8d", delayFb: 0.25, reverbOn: true, reverbAmt: 0.12, reverbType: "plate" } },
  { id: "vox-trap", name: "Dark Trap Vox", category: "Voice", blurb: "Thick body, quarter-note echoes, long hall.", fx: { lowCut: 0.42, eqLow: 0.1, eqHigh: 0.3, compOn: true, compAmt: 0.72, chorusOn: true, chorusAmt: 0.16, delayOn: true, delayAmt: 0.22, delayDiv: "1/4", delayFb: 0.42, reverbOn: true, reverbAmt: 0.28, reverbType: "hall" } },
  { id: "vox-phone", name: "Phone Call", category: "Voice", blurb: "Band-limited and gritty, like a voicemail.", fx: { lowCut: 0.86, cutoff: 0.62, reso: 0.25, driveOn: true, driveAmt: 0.36, compOn: true, compAmt: 0.6 } },
  { id: "vox-hall", name: "Big Hall", category: "Voice", blurb: "A voice at the far end of a cathedral.", fx: { lowCut: 0.46, compOn: true, compAmt: 0.45, delayOn: true, delayAmt: 0.14, delayDiv: "1/4", delayFb: 0.35, reverbOn: true, reverbAmt: 0.6, reverbType: "hall" } },
  { id: "vox-lofi", name: "Lo-Fi Mic", category: "Voice", blurb: "Rolled-off top, tape wobble, small room.", fx: { lowCut: 0.5, eqLow: -0.18, cutoff: 0.7, driveOn: true, driveAmt: 0.24, chorusOn: true, chorusAmt: 0.26, reverbOn: true, reverbAmt: 0.2, reverbType: "room" } },
  { id: "vox-double", name: "Double Wide", category: "Voice", blurb: "Chorus doubling and a slapback for width.", fx: { lowCut: 0.44, eqHigh: 0.18, compOn: true, compAmt: 0.5, chorusOn: true, chorusAmt: 0.62, delayOn: true, delayAmt: 0.12, delayDiv: "1/16", delayFb: 0.1 } },
  { id: "vox-air", name: "Whisper Air", category: "Voice", blurb: "Breathy top end, squeezed hard, soft plate.", fx: { lowCut: 0.52, eqMid: -0.1, eqHigh: 0.6, compOn: true, compAmt: 0.85, reverbOn: true, reverbAmt: 0.24, reverbType: "plate" } },
  { id: "vox-natural", name: "Natural Tune", category: "Voice", blurb: "AutoPitch that keeps slides and vibrato, on a clean chain.", fx: { tuneOn: true, tuneStyle: "natural", tuneAmt: 0.85, tuneSpeed: 0.45, lowCut: 0.44, eqHigh: 0.2, compOn: true, compAmt: 0.5, reverbOn: true, reverbAmt: 0.14, reverbType: "plate" } },
  { id: "vox-tuned", name: "Tuned Pop Vocal", category: "Voice", blurb: "Clearly tuned, bright and controlled.", fx: { tuneOn: true, tuneStyle: "classic", tuneAmt: 1, tuneSpeed: 0.16, lowCut: 0.46, eqHigh: 0.3, compOn: true, compAmt: 0.65, delayOn: true, delayAmt: 0.1, delayDiv: "1/8d", delayFb: 0.25, reverbOn: true, reverbAmt: 0.16, reverbType: "plate" } },
  { id: "vox-hardtune", name: "Hard Tune Trap", category: "Voice", blurb: "Notes snap to the key, dark echoes behind.", fx: { tuneOn: true, tuneStyle: "hard", tuneAmt: 1, tuneSpeed: 0, lowCut: 0.42, eqHigh: 0.3, compOn: true, compAmt: 0.75, delayOn: true, delayAmt: 0.2, delayDiv: "1/4", delayFb: 0.4, reverbOn: true, reverbAmt: 0.24, reverbType: "hall" } },
  { id: "vox-wide", name: "Wide Lead", category: "Voice", blurb: "A lead spread across the speakers that stays solid on a phone.", fx: { lowCut: 0.44, eqHigh: 0.2, compOn: true, compAmt: 0.55, widthOn: true, widthAmt: 0.55, reverbOn: true, reverbAmt: 0.14, reverbType: "plate" } },
  { id: "vox-sampler", name: "Old Sampler", category: "Voice", blurb: "Grainy and dark, like a line lifted off a record.", fx: { lowCut: 0.5, crushOn: true, crushAmt: 0.6, compOn: true, compAmt: 0.6, delayOn: true, delayAmt: 0.12, delayDiv: "1/8", delayFb: 0.2 } },
  { id: "vox-toy", name: "Toy Phone", category: "Voice", blurb: "A voice out of a toy's plastic speaker.", fx: { lowCut: 0.5, compOn: true, compAmt: 0.6, toyOn: true, toyAmt: 0.9, toyTone: 0.55 } },
  { id: "vox-slowed", name: "Slowed Down", category: "Voice", blurb: "Half speed, an octave down, on tape with a long hall.", fx: { lowCut: 0.4, compOn: true, compAmt: 0.5, tapeOn: true, tapeAge: 0.45, tapeWobble: 0.35, tapeHiss: 0.25, halfOn: true, halfLen: "bar", halfMix: 1, reverbOn: true, reverbAmt: 0.3, reverbType: "hall" } },
  // Artist-style chains (1.102.0). Built from this rack's own effects to sit in the same corner of
  // the sound; not made with, or endorsed by, the artists they are named after.
  { id: "vox-style-yeat", name: "Yeat style", category: "Voice", blurb: "Hard tune, bright and driven, with tight eighth-note echoes.", fx: { tuneOn: true, tuneStyle: "hard", tuneAmt: 1, tuneSpeed: 0, lowCut: 0.58, eqMid: 0.1, eqHigh: 0.34, compOn: true, compAmt: 0.8, driveOn: true, driveAmt: 0.24, chorusOn: true, chorusAmt: 0.18, delayOn: true, delayAmt: 0.14, delayDiv: "1/8", delayFb: 0.3, reverbOn: true, reverbAmt: 0.16, reverbType: "plate" } },
  { id: "vox-style-juice", name: "Juice WRLD style", category: "Voice", blurb: "Melodic tune that still sings, clean and bright, plate and quarter-note echoes.", fx: { tuneOn: true, tuneStyle: "classic", tuneAmt: 1, tuneSpeed: 0.12, lowCut: 0.52, eqHigh: 0.3, compOn: true, compAmt: 0.62, delayOn: true, delayAmt: 0.16, delayDiv: "1/4", delayFb: 0.34, reverbOn: true, reverbAmt: 0.24, reverbType: "plate" } },
  { id: "vox-style-juice-tape", name: "Juice WRLD style, tape", category: "Voice", blurb: "The melodic tune on worn tape: warm, a little wobbly, plate behind it.", fx: { tuneOn: true, tuneStyle: "classic", tuneAmt: 1, tuneSpeed: 0.14, lowCut: 0.5, eqHigh: 0.24, compOn: true, compAmt: 0.6, tapeOn: true, tapeAge: 0.4, tapeWobble: 0.3, tapeHiss: 0.3, widthOn: true, widthAmt: 0.3, delayOn: true, delayAmt: 0.14, delayDiv: "1/4", delayFb: 0.32, reverbOn: true, reverbAmt: 0.26, reverbType: "plate" } },
  { id: "vox-style-nettspend-blown", name: "Nettspend style, blown out", category: "Voice", blurb: "Hard tune pushed into drive and a crushed top, wide and dry.", fx: { tuneOn: true, tuneStyle: "hard", tuneAmt: 1, tuneSpeed: 0, lowCut: 0.56, eqMid: 0.12, eqHigh: 0.38, compOn: true, compAmt: 0.84, driveOn: true, driveAmt: 0.4, crushOn: true, crushAmt: 0.38, widthOn: true, widthAmt: 0.45, delayOn: true, delayAmt: 0.1, delayDiv: "1/8", delayFb: 0.22, reverbOn: true, reverbAmt: 0.1, reverbType: "room" } },
  // Guitar
  { id: "gtr-clean", name: "Clean Amp", category: "Guitar", blurb: "Sparkling clean with a small room.", fx: { lowCut: 0.4, eqMid: 0.1, eqHigh: 0.15, cutoff: 0.86, compOn: true, compAmt: 0.42, chorusOn: true, chorusAmt: 0.2, reverbOn: true, reverbAmt: 0.2, reverbType: "room" } },
  { id: "gtr-crunch", name: "Crunch Amp", category: "Guitar", blurb: "Edge-of-breakup rhythm tone.", fx: { lowCut: 0.46, eqMid: 0.3, cutoff: 0.78, driveOn: true, driveAmt: 0.46, compOn: true, compAmt: 0.35, reverbOn: true, reverbAmt: 0.12, reverbType: "room" } },
  { id: "gtr-lead", name: "Lead Stack", category: "Guitar", blurb: "High gain with echo for solos.", fx: { lowCut: 0.5, eqMid: 0.36, eqHigh: 0.1, cutoff: 0.75, driveOn: true, driveAmt: 0.82, compOn: true, compAmt: 0.5, delayOn: true, delayAmt: 0.2, delayDiv: "1/8d", delayFb: 0.4, reverbOn: true, reverbAmt: 0.2, reverbType: "plate" } },
  { id: "gtr-dream", name: "Dream Clean", category: "Guitar", blurb: "Chorus, long echoes and a hall.", fx: { lowCut: 0.4, cutoff: 0.84, chorusOn: true, chorusAmt: 0.5, delayOn: true, delayAmt: 0.3, delayDiv: "1/4", delayFb: 0.5, reverbOn: true, reverbAmt: 0.5, reverbType: "hall" } },
  { id: "gtr-phase", name: "Slow Phase", category: "Guitar", blurb: "A slow sweep over a clean guitar.", fx: { lowCut: 0.36, compOn: true, compAmt: 0.35, phaserOn: true, phaserAmt: 0.55, phaserRate: 0.3, reverbOn: true, reverbAmt: 0.18, reverbType: "room" } },
  { id: "gtr-trem", name: "Tremolo Twang", category: "Guitar", blurb: "A steady pulse and a splash of plate.", fx: { lowCut: 0.34, eqHigh: 0.14, tremOn: true, tremAmt: 0.6, tremRate: 0.55, reverbOn: true, reverbAmt: 0.3, reverbType: "plate" } },
  // Bass
  { id: "bass-tight", name: "Tight Bass", category: "Bass", blurb: "Even, controlled low end.", fx: { eqLow: 0.24, cutoff: 0.72, compOn: true, compAmt: 0.7 } },
  { id: "bass-sub", name: "Sub Heavy", category: "Bass", blurb: "Big sub, tamed top.", fx: { eqLow: 0.5, eqMid: -0.15, cutoff: 0.52, driveOn: true, driveAmt: 0.2, compOn: true, compAmt: 0.6 } },
  { id: "bass-grit", name: "Grit Bass", category: "Bass", blurb: "Driven mids that cut through small speakers.", fx: { eqMid: 0.3, cutoff: 0.76, driveOn: true, driveAmt: 0.55, compOn: true, compAmt: 0.6 } },
  { id: "bass-pump", name: "Pumping Bass", category: "Bass", blurb: "Ducks on every beat and swells back.", fx: { eqLow: 0.2, cutoff: 0.74, compOn: true, compAmt: 0.5, chopOn: true, chopPattern: "pump", chopDepth: 0.85, chopSmooth: 0.5 } },
  // Keys & Synth
  { id: "keys-wide", name: "Wide Keys", category: "Keys & Synth", blurb: "Stereo chorus with a short plate.", fx: { chorusOn: true, chorusAmt: 0.42, reverbOn: true, reverbAmt: 0.24, reverbType: "plate" } },
  { id: "keys-space", name: "Space Echo", category: "Keys & Synth", blurb: "Dotted echoes fading into a hall.", fx: { delayOn: true, delayAmt: 0.36, delayDiv: "1/8d", delayFb: 0.55, reverbOn: true, reverbAmt: 0.36, reverbType: "hall" } },
  { id: "keys-dark", name: "Dark Filter", category: "Keys & Synth", blurb: "Closed-down filter with a resonant edge.", fx: { cutoff: 0.46, reso: 0.32, reverbOn: true, reverbAmt: 0.18, reverbType: "room" } },
  { id: "keys-tape", name: "Lo-Fi Tape", category: "Keys & Synth", blurb: "Soft top, tape wobble and warmth.", fx: { eqHigh: -0.3, cutoff: 0.64, driveOn: true, driveAmt: 0.2, chorusOn: true, chorusAmt: 0.32, reverbOn: true, reverbAmt: 0.16, reverbType: "room" } },
  { id: "keys-phase", name: "Phased Pad", category: "Keys & Synth", blurb: "Deep, slow notches and a wide image.", fx: { phaserOn: true, phaserAmt: 0.7, phaserRate: 0.15, widthOn: true, widthAmt: 0.6, reverbOn: true, reverbAmt: 0.3, reverbType: "hall" } },
  { id: "keys-pulse", name: "Pulse Keys", category: "Keys & Synth", blurb: "Fast tremolo with echoes in time.", fx: { tremOn: true, tremAmt: 0.8, tremRate: 0.72, delayOn: true, delayAmt: 0.2, delayDiv: "1/8d", delayFb: 0.3 } },
  { id: "keys-cassette", name: "90s Cassette", category: "Keys & Synth", blurb: "A melody dubbed to tape too many times.", fx: { tapeOn: true, tapeAge: 0.7, tapeWobble: 0.6, tapeHiss: 0.5, reverbOn: true, reverbAmt: 0.16, reverbType: "room" } },
  { id: "keys-half", name: "Half Speed Melody", category: "Keys & Synth", blurb: "The loop at half speed over two bars, dark and wide.", fx: { cutoff: 0.8, halfOn: true, halfLen: "two", halfMix: 1, widthOn: true, widthAmt: 0.4, reverbOn: true, reverbAmt: 0.2, reverbType: "hall" } },
  { id: "keys-gate", name: "Gated Pad", category: "Keys & Synth", blurb: "A pad cut into sixteenths, echoes filling the gaps.", fx: { chopOn: true, chopPattern: "sixteenths", chopDepth: 0.9, chopSmooth: 0.3, delayOn: true, delayAmt: 0.22, delayDiv: "1/8d", delayFb: 0.35, reverbOn: true, reverbAmt: 0.2, reverbType: "plate" } },
  { id: "keys-toy", name: "Music Box", category: "Keys & Synth", blurb: "Small, bright and plastic, with a little room.", fx: { toyOn: true, toyAmt: 0.8, toyTone: 0.75, reverbOn: true, reverbAmt: 0.18, reverbType: "room" } },
  // Drums
  { id: "drm-punch", name: "Punchy Kit", category: "Drums", blurb: "Compressed with extra thump and snap.", fx: { eqLow: 0.25, eqHigh: 0.2, compOn: true, compAmt: 0.66 } },
  { id: "drm-crush", name: "Crushed", category: "Drums", blurb: "Smashed and saturated.", fx: { eqLow: 0.15, driveOn: true, driveAmt: 0.5, compOn: true, compAmt: 0.85 } },
  { id: "drm-room", name: "Room Kit", category: "Drums", blurb: "The kit in a live room.", fx: { compOn: true, compAmt: 0.42, reverbOn: true, reverbAmt: 0.3, reverbType: "room" } },
  { id: "drm-dust", name: "Dusty", category: "Drums", blurb: "Filtered and warm, like an old sampler.", fx: { eqLow: 0.2, cutoff: 0.68, driveOn: true, driveAmt: 0.16, compOn: true, compAmt: 0.4 } },
  { id: "drm-bit", name: "Bit Kit", category: "Drums", blurb: "Hard steps and a dark top, like an early drum machine.", fx: { eqLow: 0.2, crushOn: true, crushAmt: 0.72, compOn: true, compAmt: 0.5 } },
  { id: "drm-tape", name: "Tape Kit", category: "Drums", blurb: "Rounded hits and hiss, like a kit off a cassette.", fx: { eqLow: 0.15, compOn: true, compAmt: 0.45, tapeOn: true, tapeAge: 0.6, tapeWobble: 0.15, tapeHiss: 0.45 } },
  { id: "drm-half", name: "Half Speed Kit", category: "Drums", blurb: "The beat at half speed every bar: slow, low and heavy.", fx: { halfOn: true, halfLen: "bar", halfMix: 1, compOn: true, compAmt: 0.4 } },
];

const FX_BY_ID = new Map(FX_PRESETS.map((p) => [p.id, p]));

export function getFxPreset(id: string): FxPreset | null {
  return FX_BY_ID.get(id) ?? null;
}

/** Full rack state for a preset: clean defaults with the preset's settings on top. */
export function fxFromPreset(id: string): DawFx {
  const preset = FX_BY_ID.get(id);
  return { ...defaultFx(), ...(preset?.fx ?? {}), preset: preset ? preset.id : "" };
}

/** The rack a new track of each kind starts with. */
export function starterFxPreset(kind: "drums" | "keys" | "audio"): string {
  return kind === "audio" ? "vox-clean" : "";
}

// ---------------------------------------------------------------------------
// Mastering presets (the chain on the mix bus, used live and on export)

export interface MasterPreset {
  id: string;
  name: string;
  blurb: string;
  /** shelves / bell in dB */
  low: number;
  mid: number;
  high: number;
  /** glue compressor */
  threshold: number;
  ratio: number;
  attack: number;
  release: number;
  /** stereo width, 1 = untouched */
  width: number;
  /** dB of gain after the glue compressor, driving the mix into the output limiter */
  push: number;
}

export const MASTER_PRESETS: MasterPreset[] = [
  { id: "raw", name: "Raw", blurb: "No mastering, only the safety limiter.", low: 0, mid: 0, high: 0, threshold: 0, ratio: 1, attack: 0.01, release: 0.2, width: 1, push: 0 },
  { id: "balanced", name: "Balanced", blurb: "Light glue and polish. A safe default.", low: 1, mid: 0, high: 1, threshold: -16, ratio: 2, attack: 0.02, release: 0.25, width: 1, push: 0.5 },
  { id: "punch", name: "Punch", blurb: "Heavier low end and firmer compression.", low: 2.5, mid: -0.5, high: 1.5, threshold: -20, ratio: 3.5, attack: 0.03, release: 0.18, width: 1, push: 2 },
  { id: "air", name: "Air", blurb: "Open top end and a slightly wider image.", low: 0.5, mid: 0, high: 3.5, threshold: -16, ratio: 2, attack: 0.02, release: 0.25, width: 1.15, push: 1 },
  { id: "tape", name: "Tape", blurb: "Warm lows, softened highs, slow glue.", low: 1.8, mid: 0.3, high: -1.6, threshold: -22, ratio: 3, attack: 0.05, release: 0.35, width: 0.95, push: 1.5 },
  { id: "loud", name: "Loud", blurb: "Pushed hard into the limiter for maximum level.", low: 2, mid: 0, high: 2, threshold: -24, ratio: 6, attack: 0.012, release: 0.14, width: 1.05, push: 5 },
];

const MASTER_BY_ID = new Map(MASTER_PRESETS.map((p) => [p.id, p]));

export function getMasterPreset(id: string | undefined): MasterPreset {
  return (id && MASTER_BY_ID.get(id)) || MASTER_BY_ID.get("balanced")!;
}
