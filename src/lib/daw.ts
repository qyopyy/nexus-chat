// 999 Studio — pure DAW core (2.0).
//
// Everything in this module is free of DOM/Web Audio so it can be unit
// tested: the project model (a linear song timeline of tracks → regions →
// notes/audio), validation + migration of 1.x loop projects, music-theory
// helpers, sequencer math (which events fire inside a time window, region
// looping), non-destructive region edits (split / trim / unroll), note
// tools (quantize / transpose) and the WAV encoder. The Web Audio engine
// lives in dawEngine.ts, sounds in dawSounds.ts, loops in dawLoops.ts and
// storage in dawStore.ts.
//
// Time unit: the STEP — a 16th note. Positions and lengths are steps and
// may be fractional (32nds, triplets, unquantized recordings).

import { type SongLock, readLock } from "./dawLock.ts";
import { type LyricTimes, cleanTimes } from "./dawLyrics.ts";
import { sanitizeSections, type DawSection } from "./dawSections.ts";

export type { DawSection };

export const STEPS_PER_BEAT = 4;
/** Steps in a 4/4 bar. Projects carry their own beatsPerBar — see stepsPerBar(). */
export const STEPS_PER_BAR = 16;
export const MIN_BPM = 40;
export const MAX_BPM = 240;
export const MIN_BARS = 8;
export const MAX_BARS = 400;
const EPS = 1e-6;

// ---------------------------------------------------------------------------
// Drums — 16 pads on the chromatic 36..51 range pad controllers send.

export type DrumId =
  | "kick"
  | "kick2"
  | "snare"
  | "snare2"
  | "clap"
  | "snap"
  | "rim"
  | "hat"
  | "ohat"
  | "shaker"
  | "tomL"
  | "tomM"
  | "tomH"
  | "crash"
  | "ride"
  | "perc";

export const DRUMS: { id: DrumId; label: string; short: string; pitch: number }[] = [
  { id: "kick", label: "Kick", short: "KCK", pitch: 36 },
  { id: "kick2", label: "Kick 2", short: "KK2", pitch: 48 },
  { id: "snare", label: "Snare", short: "SNR", pitch: 38 },
  { id: "snare2", label: "Snare 2", short: "SN2", pitch: 40 },
  { id: "clap", label: "Clap", short: "CLP", pitch: 39 },
  { id: "snap", label: "Snap", short: "SNP", pitch: 47 },
  { id: "rim", label: "Rim", short: "RIM", pitch: 37 },
  { id: "hat", label: "Closed Hat", short: "HAT", pitch: 42 },
  { id: "ohat", label: "Open Hat", short: "OHH", pitch: 46 },
  { id: "shaker", label: "Shaker", short: "SHK", pitch: 44 },
  { id: "tomL", label: "Low Tom", short: "TML", pitch: 41 },
  { id: "tomM", label: "Mid Tom", short: "TMM", pitch: 43 },
  { id: "tomH", label: "High Tom", short: "TMH", pitch: 45 },
  { id: "crash", label: "Crash", short: "CRS", pitch: 49 },
  { id: "ride", label: "Ride", short: "RDE", pitch: 51 },
  { id: "perc", label: "Perc", short: "PRC", pitch: 50 },
];

export const DRUM_IDS = DRUMS.map((d) => d.id) as DrumId[];

/** 4×4 pad grid, top row first (kick + snares sit on the bottom row, under the thumbs). */
export const PAD_LAYOUT: DrumId[] = [
  "crash", "ride", "perc", "shaker",
  "tomL", "tomM", "tomH", "snap",
  "hat", "ohat", "rim", "clap",
  "kick", "kick2", "snare", "snare2",
];

const DRUM_BY_PITCH = new Map<number, DrumId>(DRUMS.map((d) => [d.pitch, d.id]));
const PITCH_BY_DRUM = new Map<DrumId, number>(DRUMS.map((d) => [d.id, d.pitch]));

export function drumForPitch(pitch: number): DrumId | null {
  return DRUM_BY_PITCH.get(Math.round(pitch)) ?? null;
}

export function pitchForDrum(drum: DrumId): number {
  return PITCH_BY_DRUM.get(drum) ?? 36;
}

// ---------------------------------------------------------------------------
// Music theory

export type ScaleId =
  | "major"
  | "minor"
  | "harmonicMinor"
  | "dorian"
  | "phrygian"
  | "minorPent"
  | "majorPent"
  | "blues";

export const SCALES: Record<ScaleId, { label: string; short: string; intervals: number[] }> = {
  major: { label: "Major", short: "maj", intervals: [0, 2, 4, 5, 7, 9, 11] },
  minor: { label: "Natural Minor", short: "min", intervals: [0, 2, 3, 5, 7, 8, 10] },
  harmonicMinor: { label: "Harmonic Minor", short: "h.min", intervals: [0, 2, 3, 5, 7, 8, 11] },
  dorian: { label: "Dorian", short: "dor", intervals: [0, 2, 3, 5, 7, 9, 10] },
  phrygian: { label: "Phrygian", short: "phr", intervals: [0, 1, 3, 5, 7, 8, 10] },
  minorPent: { label: "Minor Pentatonic", short: "m.pent", intervals: [0, 3, 5, 7, 10] },
  majorPent: { label: "Major Pentatonic", short: "M.pent", intervals: [0, 2, 4, 7, 9] },
  blues: { label: "Blues", short: "blues", intervals: [0, 3, 5, 6, 7, 10] },
};

export const SCALE_IDS = Object.keys(SCALES) as ScaleId[];

/** Scales whose third is minor — loops and starters pick their minor voicings for these. */
export function isMinorish(scale: ScaleId): boolean {
  return SCALES[scale].intervals.includes(3);
}

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function noteName(midi: number): string {
  const pc = ((Math.round(midi) % 12) + 12) % 12;
  return `${NOTE_NAMES[pc]}${Math.floor(Math.round(midi) / 12) - 1}`;
}

export function keyLabel(root: number, scale: ScaleId): string {
  return `${NOTE_NAMES[((root % 12) + 12) % 12]} ${SCALES[scale].short}`;
}

/** Pitch classes (0–11) of a scale rooted at `root` (a pitch class). */
export function scalePitchClasses(root: number, scale: ScaleId): number[] {
  const r = ((root % 12) + 12) % 12;
  return SCALES[scale].intervals.map((i) => (r + i) % 12).sort((a, b) => a - b);
}

export function isInScale(midi: number, root: number, scale: ScaleId): boolean {
  const pc = ((Math.round(midi) % 12) + 12) % 12;
  return scalePitchClasses(root, scale).includes(pc);
}

/** Nearest in-scale midi to `midi` (ties resolve downward). */
export function snapToScale(midi: number, root: number, scale: ScaleId): number {
  const m = Math.round(midi);
  if (isInScale(m, root, scale)) return m;
  for (let d = 1; d <= 6; d++) {
    if (isInScale(m - d, root, scale)) return m - d;
    if (isInScale(m + d, root, scale)) return m + d;
  }
  return m;
}

/**
 * Scale degree → midi. Degree 0 is the root in `octave` (C-based octave
 * numbering: octave 4 holds middle C); degrees past the scale length climb
 * octaves, negatives descend. Works for 5-, 6- and 7-note scales.
 */
export function degreeToMidi(degree: number, root: number, scale: ScaleId, octave: number): number {
  const iv = SCALES[scale].intervals;
  const n = iv.length;
  const d = Math.round(degree);
  const oct = Math.floor(d / n);
  const idx = ((d % n) + n) % n;
  return 12 * (octave + 1) + (((root % 12) + 12) % 12) + iv[idx] + 12 * oct;
}

/** Semitone transpose → playbackRate multiplier (resampling pitch shift). */
export function transposeRate(semitones: number): number {
  return Math.pow(2, clamp(Math.round(semitones), -24, 24) / 12);
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function clampBpm(bpm: number): number {
  return clamp(Math.round(Number.isFinite(bpm) ? bpm : 120), MIN_BPM, MAX_BPM);
}

let uidCounter = 0;
export function uid(prefix = "id"): string {
  uidCounter += 1;
  const rand = Math.floor(Math.random() * 0xffffffff).toString(36);
  return `${prefix}_${Date.now().toString(36)}${uidCounter.toString(36)}${rand}`;
}

// ---------------------------------------------------------------------------
// Effects rack (per track)

export type DelayDiv = "1/2" | "1/4" | "1/8d" | "1/8" | "1/8t" | "1/16";
export const DELAY_DIVS: { id: DelayDiv; label: string; steps: number }[] = [
  { id: "1/2", label: "1/2", steps: 8 },
  { id: "1/4", label: "1/4", steps: 4 },
  { id: "1/8d", label: "1/8 dot", steps: 3 },
  { id: "1/8", label: "1/8", steps: 2 },
  { id: "1/8t", label: "1/8 trip", steps: 4 / 3 },
  { id: "1/16", label: "1/16", steps: 1 },
];

export type ReverbType = "room" | "hall" | "plate";
export const REVERB_TYPES: { id: ReverbType; label: string }[] = [
  { id: "room", label: "Room" },
  { id: "plate", label: "Plate" },
  { id: "hall", label: "Hall" },
];

export interface DawFx {
  /** Id of the rack preset last applied ("" once the user tweaks by hand). */
  preset: string;
  lowCut: number; // 0..1 → off..500 Hz
  eqLow: number; // -1..1 → ±12 dB shelf @ 110 Hz
  eqMid: number; // -1..1 → ±12 dB bell @ 1.4 kHz
  eqHigh: number; // -1..1 → ±12 dB shelf @ 7.5 kHz
  compOn: boolean;
  compAmt: number; // 0..1
  driveOn: boolean;
  driveAmt: number; // 0..1
  cutoff: number; // 0..1 → 120 Hz..18 kHz (log); 1 = open
  reso: number; // 0..1
  chorusOn: boolean;
  chorusAmt: number; // 0..1
  delayOn: boolean;
  delayAmt: number; // 0..1 wet
  delayDiv: DelayDiv;
  delayFb: number; // 0..0.9
  reverbOn: boolean;
  reverbAmt: number; // 0..1 send
  reverbType: ReverbType;
  /** AutoPitch (audio tracks): pull each sung note onto the scale. */
  tuneOn: boolean;
  tuneStyle: TuneStyle;
  tuneAmt: number; // 0..1 how far a note is pulled to the scale
  tuneSpeed: number; // 0..1 → 0..250 ms retune time (0 = instant, the hard-tune sound)
  tuneKey: TuneKey;
  /**
   * AutoPitch: the notes it may land on, picked by hand, as a set of pitch classes
   * (bit 0 = C … bit 11 = B). 0 = no hand-picked set: `tuneKey` decides.
   */
  tuneNotes: number;
  /** AutoPitch: how far the whole tuning sits above or below concert pitch, in cents (−50..50). */
  tuneDetune: number;
  /** The EQ and the filter can be switched off without losing their settings (1.103.0). */
  eqOn: boolean;
  filterOn: boolean;
  /** Noise remover: closes the channel when nothing but room noise is left. */
  gateOn: boolean;
  gateAmt: number; // 0..1 → threshold −66..−30 dBFS
  gateFade: number; // 0..1 → how long it takes to close, 30..600 ms
  /** De-esser: turns harsh "s" and "t" sounds down while they last. */
  deessOn: boolean;
  deessAmt: number; // 0..1 → how early and how far it turns them down
  deessTone: number; // 0..1 → where it listens, 3..9 kHz
  /** Lo-fi (1.107.0): fewer steps of loudness and a darker top, like an old sampler. */
  crushOn: boolean;
  crushAmt: number; // 0..1 → 256..6 steps, 12..2.2 kHz
  /** Phaser (1.107.0): notches that sweep slowly through the sound. */
  phaserOn: boolean;
  phaserAmt: number; // 0..1 → how deep and how wide the sweep is
  phaserRate: number; // 0..1 → 0.08..5 Hz
  /** Tremolo (1.107.0): the level pulses. */
  tremOn: boolean;
  tremAmt: number; // 0..1 → how far it dips
  tremRate: number; // 0..1 → 1..14 Hz
  /** Width (1.107.0): spreads a sound across the speakers; in mono it folds back to exactly what went in. */
  widthOn: boolean;
  widthAmt: number; // 0..1
  /** Toy (1.107.0): the sound through the small plastic speaker of an old toy. */
  toyOn: boolean;
  toyAmt: number; // 0..1 → how much of the toy is heard beside the sound itself
  toyTone: number; // 0..1 → the size of the speaker: a big dull one to a tiny shrill one
  /** Cassette (1.107.0): a worn tape: it darkens, saturates, wobbles in pitch and hisses. */
  tapeOn: boolean;
  tapeAge: number; // 0..1 → a fresh tape to one played a thousand times
  tapeWobble: number; // 0..1 → how far the pitch drifts and flutters
  tapeHiss: number; // 0..1 → how loud the hiss under the sound is
  /** Half Speed (1.107.0): each stretch of the song is played at half speed, an octave down, in time. */
  halfOn: boolean;
  halfLen: HalfLen;
  halfMix: number; // 0..1 → the song as it is, to the half-speed sound alone
  /** Chop (1.107.0): the level follows a rhythm, in time with the song. */
  chopOn: boolean;
  chopPattern: ChopPatternId;
  chopDepth: number; // 0..1 → how quiet the gaps are
  chopSmooth: number; // 0..1 → hard edges to soft ones
}

/** Half Speed: the stretch of song that is slowed and then begun again. */
export type HalfLen = "half" | "bar" | "two";
export const HALF_LENS: { id: HalfLen; label: string; bars: number }[] = [
  { id: "half", label: "½ bar", bars: 0.5 },
  { id: "bar", label: "1 bar", bars: 1 },
  { id: "two", label: "2 bars", bars: 2 },
];

/** Chop: the rhythms on offer. Each is a row of level steps that repeats every `beats` beats. */
export type ChopPatternId = "eighths" | "sixteenths" | "triplets" | "offbeat" | "tresillo" | "stutter" | "pump";
export interface ChopPattern {
  id: ChopPatternId;
  name: string;
  what: string;
  /** how many beats the row covers before it repeats */
  beats: number;
  /** the level in each equal slot of the row, 0 (gap) to 1 (full) */
  slots: readonly number[];
  /** each slot starts at its level and climbs to full by its end, the way a ducked sound comes back */
  rise?: boolean;
}
export const CHOP_PATTERNS: readonly ChopPattern[] = [
  { id: "eighths", name: "Eighths", what: "On for an eighth note, off for the next.", beats: 1, slots: [1, 0] },
  { id: "sixteenths", name: "Sixteenths", what: "Twice as fast: a buzzing, machine-gun gate.", beats: 1, slots: [1, 0, 1, 0] },
  { id: "triplets", name: "Triplets", what: "Three pulses to every beat.", beats: 1, slots: [1, 0, 1, 0, 1, 0] },
  { id: "offbeat", name: "Offbeat", what: "Silent on the beat, sounding between the beats.", beats: 1, slots: [0, 1] },
  { id: "tresillo", name: "Three-three-two", what: "Long, long, short across two beats.", beats: 2, slots: [1, 1, 0, 1, 1, 0, 1, 0] },
  { id: "stutter", name: "Stutter", what: "A held note, then four quick cuts, every two beats.", beats: 2, slots: [1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 0, 1, 0, 1, 0] },
  { id: "pump", name: "Pump", what: "Ducks on every beat and swells back, like a kick pushing the mix down.", beats: 1, slots: [0], rise: true },
];
export function chopPatternOf(id: string): ChopPattern {
  return CHOP_PATTERNS.find((p) => p.id === id) ?? CHOP_PATTERNS[0];
}

/** AutoPitch character. natural/classic/hard differ only in strength and speed; the others add a voice or flatten the melody. */
export type TuneStyle = "natural" | "classic" | "hard" | "robot" | "duet" | "octave";
/** Which notes AutoPitch may land on: the song's key, or any semitone. */
export type TuneKey = "song" | "chromatic";

export const TUNE_STYLES: { id: TuneStyle; label: string; blurb: string; amt: number; speed: number }[] = [
  { id: "natural", label: "Natural", blurb: "Gentle correction that keeps slides and vibrato.", amt: 0.85, speed: 0.45 },
  { id: "classic", label: "Classic", blurb: "Clearly tuned, still sung.", amt: 1, speed: 0.16 },
  { id: "hard", label: "Hard tune", blurb: "Notes snap instantly. The robotic pop and trap sound.", amt: 1, speed: 0 },
  { id: "robot", label: "Robot", blurb: "Every word on one note.", amt: 1, speed: 0 },
  { id: "duet", label: "Duet", blurb: "Adds a harmony a third above.", amt: 1, speed: 0.16 },
  { id: "octave", label: "Octave", blurb: "Adds a voice an octave below.", amt: 1, speed: 0.16 },
];

/** Retune time in seconds for the speed knob. */
export function tuneSpeedSec(v: number): number {
  return clamp(v, 0, 1) * 0.25;
}

export function defaultFx(): DawFx {
  return {
    preset: "",
    lowCut: 0,
    eqLow: 0,
    eqMid: 0,
    eqHigh: 0,
    compOn: false,
    compAmt: 0.4,
    driveOn: false,
    driveAmt: 0.3,
    cutoff: 1,
    reso: 0,
    chorusOn: false,
    chorusAmt: 0.3,
    delayOn: false,
    delayAmt: 0.3,
    delayDiv: "1/8d",
    delayFb: 0.35,
    reverbOn: false,
    reverbAmt: 0.3,
    reverbType: "plate",
    tuneOn: false,
    tuneStyle: "natural",
    tuneAmt: 0.85,
    tuneSpeed: 0.45,
    tuneKey: "song",
    tuneNotes: 0,
    tuneDetune: 0,
    eqOn: true,
    filterOn: true,
    gateOn: false,
    gateAmt: 0.4,
    gateFade: 0.35,
    deessOn: false,
    deessAmt: 0.5,
    deessTone: 0.5,
    crushOn: false,
    crushAmt: 0.45,
    phaserOn: false,
    phaserAmt: 0.5,
    phaserRate: 0.35,
    tremOn: false,
    tremAmt: 0.5,
    tremRate: 0.45,
    widthOn: false,
    widthAmt: 0.5,
    toyOn: false,
    toyAmt: 0.7,
    toyTone: 0.5,
    tapeOn: false,
    tapeAge: 0.5,
    tapeWobble: 0.4,
    tapeHiss: 0.35,
    halfOn: false,
    halfLen: "bar",
    halfMix: 1,
    chopOn: false,
    chopPattern: "eighths",
    chopDepth: 1,
    chopSmooth: 0.3,
  };
}

// --- Toy ---------------------------------------------------------------------------------------------
/** Toy: where the little speaker rings, from a big dull one (900 Hz) to a tiny shrill one (2.6 kHz). */
export function toyPeakHz(tone: number): number {
  return 900 * Math.pow(2600 / 900, clamp(tone, 0, 1));
}
/** Toy: nothing below this gets out of the speaker. */
export function toyLowHz(tone: number): number {
  return toyPeakHz(tone) * 0.3;
}
/** Toy: nothing above this does either. */
export function toyTopHz(tone: number): number {
  return toyPeakHz(tone) * 1.9;
}
/** Toy: how hard the speaker rings at its peak. */
export const TOY_PEAK_DB = 10;
/** Toy: the cheap chip inside has only this many steps of loudness. */
export const TOY_STEPS = 22;
/** Toy: how much of the toy is mixed in, and how much of the sound itself is left. Equal power, so it does not dip half-way. */
export function toyMix(amt: number): { dry: number; wet: number } {
  const a = clamp(amt, 0, 1);
  return { dry: Math.cos((a * Math.PI) / 2), wet: Math.sin((a * Math.PI) / 2) };
}

// --- Cassette ----------------------------------------------------------------------------------------
/** Cassette: where the top end is gone by, from 15 kHz (fresh) to 4.2 kHz (worn out). */
export function tapeToneHz(age: number): number {
  return 15000 * Math.pow(4200 / 15000, clamp(age, 0, 1));
}
/** Cassette: how hard the tape is driven. 1 is clean. */
export function tapeDrive(age: number): number {
  return 0.8 + clamp(age, 0, 1) * 1.7;
}
/** Cassette: one sample through the tape: loud peaks are rounded off, quiet sound is left nearly alone. */
export function tapeShape(age: number, x: number): number {
  const k = tapeDrive(age);
  // partly made up for, so a track at an everyday level is about as loud as it was
  return (Math.tanh(k * x) / Math.tanh(k)) * Math.pow(Math.tanh(k) / k, 0.6);
}
/** Cassette: the lift around 100 Hz that a tape head adds, in dB. */
export function tapeBumpDb(age: number): number {
  return 1 + clamp(age, 0, 1) * 3;
}
/** Cassette: how far the slow drift moves the sound in time, in seconds (two slow waves share it). */
export function tapeWowSec(wobble: number): number {
  const w = clamp(wobble, 0, 1);
  return w <= 0 ? 0 : 0.0002 + w * w * 0.0022;
}
/** Cassette: the same for the fast flutter. */
export function tapeFlutterSec(wobble: number): number {
  return clamp(wobble, 0, 1) * 0.00012;
}
/** Cassette: the slow drift and the fast flutter, in Hz. Two drifts that never line up, so it does not sound like a machine. */
export const TAPE_WOW_HZ: readonly [number, number] = [0.47, 1.13];
export const TAPE_FLUTTER_HZ = 6.7;
/** Cassette: the sound is this late through the tape, so the wobble has room either side. */
export const TAPE_BASE_SEC = 0.004;
/** Cassette: the most the pitch is ever off, in cents, for a wobble setting (both drifts and the flutter at their steepest together). */
export function tapeWobbleCents(wobble: number): number {
  const wow = tapeWowSec(wobble);
  const rate = 2 * Math.PI * (TAPE_WOW_HZ[0] * wow * 0.6 + TAPE_WOW_HZ[1] * wow * 0.4 + TAPE_FLUTTER_HZ * tapeFlutterSec(wobble));
  return 1200 * Math.log2(1 + rate);
}
/** Cassette: how loud the hiss is against the sound it sits under (it follows the sound, so a silent track does not hiss). */
export function tapeHissGain(hiss: number): number {
  const h = clamp(hiss, 0, 1);
  return 0.12 * h * h;
}

// --- Half Speed and Chop -----------------------------------------------------------------------------
/** Half Speed: the longest the slowed sound may lag behind (the end of a stretch lags by half its length). */
export const HALF_MAX_LAG_SEC = 6;
/** Half Speed: how long one stretch is, in seconds. Halved until its lag fits, at very slow tempos. */
export function halfWindowSec(len: HalfLen, bpm: number, beatsPerBar: number): number {
  const bars = HALF_LENS.find((l) => l.id === len)?.bars ?? 1;
  let sec = bars * Math.max(1, beatsPerBar) * (60 / Math.max(1, bpm));
  while (sec / 2 > HALF_MAX_LAG_SEC) sec /= 2;
  return sec;
}
/** Chop: how quiet the gaps are: all the way down at 1. */
export function chopDepth(v: number): number {
  return clamp(v, 0, 1);
}
/** Chop: how long each edge takes, from a hard 2 ms to a soft 40 ms. */
export function chopSmoothSec(v: number): number {
  return 0.002 * Math.pow(20, clamp(v, 0, 1));
}

/** Lo-fi: how many steps of loudness are left, from 256 (barely heard) down to 6 (a buzz). */
export function crushSteps(v: number): number {
  return Math.max(6, Math.round(Math.pow(2, 8 - clamp(v, 0, 1) * 5.4)));
}

/** Lo-fi: where its top end is rolled off, from 12 kHz down to 2.2 kHz. */
export function crushToneHz(v: number): number {
  return 12000 * Math.pow(2200 / 12000, clamp(v, 0, 1));
}

/** Phaser: one sweep every twelve seconds at the slow end, five a second at the fast end. */
/** Phaser: where its four all-pass stages sit before the sweep moves them, and how sharp each is. */
export const PHASER_STAGES_HZ: readonly number[] = [420, 760, 1280, 2100];
export const PHASER_Q = 0.6;
/** Phaser: how loud the swept copy is beside the dry sound (deepest notches near 1). */
export function phaserWet(v: number): number {
  return 0.45 + clamp(v, 0, 1) * 0.5;
}
/**
 * Phaser: what the dry-plus-swept sum is scaled by. Away from the notches the two copies are in step and
 * add up fully, so this is one over that sum: nothing is ever louder than it went in.
 */
export function phaserTrim(v: number): number {
  return 1 / (1 + phaserWet(v));
}
/** Tremolo: how far the level dips at the bottom of each pulse (0 = not at all, 1 = to silence). */
export function tremDip(v: number): number {
  return 0.15 + clamp(v, 0, 1) * 0.8;
}
/** Width: how loud the late copy is that goes to the left and comes off the right. */
export function widthSide(v: number): number {
  return 0.2 + clamp(v, 0, 1) * 0.6;
}
export function phaserRateHz(v: number): number {
  return 0.08 * Math.pow(5 / 0.08, clamp(v, 0, 1));
}

/** Tremolo: one to fourteen pulses a second. */
export function tremRateHz(v: number): number {
  return 1 * Math.pow(14, clamp(v, 0, 1));
}

/** Noise remover: the level under which the channel closes, in dBFS. */
export function gateThresholdDb(v: number): number {
  return -66 + clamp(v, 0, 1) * 36;
}

/** Noise remover: seconds the channel takes to close once the voice has stopped. */
export function gateFadeSec(v: number): number {
  return 0.03 + clamp(v, 0, 1) * 0.57;
}

/** De-esser: the frequency it listens and cuts at, in Hz. */
export function deessHz(v: number): number {
  return Math.round(3000 * Math.pow(3, clamp(v, 0, 1)));
}

/**
 * De-esser: how much "s" there has to be before it starts working, in dB
 * on the levelled copy of the signal its detector hears (there a sound
 * that is all "s" sits near −24 dB, and the top end of a sung vowel
 * around −45 dB).
 */
export function deessThresholdDb(v: number): number {
  return -28 - clamp(v, 0, 1) * 12;
}

/** De-esser: the most it turns the top end down, in dB. */
export function deessMaxCutDb(v: number): number {
  return 4 + clamp(v, 0, 1) * 12;
}

/** A set of pitch classes as the 12-bit number `tuneNotes` stores. */
export function notesMask(pitchClasses: readonly number[]): number {
  let m = 0;
  for (const pc of pitchClasses) m |= 1 << (((Math.round(pc) % 12) + 12) % 12);
  return m & 0xfff;
}

/** The pitch classes (0 = C) AutoPitch may land on for this rack in this key, ascending. */
export function tunePitchClasses(fx: Pick<DawFx, "tuneKey" | "tuneNotes">, root: number, scale: ScaleId): number[] {
  const all = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  const mask = fx.tuneNotes & 0xfff;
  if (mask) return all.filter((pc) => mask & (1 << pc));
  if (fx.tuneKey === "chromatic") return all;
  const r = ((Math.round(root) % 12) + 12) % 12;
  return SCALES[scale].intervals.map((i) => (r + i) % 12).sort((a, b) => a - b);
}

/** cutoff knob 0..1 → Hz on a log scale. */
export function cutoffHz(v: number): number {
  const t = clamp(v, 0, 1);
  return Math.round(120 * Math.pow(18000 / 120, t));
}

/** low-cut knob 0..1 → Hz (0 = effectively off). */
export function lowCutHz(v: number): number {
  const t = clamp(v, 0, 1);
  return t <= 0.001 ? 10 : Math.round(20 * Math.pow(500 / 20, t));
}

export function delaySteps(div: DelayDiv): number {
  return DELAY_DIVS.find((d) => d.id === div)?.steps ?? 3;
}

// ---------------------------------------------------------------------------
// Project model

export interface DawNote {
  id: string;
  /** midi pitch; on drum tracks the pad pitch (see DRUMS). */
  pitch: number;
  /** steps from the region start */
  start: number;
  /** steps, > 0 */
  length: number;
  velocity: number; // 0..1
}

export interface MidiRegion {
  id: string;
  type: "midi";
  name: string;
  start: number; // steps on the song timeline
  /** Region length on the timeline (steps). Longer than loopLength → the pattern repeats. */
  length: number;
  /** Length of one pass of the pattern (steps). Notes at or past it are parked, not played. */
  loopLength: number;
  notes: DawNote[];
}

export interface AudioRegion {
  id: string;
  type: "audio";
  name: string;
  start: number; // steps on the song timeline
  /** Recording / imported file this region plays (IndexedDB + engine buffer key). */
  clipId: string;
  /** Seconds into the source where the region starts (left trim). */
  offset: number;
  /** Seconds of source the region plays (right trim). */
  dur: number;
  /** Full source duration in seconds. */
  srcDur: number;
  gain: number; // 0..2
  fadeIn: number; // seconds on the timeline
  fadeOut: number;
  /** Semitones, applied by resampling — pitch and length change together. */
  transpose: number;
  reverse: boolean;
  /** Sung round a loop, a recording holds several goes at the same part (1.111.0). Missing for an ordinary one. */
  takes?: RegionTakes;
}

export interface RegionTakes {
  /** where each go begins in the recording, seconds */
  at: number[];
  /** the one that plays */
  on: number;
}

export type DawRegion = MidiRegion | AudioRegion;

export interface DawSynthKnobs {
  tone: number; // 0..1 → filter multiplier
  attack: number; // seconds added 0..0.4
  release: number; // seconds 0.05..2
  detune: number; // cents -50..50
  /** 0..1 → pitch glide between consecutive notes (808 slides), 0 = off. Added 1.106.0. */
  glide: number;
}

export function defaultKnobs(): DawSynthKnobs {
  return { tone: 0.6, attack: 0, release: 0.3, detune: 0, glide: 0 };
}

/** Glide time in seconds for a knob value: 0 = instant, 1 = a lazy 0.4s slide. */
export function glideSeconds(glide: number): number {
  return Math.round(clamp(glide, 0, 1) * 400) / 1000;
}

export type TrackKind = "drums" | "keys" | "audio";

export const DEFAULT_KIT = "trap-999";
export const DEFAULT_PATCH = "chrome-pluck";

export interface DawTrack {
  id: string;
  kind: TrackKind;
  name: string;
  color: string;
  volume: number; // 0..1 (0.8 ≈ unity)
  pan: number; // -1..1
  mute: boolean;
  solo: boolean;
  fx: DawFx;
  /** keys: synth patch id · drums: kit id · audio: "" */
  instrument: string;
  knobs: DawSynthKnobs;
  /** audio: the monitor switch as it was until 1.112.0. Hear myself took its place, and is the person's, not the song's. Kept, so songs and project files read the same everywhere. */
  monitor: boolean;
  /** Automation: per parameter, breakpoints over the song. A parameter with points follows them instead of its knob. */
  auto: Partial<Record<AutoParam, AutoPoint[]>>;
  /** Which automation lane is open under the track ("" = none). */
  autoLane: AutoParam | "";
  regions: DawRegion[];
}

export type AutoParam = "volume" | "pan" | "cutoff" | "reverb" | "delay";

export interface AutoPoint {
  id: string;
  step: number; // position on the song timeline
  value: number; // 0..1, in the knob's own range (pan: 0 = left, 0.5 = centre, 1 = right)
}

export const AUTO_PARAMS: { id: AutoParam; label: string }[] = [
  { id: "volume", label: "Volume" },
  { id: "pan", label: "Pan" },
  { id: "cutoff", label: "Filter" },
  { id: "reverb", label: "Reverb" },
  { id: "delay", label: "Delay" },
];

const MAX_AUTO_POINTS = 400;

/** The points of one lane in time order (empty when the parameter isn't automated). */
export function autoPoints(track: Pick<DawTrack, "auto">, param: AutoParam): AutoPoint[] {
  return track.auto?.[param] ?? [];
}

export function isAutomated(track: Pick<DawTrack, "auto">, param: AutoParam): boolean {
  return autoPoints(track, param).length > 0;
}

/** Value of a lane at a song position: straight lines between points, flat before the first and after the last. Null without points. */
export function autoValueAt(points: readonly AutoPoint[], step: number): number | null {
  const n = points.length;
  if (n === 0) return null;
  if (step <= points[0].step) return points[0].value;
  if (step >= points[n - 1].step) return points[n - 1].value;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid].step <= step) lo = mid;
    else hi = mid;
  }
  const a = points[lo];
  const b = points[hi];
  const span = b.step - a.step;
  if (span <= EPS) return b.value;
  return a.value + ((b.value - a.value) * (step - a.step)) / span;
}

/** The knob value a parameter has when it is not automated, on the lane's 0..1 scale. */
export function autoStatic(track: DawTrack, param: AutoParam): number {
  switch (param) {
    case "volume":
      return clamp(track.volume, 0, 1);
    case "pan":
      return clamp((track.pan + 1) / 2, 0, 1);
    case "cutoff":
      return clamp(track.fx.cutoff, 0, 1);
    case "reverb":
      return track.fx.reverbOn ? clamp(track.fx.reverbAmt, 0, 1) : 0;
    case "delay":
      return track.fx.delayOn ? clamp(track.fx.delayAmt, 0, 1) : 0;
  }
}

/** What the parameter is at a song position: the lane when automated, the knob otherwise. */
export function autoOrStatic(track: DawTrack, param: AutoParam, step: number): number {
  return autoValueAt(autoPoints(track, param), step) ?? autoStatic(track, param);
}

function withLane(track: DawTrack, param: AutoParam, points: AutoPoint[]): DawTrack {
  const auto = { ...track.auto };
  if (points.length) auto[param] = points;
  else delete auto[param];
  return { ...track, auto };
}

const sortPoints = (points: AutoPoint[]) => [...points].sort((a, b) => a.step - b.step);

/** Add a breakpoint (a point already sitting on that step is moved instead). Returns the track and the point's id. */
export function addAutoPoint(track: DawTrack, param: AutoParam, step: number, value: number): { track: DawTrack; id: string } {
  const at = Math.max(0, step);
  const v = clamp(value, 0, 1);
  const points = autoPoints(track, param);
  const same = points.find((p) => Math.abs(p.step - at) < 0.02);
  if (same) return { track: withLane(track, param, points.map((p) => (p.id === same.id ? { ...p, value: v } : p))), id: same.id };
  if (points.length >= MAX_AUTO_POINTS) return { track, id: "" };
  const point: AutoPoint = { id: uid("apt"), step: at, value: v };
  return { track: withLane(track, param, sortPoints([...points, point])), id: point.id };
}

/** Move a breakpoint. It cannot pass its neighbours, so the curve never folds back on itself. */
export function moveAutoPoint(track: DawTrack, param: AutoParam, id: string, step: number, value: number): DawTrack {
  const points = autoPoints(track, param);
  const i = points.findIndex((p) => p.id === id);
  if (i < 0) return track;
  const lo = i > 0 ? points[i - 1].step + 0.02 : 0;
  const hi = i < points.length - 1 ? points[i + 1].step - 0.02 : Number.POSITIVE_INFINITY;
  const next = { ...points[i], step: clamp(step, lo, Math.max(lo, hi)), value: clamp(value, 0, 1) };
  if (next.step === points[i].step && next.value === points[i].value) return track;
  return withLane(track, param, points.map((p, k) => (k === i ? next : p)));
}

export function removeAutoPoint(track: DawTrack, param: AutoParam, id: string): DawTrack {
  const points = autoPoints(track, param);
  if (!points.some((p) => p.id === id)) return track;
  return withLane(track, param, points.filter((p) => p.id !== id));
}

/** Drop a whole lane: the parameter goes back to its knob. */
export function clearAuto(track: DawTrack, param: AutoParam): DawTrack {
  return isAutomated(track, param) ? withLane(track, param, []) : track;
}

function sanitizeAuto(raw: unknown): Partial<Record<AutoParam, AutoPoint[]>> {
  const out: Partial<Record<AutoParam, AutoPoint[]>> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const { id } of AUTO_PARAMS) {
    const list = (raw as Record<string, unknown>)[id];
    if (!Array.isArray(list)) continue;
    const points: AutoPoint[] = [];
    const seen = new Set<string>();
    for (const rp of list as Partial<AutoPoint>[]) {
      if (!rp || typeof rp.step !== "number" || typeof rp.value !== "number" || !Number.isFinite(rp.step) || !Number.isFinite(rp.value)) continue;
      let pid = typeof rp.id === "string" && rp.id ? rp.id.slice(0, 60) : uid("apt");
      if (seen.has(pid)) pid = uid("apt");
      seen.add(pid);
      points.push({ id: pid, step: clamp(rp.step, 0, MAX_BARS * 28), value: clamp(rp.value, 0, 1) });
      if (points.length >= MAX_AUTO_POINTS) break;
    }
    if (points.length) out[id] = sortPoints(points);
  }
  return out;
}

export interface DawLoop {
  on: boolean;
  start: number; // steps
  end: number; // steps, > start
}

export interface DawMaster {
  volume: number; // 0..1
  /** Mastering preset id (dawSounds.MASTER_PRESETS). */
  preset: string;
}

export interface DawProject {
  version: 2;
  id: string;
  name: string;
  bpm: number;
  root: number; // pitch class 0..11
  scale: ScaleId;
  beatsPerBar: number; // 2..7 quarter-note beats
  /** Visible arrangement length in bars; grows with content. */
  lengthBars: number;
  loop: DawLoop;
  metronome: boolean;
  countIn: boolean;
  master: DawMaster;
  tracks: DawTrack[];
  lyrics: string;
  /** when each sung line begins, in steps (1.111.0, dawLyrics.ts); missing until lines were timed */
  lyricTimes?: LyricTimes;
  /** Named song sections over the bar timeline (1.106.0, dawSections.ts). */
  sections: DawSection[];
  createdAt: number;
  updatedAt: number;
  /** The song is locked (1.111.0, dawLock.ts): everything but its name and tempo is sealed in here, and `tracks` is empty. */
  lock?: SongLock;
}

export function stepsPerBar(p: Pick<DawProject, "beatsPerBar">): number {
  return clamp(Math.round(p.beatsPerBar) || 4, 2, 7) * STEPS_PER_BEAT;
}

export function songSteps(p: Pick<DawProject, "beatsPerBar" | "lengthBars">): number {
  return clamp(Math.round(p.lengthBars) || MIN_BARS, 1, MAX_BARS) * stepsPerBar(p);
}

export function stepDurSec(bpm: number): number {
  return 60 / clampBpm(bpm) / STEPS_PER_BEAT;
}

export function stepsToSec(steps: number, bpm: number): number {
  return steps * stepDurSec(bpm);
}

export function secToSteps(sec: number, bpm: number): number {
  return sec / stepDurSec(bpm);
}

/** Region length on the timeline in steps (audio depends on tempo + transpose). */
export function regionLength(p: Pick<DawProject, "bpm">, r: DawRegion): number {
  if (r.type === "midi") return r.length;
  return secToSteps(r.dur / transposeRate(r.transpose), p.bpm);
}

export function regionEnd(p: Pick<DawProject, "bpm">, r: DawRegion): number {
  return r.start + regionLength(p, r);
}

/** Step where the last region ends (0 for an empty project). */
export function contentEndStep(p: DawProject): number {
  let end = 0;
  for (const t of p.tracks) for (const r of t.regions) end = Math.max(end, regionEnd(p, r));
  return end;
}

/** Grow (never shrink) the arrangement so content + `padBars` of room fits. */
export function fitLength(p: DawProject, padBars = 4): DawProject {
  const spb = stepsPerBar(p);
  const need = clamp(Math.ceil(contentEndStep(p) / spb) + padBars, MIN_BARS, MAX_BARS);
  return need > p.lengthBars ? { ...p, lengthBars: need } : p;
}

/** Position display: step → 1-based bar / beat / 16th. */
export function stepToBarBeat(step: number, spb = STEPS_PER_BAR): { bar: number; beat: number; sixteenth: number } {
  const s = Math.max(0, Math.floor(step + EPS));
  const inBar = s % spb;
  return {
    bar: Math.floor(s / spb) + 1,
    beat: Math.floor(inBar / STEPS_PER_BEAT) + 1,
    sixteenth: (inBar % STEPS_PER_BEAT) + 1,
  };
}

export function formatPosition(step: number, spb = STEPS_PER_BAR): string {
  const { bar, beat, sixteenth } = stepToBarBeat(step, spb);
  return `${bar}.${beat}.${sixteenth}`;
}

/** seconds → m:ss.d */
export function formatTime(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  const whole = Math.floor(rest);
  const tenth = Math.floor((rest - whole) * 10);
  return `${m}:${whole < 10 ? "0" : ""}${whole}.${tenth}`;
}

export type GridId = "bar" | "1/2" | "1/4" | "1/8" | "1/16" | "1/32" | "1/8t" | "1/16t" | "off";
export const GRIDS: { id: GridId; label: string }[] = [
  { id: "bar", label: "Bar" },
  { id: "1/2", label: "1/2" },
  { id: "1/4", label: "1/4" },
  { id: "1/8", label: "1/8" },
  { id: "1/16", label: "1/16" },
  { id: "1/32", label: "1/32" },
  { id: "1/8t", label: "1/8 T" },
  { id: "1/16t", label: "1/16 T" },
  { id: "off", label: "Off" },
];

/** Grid size in steps (0 = free). */
export function gridSteps(grid: GridId, spb = STEPS_PER_BAR): number {
  switch (grid) {
    case "bar":
      return spb;
    case "1/2":
      return 8;
    case "1/4":
      return 4;
    case "1/8":
      return 2;
    case "1/16":
      return 1;
    case "1/32":
      return 0.5;
    case "1/8t":
      return 4 / 3;
    case "1/16t":
      return 2 / 3;
    default:
      return 0;
  }
}

export function snapStep(step: number, grid: number): number {
  if (!(grid > 0)) return step;
  const v = Math.round(step / grid) * grid;
  return Math.round(v * 1e4) / 1e4;
}

export function floorStep(step: number, grid: number): number {
  if (!(grid > 0)) return step;
  const v = Math.floor(step / grid + EPS) * grid;
  return Math.round(v * 1e4) / 1e4;
}

export const TRACK_COLORS = [
  "#FF3B30", // signal red
  "#FF8A1F", // amber
  "#FFC83D", // gold
  "#7DDB4A", // lime
  "#22C9A5", // teal
  "#3FA9F5", // sky
  "#6E7BFF", // indigo
  "#B36BFF", // violet
  "#FF5FA2", // pink
  "#C9C2B8", // bone
];

export const KIND_LABEL: Record<TrackKind, string> = { drums: "Drums", keys: "Instrument", audio: "Voice / Audio" };

export function createTrack(kind: TrackKind, index = 0, name?: string): DawTrack {
  return {
    id: uid("trk"),
    kind,
    name: name ?? (kind === "drums" ? "Drums" : kind === "keys" ? "Keys" : "Vocals"),
    color: TRACK_COLORS[index % TRACK_COLORS.length],
    volume: 0.8,
    pan: 0,
    mute: false,
    solo: false,
    fx: defaultFx(),
    instrument: kind === "drums" ? DEFAULT_KIT : kind === "keys" ? DEFAULT_PATCH : "",
    knobs: defaultKnobs(),
    monitor: false,
    auto: {},
    autoLane: "",
    regions: [],
  };
}

export function createMidiRegion(start: number, length: number, name = "Pattern", notes: DawNote[] = []): MidiRegion {
  return { id: uid("rgn"), type: "midi", name, start: Math.max(0, start), length, loopLength: length, notes };
}

export function createAudioRegion(start: number, clipId: string, srcDur: number, name = "Take"): AudioRegion {
  return {
    id: uid("rgn"),
    type: "audio",
    name,
    start: Math.max(0, start),
    clipId,
    offset: 0,
    dur: srcDur,
    srcDur,
    gain: 1,
    fadeIn: 0,
    fadeOut: 0,
    transpose: 0,
    reverse: false,
  };
}

/**
 * What a recording made round a loop holds: how many goes, and how long the recording is to be for all of them to be whole.
 * The last one counts when enough of it was sung; the moment it takes to press stop doesn't.
 */
export function goesIn(seconds: number, round: number): { count: number; whole: number; seconds: number } {
  if (!(round > 0) || !(seconds > 0)) return { count: 1, whole: 0, seconds };
  const whole = Math.floor(seconds / round + 0.004);
  if (whole === 0) return { count: 1, whole: 0, seconds };
  const count = whole + (seconds - whole * round >= round * 0.35 ? 1 : 0);
  return { count, whole, seconds: count * round };
}

/** The same place on the timeline, played by another go. Trims stay as they are. */
export function pickTake(r: AudioRegion, i: number): AudioRegion {
  const t = r.takes;
  if (!t || t.at[i] === undefined || i === t.on) return r;
  const by = (t.at[i] - t.at[t.on]) * (r.reverse ? -1 : 1);
  const offset = clamp(r.offset + by, 0, Math.max(0, r.srcDur - MIN_AUDIO_SEC));
  return { ...r, offset, dur: Math.min(r.dur, r.srcDur - offset), takes: { ...t, on: i } };
}

function sanitizeTakes(raw: unknown, srcDur: number): RegionTakes | undefined {
  const t = raw as Partial<RegionTakes> | null | undefined;
  if (!t || !Array.isArray(t.at)) return undefined;
  const at = t.at.filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v < srcDur).slice(0, 100);
  if (at.length < 2 || at.length !== Math.min(100, t.at.length)) return undefined;
  return { at, on: clamp(Math.round(num(t.on, 0)), 0, at.length - 1) };
}

export function createNote(pitch: number, start: number, length = 1, velocity = 0.85): DawNote {
  return { id: uid("nte"), pitch, start, length, velocity };
}

export function createProject(name: string, bpm = 120, root = 9, scale: ScaleId = "minor", beatsPerBar = 4): DawProject {
  const now = Date.now();
  const bpb = clamp(Math.round(beatsPerBar) || 4, 2, 7);
  return {
    version: 2,
    id: uid("prj"),
    name: name.trim().slice(0, 60) || "Untitled 999",
    bpm: clampBpm(bpm),
    root: ((Math.round(root) % 12) + 12) % 12,
    scale: SCALES[scale] ? scale : "minor",
    beatsPerBar: bpb,
    lengthBars: 16,
    loop: { on: false, start: 0, end: 4 * bpb * STEPS_PER_BEAT },
    metronome: false,
    countIn: true,
    master: { volume: 0.85, preset: "balanced" },
    tracks: [],
    lyrics: "",
    sections: [],
    createdAt: now,
    updatedAt: now,
  };
}

// ---------------------------------------------------------------------------
// Sequencer: which events fire inside a window of the song

export interface NoteEvent {
  trackId: string;
  regionId: string;
  pitch: number;
  /** absolute song step */
  step: number;
  /** steps, already clipped to the region end */
  length: number;
  velocity: number;
}

export interface AudioEvent {
  trackId: string;
  region: AudioRegion;
  /** absolute song step where playback (re)starts */
  step: number;
  /** timeline seconds of the region already elapsed at `step` (mid-region starts) */
  skipSec: number;
}

/** A track is audible unless muted, or any track is solo'd and this isn't. */
export function trackAudible(tracks: DawTrack[], track: DawTrack): boolean {
  if (track.mute) return false;
  const anySolo = tracks.some((t) => t.solo);
  if (anySolo && !track.solo) return false;
  return true;
}

/** Notes of one MIDI region whose (looped) start lands in [from, to). */
export function regionNotesInWindow(trackId: string, r: MidiRegion, from: number, to: number, out: NoteEvent[] = []): NoteEvent[] {
  const len = r.length;
  const loop = Math.max(EPS * 10, Math.min(r.loopLength, 1e9));
  if (len <= 0 || to <= r.start || from >= r.start + len) return out;
  for (const n of r.notes) {
    if (n.start < 0 || n.start >= loop - EPS) continue;
    const firstK = Math.max(0, Math.ceil((from - r.start - n.start) / loop - EPS));
    for (let k = firstK; ; k++) {
      const rel = k * loop + n.start;
      if (rel >= len - EPS) break;
      const abs = r.start + rel;
      if (abs >= to - EPS) break;
      if (abs < from - EPS) continue;
      out.push({
        trackId,
        regionId: r.id,
        pitch: n.pitch,
        step: abs,
        length: Math.max(0.05, Math.min(n.length, len - rel)),
        velocity: n.velocity,
      });
    }
  }
  return out;
}

/**
 * Everything that starts inside [from, to) — notes and audio region starts.
 * Muted / un-solo'd tracks are skipped unless `all` is set (the live engine
 * keeps them running silently so un-muting is instant).
 */
export function collectEvents(p: DawProject, from: number, to: number, all = false): { notes: NoteEvent[]; audio: AudioEvent[] } {
  const notes: NoteEvent[] = [];
  const audio: AudioEvent[] = [];
  for (const track of p.tracks) {
    if (!all && !trackAudible(p.tracks, track)) continue;
    for (const r of track.regions) {
      if (r.type === "midi") {
        if (track.kind !== "audio") regionNotesInWindow(track.id, r, from, to, notes);
      } else if (track.kind === "audio" && r.start >= from - EPS && r.start < to - EPS) {
        audio.push({ trackId: track.id, region: r, step: r.start, skipSec: 0 });
      }
    }
  }
  notes.sort((a, b) => a.step - b.step);
  return { notes, audio };
}

/** Audio regions already running at `step` (playback starting mid-region). */
export function audioCoveringStep(p: DawProject, step: number, all = false): AudioEvent[] {
  const out: AudioEvent[] = [];
  for (const track of p.tracks) {
    if (track.kind !== "audio" || (!all && !trackAudible(p.tracks, track))) continue;
    for (const r of track.regions) {
      if (r.type !== "audio") continue;
      if (r.start < step - EPS && regionEnd(p, r) > step + EPS) {
        out.push({ trackId: track.id, region: r, step, skipSec: stepsToSec(step - r.start, p.bpm) });
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Region edits (pure — callers swap the results into the project)

function reId(n: DawNote): DawNote {
  return { ...n, id: uid("nte") };
}

/** Bake a looping MIDI region into plain notes so it can be cut or trimmed. */
export function unrollMidi(r: MidiRegion): MidiRegion {
  if (r.loopLength >= r.length - EPS) {
    return { ...r, loopLength: r.length, notes: r.notes.filter((n) => n.start < r.length - EPS) };
  }
  const evs = regionNotesInWindow("", r, r.start, r.start + r.length);
  return {
    ...r,
    loopLength: r.length,
    notes: evs.map((e) => ({ id: uid("nte"), pitch: e.pitch, start: e.step - r.start, length: e.length, velocity: e.velocity })),
  };
}

/** Deep copy with fresh ids (region + notes). */
export function cloneRegion<T extends DawRegion>(r: T, patch: Partial<T> = {}): T {
  if (r.type === "midi") {
    const m = r as MidiRegion;
    return { ...m, notes: m.notes.map(reId), ...(patch as Partial<MidiRegion>), id: uid("rgn") } as T;
  }
  return { ...r, ...patch, id: uid("rgn") };
}

/** Cut a region at an absolute song step. Null when the step isn't strictly inside it. */
export function splitRegion(p: Pick<DawProject, "bpm">, r: DawRegion, atStep: number): [DawRegion, DawRegion] | null {
  const len = regionLength(p, r);
  const rel = atStep - r.start;
  if (rel <= 0.01 || rel >= len - 0.01) return null;
  if (r.type === "midi") {
    const flat = unrollMidi(r);
    const left: MidiRegion = {
      ...flat,
      length: rel,
      loopLength: rel,
      notes: flat.notes.filter((n) => n.start < rel - EPS).map((n) => ({ ...n, length: Math.min(n.length, rel - n.start) })),
    };
    const right: MidiRegion = {
      ...flat,
      id: uid("rgn"),
      start: atStep,
      length: len - rel,
      loopLength: len - rel,
      notes: flat.notes.filter((n) => n.start >= rel - EPS).map((n) => ({ ...reId(n), start: Math.max(0, n.start - rel) })),
    };
    return [left, right];
  }
  const rate = transposeRate(r.transpose);
  const srcSec = stepsToSec(rel, p.bpm) * rate;
  const left: AudioRegion = { ...r, dur: srcSec, fadeOut: 0 };
  const right: AudioRegion = { ...r, id: uid("rgn"), start: atStep, offset: r.offset + srcSec, dur: r.dur - srcSec, fadeIn: 0 };
  return [left, right];
}

const MIN_MIDI_LEN = 0.25;
const MIN_AUDIO_SEC = 0.03;

/** Drag the right edge to `newEnd` (absolute step). MIDI loops past its pattern; audio stops at the source end. */
export function resizeRegionEnd(p: Pick<DawProject, "bpm">, r: DawRegion, newEnd: number): DawRegion {
  if (r.type === "midi") return { ...r, length: Math.max(MIN_MIDI_LEN, newEnd - r.start) };
  const rate = transposeRate(r.transpose);
  const wantSec = stepsToSec(Math.max(0, newEnd - r.start), p.bpm) * rate;
  const dur = clamp(wantSec, MIN_AUDIO_SEC, Math.max(MIN_AUDIO_SEC, r.srcDur - r.offset));
  return { ...r, dur, fadeOut: Math.min(r.fadeOut, dur / rate), fadeIn: Math.min(r.fadeIn, dur / rate) };
}

/** Drag the left edge to `newStart` (absolute step), keeping the right edge where it is. */
export function trimRegionStart(p: Pick<DawProject, "bpm">, r: DawRegion, newStart: number): DawRegion {
  const end = regionEnd(p, r);
  if (r.type === "midi") {
    const start = clamp(newStart, 0, end - MIN_MIDI_LEN);
    const delta = start - r.start;
    if (Math.abs(delta) < EPS) return r;
    const flat = unrollMidi(r);
    const length = end - start;
    const notes =
      delta > 0
        ? flat.notes.filter((n) => n.start >= delta - EPS).map((n) => ({ ...n, start: Math.max(0, n.start - delta) }))
        : flat.notes.map((n) => ({ ...n, start: n.start - delta }));
    return { ...flat, start, length, loopLength: length, notes };
  }
  const rate = transposeRate(r.transpose);
  const minStart = r.start - secToSteps(r.offset / rate, p.bpm); // can't reveal audio before the source start
  const maxStart = end - secToSteps(MIN_AUDIO_SEC / rate, p.bpm);
  const start = clamp(newStart, Math.max(0, minStart), maxStart);
  const deltaSrc = stepsToSec(start - r.start, p.bpm) * rate;
  const offset = Math.max(0, r.offset + deltaSrc);
  const dur = Math.max(MIN_AUDIO_SEC, r.dur - (offset - r.offset));
  return { ...r, start, offset, dur, fadeIn: Math.min(r.fadeIn, dur / rate) };
}

/** Longest note end in a pattern, rounded up to whole bars (min one bar). */
export function patternBars(notes: DawNote[], spb = STEPS_PER_BAR): number {
  let end = 0;
  for (const n of notes) end = Math.max(end, n.start + Math.min(n.length, 0.5));
  return Math.max(1, Math.ceil((end - EPS) / spb));
}

// ---------------------------------------------------------------------------
// Note tools

/** Snap note starts to a grid. strength 1 = hard quantize, 0.5 = halfway. */
export function quantizeNotes(notes: DawNote[], grid: number, strength = 1): DawNote[] {
  if (!(grid > 0)) return notes;
  const s = clamp(strength, 0, 1);
  return notes.map((n) => {
    const target = Math.round(n.start / grid) * grid;
    const start = Math.max(0, Math.round((n.start + (target - n.start) * s) * 1e4) / 1e4);
    return { ...n, start };
  });
}

export function transposeNotes(notes: DawNote[], semitones: number): DawNote[] {
  return notes.map((n) => ({ ...n, pitch: clamp(Math.round(n.pitch + semitones), 0, 127) }));
}

export function snapNotesToScale(notes: DawNote[], root: number, scale: ScaleId): DawNote[] {
  return notes.map((n) => ({ ...n, pitch: snapToScale(n.pitch, root, scale) }));
}

/** Drop exact duplicates (same pitch + start) — a recorded overdub often doubles notes. */
export function dedupeNotes(notes: DawNote[]): DawNote[] {
  const seen = new Set<string>();
  const out: DawNote[] = [];
  for (const n of notes) {
    const key = `${n.pitch}@${Math.round(n.start * 100)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(n);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Serialization, validation and 1.x migration

const num = (v: unknown, fb: number): number => (typeof v === "number" && Number.isFinite(v) ? v : fb);
const str = (v: unknown, fb: string, max = 80): string => (typeof v === "string" && v ? v.slice(0, max) : fb);

function sanitizeFx(raw: unknown): DawFx {
  const d = defaultFx();
  if (!raw || typeof raw !== "object") return d;
  const r = raw as Partial<DawFx>;
  const n01 = (v: unknown, fb: number) => clamp(num(v, fb), 0, 1);
  const n11 = (v: unknown) => clamp(num(v, 0), -1, 1);
  return {
    preset: str(r.preset, "", 40),
    lowCut: n01(r.lowCut, d.lowCut),
    eqLow: n11(r.eqLow),
    eqMid: n11(r.eqMid),
    eqHigh: n11(r.eqHigh),
    compOn: !!r.compOn,
    compAmt: n01(r.compAmt, d.compAmt),
    driveOn: !!r.driveOn,
    driveAmt: n01(r.driveAmt, d.driveAmt),
    cutoff: n01(r.cutoff, d.cutoff),
    reso: n01(r.reso, d.reso),
    chorusOn: !!r.chorusOn,
    chorusAmt: n01(r.chorusAmt, d.chorusAmt),
    delayOn: !!r.delayOn,
    delayAmt: n01(r.delayAmt, d.delayAmt),
    delayDiv: DELAY_DIVS.some((x) => x.id === r.delayDiv) ? (r.delayDiv as DelayDiv) : d.delayDiv,
    delayFb: clamp(num(r.delayFb, d.delayFb), 0, 0.9),
    reverbOn: !!r.reverbOn,
    reverbAmt: n01(r.reverbAmt, d.reverbAmt),
    reverbType: REVERB_TYPES.some((x) => x.id === r.reverbType) ? (r.reverbType as ReverbType) : d.reverbType,
    tuneOn: !!r.tuneOn,
    tuneStyle: TUNE_STYLES.some((x) => x.id === r.tuneStyle) ? (r.tuneStyle as TuneStyle) : d.tuneStyle,
    tuneAmt: n01(r.tuneAmt, d.tuneAmt),
    tuneSpeed: n01(r.tuneSpeed, d.tuneSpeed),
    tuneKey: r.tuneKey === "chromatic" ? "chromatic" : "song",
    tuneNotes: Math.round(clamp(num(r.tuneNotes, 0), 0, 0xfff)) & 0xfff,
    tuneDetune: Math.round(clamp(num(r.tuneDetune, 0), -50, 50)),
    // racks saved before 1.103.0 have no switch for these two: they were always on
    eqOn: r.eqOn === undefined ? true : !!r.eqOn,
    filterOn: r.filterOn === undefined ? true : !!r.filterOn,
    gateOn: !!r.gateOn,
    gateAmt: n01(r.gateAmt, d.gateAmt),
    gateFade: n01(r.gateFade, d.gateFade),
    deessOn: !!r.deessOn,
    deessAmt: n01(r.deessAmt, d.deessAmt),
    deessTone: n01(r.deessTone, d.deessTone),
    crushOn: !!r.crushOn,
    crushAmt: n01(r.crushAmt, d.crushAmt),
    phaserOn: !!r.phaserOn,
    phaserAmt: n01(r.phaserAmt, d.phaserAmt),
    phaserRate: n01(r.phaserRate, d.phaserRate),
    tremOn: !!r.tremOn,
    tremAmt: n01(r.tremAmt, d.tremAmt),
    tremRate: n01(r.tremRate, d.tremRate),
    widthOn: !!r.widthOn,
    widthAmt: n01(r.widthAmt, d.widthAmt),
    toyOn: !!r.toyOn,
    toyAmt: n01(r.toyAmt, d.toyAmt),
    toyTone: n01(r.toyTone, d.toyTone),
    tapeOn: !!r.tapeOn,
    tapeAge: n01(r.tapeAge, d.tapeAge),
    tapeWobble: n01(r.tapeWobble, d.tapeWobble),
    tapeHiss: n01(r.tapeHiss, d.tapeHiss),
    halfOn: !!r.halfOn,
    halfLen: HALF_LENS.some((l) => l.id === r.halfLen) ? (r.halfLen as HalfLen) : d.halfLen,
    halfMix: n01(r.halfMix, d.halfMix),
    chopOn: !!r.chopOn,
    chopPattern: CHOP_PATTERNS.some((c) => c.id === r.chopPattern) ? (r.chopPattern as ChopPatternId) : d.chopPattern,
    chopDepth: n01(r.chopDepth, d.chopDepth),
    chopSmooth: n01(r.chopSmooth, d.chopSmooth),
  };
}

/** Public form of the rack sanitizer, for presets that arrive from other people. */
export function cleanFx(raw: unknown): DawFx {
  return sanitizeFx(raw);
}

function sanitizeNotes(raw: unknown, maxPitch = 127): DawNote[] {
  const out: DawNote[] = [];
  if (!Array.isArray(raw)) return out;
  for (const rn of raw as Partial<DawNote>[]) {
    if (!rn || typeof rn.pitch !== "number" || typeof rn.start !== "number") continue;
    if (!Number.isFinite(rn.pitch) || !Number.isFinite(rn.start)) continue;
    out.push({
      id: str(rn.id, "", 60) || uid("nte"),
      pitch: clamp(Math.round(rn.pitch), 0, maxPitch),
      start: Math.max(0, rn.start),
      length: clamp(num(rn.length, 1), 0.05, 4096),
      velocity: clamp(num(rn.velocity, 0.85), 0.05, 1),
    });
    if (out.length >= 20000) break;
  }
  return out;
}

function sanitizeRegion(raw: unknown, kind: TrackKind): DawRegion | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<MidiRegion> & Partial<AudioRegion>;
  const id = str(r.id, "", 60) || uid("rgn");
  const start = Math.max(0, num(r.start, 0));
  if (r.type === "audio") {
    if (kind !== "audio" || typeof r.clipId !== "string" || !r.clipId) return null;
    const srcDur = Math.max(MIN_AUDIO_SEC, num(r.srcDur, num(r.dur, 1)));
    const offset = clamp(num(r.offset, 0), 0, Math.max(0, srcDur - MIN_AUDIO_SEC));
    const dur = clamp(num(r.dur, srcDur), MIN_AUDIO_SEC, srcDur - offset);
    const takes = sanitizeTakes(r.takes, srcDur);
    return {
      id,
      type: "audio",
      name: str(r.name, "Take", 60),
      start,
      clipId: r.clipId.slice(0, 80),
      offset,
      dur,
      srcDur,
      gain: clamp(num(r.gain, 1), 0, 2),
      fadeIn: clamp(num(r.fadeIn, 0), 0, 30),
      fadeOut: clamp(num(r.fadeOut, 0), 0, 30),
      transpose: clamp(Math.round(num(r.transpose, 0)), -24, 24),
      reverse: !!r.reverse,
      ...(takes ? { takes } : {}),
    };
  }
  if (kind === "audio") return null;
  const length = clamp(num(r.length, STEPS_PER_BAR), MIN_MIDI_LEN, MAX_BARS * 28);
  return {
    id,
    type: "midi",
    name: str(r.name, "Pattern", 60),
    start,
    length,
    loopLength: clamp(num(r.loopLength, length), MIN_MIDI_LEN, MAX_BARS * 28),
    notes: sanitizeNotes(r.notes),
  };
}

// -- 1.x shapes (one loop per project; drums as step rows, keys as notes, audio as clips)

type V1Drum = "kick" | "snare" | "clap" | "hat" | "ohat" | "rim" | "tom" | "crash";
const V1_DRUM_PITCH: Record<V1Drum, number> = { kick: 36, snare: 38, clap: 39, hat: 42, ohat: 46, rim: 37, tom: 41, crash: 49 };

interface V1Track {
  steps?: Partial<Record<V1Drum, unknown>>;
  notes?: unknown;
  clips?: unknown;
  preset?: unknown;
  polish?: unknown;
}

function migrateV1Regions(raw: V1Track, kind: TrackKind, loopSteps: number): DawRegion[] {
  if (kind === "drums") {
    const notes: DawNote[] = [];
    for (const d of Object.keys(V1_DRUM_PITCH) as V1Drum[]) {
      const row = raw.steps?.[d];
      if (!Array.isArray(row)) continue;
      for (let i = 0; i < Math.min(loopSteps, row.length); i++) {
        if (row[i]) notes.push(createNote(V1_DRUM_PITCH[d], i, 1, 0.9));
      }
    }
    return notes.length ? [createMidiRegion(0, loopSteps, "Pattern", notes)] : [];
  }
  if (kind === "keys") {
    const notes = sanitizeNotes(raw.notes).filter((n) => n.start < loopSteps);
    return notes.length ? [createMidiRegion(0, loopSteps, "Pattern", notes)] : [];
  }
  const out: DawRegion[] = [];
  if (Array.isArray(raw.clips)) {
    for (const rc of raw.clips as { id?: unknown; name?: unknown; startStep?: unknown; durationSec?: unknown; transpose?: unknown }[]) {
      if (!rc || typeof rc.id !== "string" || !rc.id) continue;
      const srcDur = Math.max(MIN_AUDIO_SEC, num(rc.durationSec, 1));
      out.push({
        ...createAudioRegion(Math.max(0, num(rc.startStep, 0)), rc.id, srcDur, str(rc.name, "Take", 60)),
        id: `rgn_${rc.id}`,
        transpose: clamp(Math.round(num(rc.transpose, 0)), -24, 24),
      });
    }
  }
  return out;
}

function sanitizeTrack(raw: unknown, index: number, v1LoopSteps: number | null): DawTrack | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<DawTrack> & V1Track;
  const kind: TrackKind = r.kind === "drums" || r.kind === "audio" ? r.kind : "keys";
  const k = (r.knobs ?? {}) as Partial<DawSynthKnobs>;
  const fx = sanitizeFx(r.fx);
  let regions: DawRegion[] = [];
  if (v1LoopSteps !== null) {
    regions = migrateV1Regions(r, kind, v1LoopSteps);
    // 1.x "vocal polish" was a presence lift + chorus sheen — keep the sound as plain rack settings.
    const polish = clamp(num(r.polish, 0), 0, 1);
    if (kind === "audio" && polish > 0.02) {
      fx.eqHigh = Math.max(fx.eqHigh, polish * 0.5);
      if (!fx.chorusOn) {
        fx.chorusOn = true;
        fx.chorusAmt = polish * 0.55;
      }
    }
    if (kind === "audio") fx.lowCut = Math.max(fx.lowCut, 0.36);
  } else if (Array.isArray(r.regions)) {
    for (const rr of r.regions) {
      const sr = sanitizeRegion(rr, kind);
      if (sr) regions.push(sr);
      if (regions.length >= 2000) break;
    }
  }
  const legacyPreset = typeof r.preset === "string" && r.preset ? r.preset : "";
  return {
    id: str(r.id, "", 60) || uid("trk"),
    kind,
    name: str(r.name, "Track", 40),
    color: str(r.color, TRACK_COLORS[index % TRACK_COLORS.length], 20),
    volume: clamp(num(r.volume, 0.8), 0, 1),
    pan: clamp(num(r.pan, 0), -1, 1),
    mute: !!r.mute,
    solo: !!r.solo,
    fx,
    instrument: kind === "audio" ? "" : str(r.instrument, legacyPreset || (kind === "drums" ? DEFAULT_KIT : DEFAULT_PATCH), 40),
    knobs: {
      tone: clamp(num(k.tone, 0.6), 0, 1),
      attack: clamp(num(k.attack, 0), 0, 0.4),
      release: clamp(num(k.release, 0.3), 0.05, 2),
      detune: clamp(num(k.detune, 0), -50, 50),
      glide: clamp(num(k.glide, 0), 0, 1),
    },
    monitor: !!r.monitor,
    auto: sanitizeAuto(r.auto),
    autoLane: AUTO_PARAMS.some((x) => x.id === r.autoLane) ? (r.autoLane as AutoParam) : "",
    regions,
  };
}

export function sanitizeProject(raw: unknown): DawProject | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<DawProject> & { bars?: unknown };
  if (typeof r.id !== "string" || !r.id) return null;
  const isV1 = (r.version as number | undefined) !== 2;
  const beatsPerBar = isV1 ? 4 : clamp(Math.round(num(r.beatsPerBar, 4)) || 4, 2, 7);
  const spb = beatsPerBar * STEPS_PER_BEAT;
  const v1Bars = clamp(Math.round(num(r.bars, 4)) || 4, 1, 8);
  const v1LoopSteps = isV1 ? v1Bars * spb : null;
  const tracks: DawTrack[] = [];
  if (Array.isArray(r.tracks)) {
    r.tracks.forEach((t, i) => {
      if (tracks.length >= 64) return;
      const st = sanitizeTrack(t, i, v1LoopSteps);
      if (st) tracks.push(st);
    });
  }
  const bpm = clampBpm(num(r.bpm, 120));
  const lengthBars = clamp(Math.round(num(r.lengthBars, isV1 ? Math.max(MIN_BARS, v1Bars) : 16)) || 16, MIN_BARS, MAX_BARS);
  const rawLoop = (r.loop ?? {}) as Partial<DawLoop>;
  let loop: DawLoop;
  if (isV1) {
    // A 1.x project *was* its loop — keep it cycling exactly as before.
    loop = { on: true, start: 0, end: v1LoopSteps ?? spb * 4 };
  } else {
    const ls = clamp(num(rawLoop.start, 0), 0, MAX_BARS * 28);
    const le = Math.max(ls + 1, num(rawLoop.end, ls + spb * 4));
    loop = { on: !!rawLoop.on, start: ls, end: le };
  }
  const m = (r.master ?? {}) as Partial<DawMaster>;
  const project: DawProject = {
    version: 2,
    id: r.id.slice(0, 80),
    name: typeof r.name === "string" && r.name.trim() ? r.name.slice(0, 60) : "Untitled 999",
    bpm,
    root: ((Math.round(num(r.root, 9)) % 12) + 12) % 12,
    scale: typeof r.scale === "string" && r.scale in SCALES ? (r.scale as ScaleId) : "minor",
    beatsPerBar,
    lengthBars,
    loop,
    metronome: !!r.metronome,
    countIn: isV1 ? true : r.countIn !== false,
    master: { volume: clamp(num(m.volume, 0.85), 0, 1), preset: str(m.preset, "balanced", 40) },
    tracks,
    lyrics: typeof r.lyrics === "string" ? r.lyrics.slice(0, 20000) : "",
    sections: sanitizeSections((r as { sections?: unknown }).sections, lengthBars),
    createdAt: num(r.createdAt, Date.now()),
    updatedAt: num(r.updatedAt, Date.now()),
  };
  const lock = readLock(r.lock);
  if (lock) return { ...project, tracks: [], sections: [], lyrics: "", lock }; // what is in it is only in the seal
  const lyricTimes = cleanTimes(r.lyricTimes);
  if (lyricTimes) project.lyricTimes = lyricTimes;
  return fitLength(project, isV1 ? 0 : 2);
}

/**
 * How a song is written where an older 999 Studio may read it: the device's storage and the account (1.111.0). An older
 * one would take a locked song for an empty one, and save that over it. Wrapped like this it has no id at the top, which
 * every version answers by leaving the row alone.
 */
export const wrapStored = (p: DawProject): Record<string, unknown> => (p.lock ? { locked: p } : { ...p });
export const unwrapStored = (raw: unknown): unknown => (raw && typeof raw === "object" && "locked" in raw ? (raw as { locked: unknown }).locked : raw);

export function serializeProject(p: DawProject): string {
  return JSON.stringify(p);
}

export function parseProject(json: string): DawProject | null {
  try {
    return sanitizeProject(JSON.parse(json));
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Project files (added in 1.98.0, kept in 2.0)
//
// A small JSON envelope around one or more projects, for backing up every
// song at once. Recordings are NOT in it — their audio lives in the
// device's storage (and in the cloud once sync is on) — so an imported song
// keeps its parts, notes and mix, and its takes show as missing until the
// audio is on that device. The project file of dawProjectFile.ts
// (.999studio, 1.109.0) is the one that carries a song's recordings.

export type DawBundle = { app: "999-studio"; version: 1; exportedAt: number; projects: DawProject[] };

export function exportProjectsBundle(projects: readonly DawProject[]): string {
  const bundle: DawBundle = { app: "999-studio", version: 1, exportedAt: Date.now(), projects: projects.map((p) => JSON.parse(serializeProject(p)) as DawProject) };
  return JSON.stringify(bundle, null, 2);
}

/**
 * Read an exported project file — the envelope above, a bare list, or a
 * single bare project, from 1.x or 2.0 — back into clean projects. Imported
 * projects get FRESH ids so an import can never overwrite a project that is
 * already on the device. Returns null when the text isn't a project file at
 * all; `skipped` counts entries that could not be read.
 */
export function parseProjectsBundle(json: string): { projects: DawProject[]; skipped: number } | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  let list: unknown[] | null = null;
  if (raw && typeof raw === "object" && "app" in raw && (raw as DawBundle).app !== "999-studio") return null;
  if (raw && typeof raw === "object" && (raw as DawBundle).app === "999-studio" && Array.isArray((raw as DawBundle).projects)) {
    list = (raw as DawBundle).projects;
  } else if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === "object") {
    list = [raw];
  }
  if (!list) return null;
  const projects: DawProject[] = [];
  let skipped = 0;
  for (const item of list.slice(0, 100)) {
    const p = sanitizeProject(item);
    if (!p) {
      skipped++;
      continue;
    }
    projects.push({ ...p, id: uid("prj"), updatedAt: Date.now() });
  }
  return { projects, skipped };
}

/** Every clip id a project references (for storage clean-up and cloud sync). */
export function projectClipIds(p: DawProject): string[] {
  if (p.lock) return [...p.lock.clips];
  const ids = new Set<string>();
  for (const t of p.tracks) for (const r of t.regions) if (r.type === "audio") ids.add(r.clipId);
  return [...ids];
}

// ---------------------------------------------------------------------------
// Waveform + WAV

/** Min/max peak pairs for drawing a waveform. Returns 2*buckets values. */
export function waveformPeaks(samples: ArrayLike<number>, buckets: number, from = 0, to = samples.length): Float32Array {
  const count = Math.max(1, Math.floor(buckets));
  const out = new Float32Array(count * 2);
  const a = clamp(Math.floor(from), 0, samples.length);
  const b = clamp(Math.floor(to), a, samples.length);
  const n = b - a;
  if (n === 0) return out;
  const per = n / count;
  // Long files: stride through each bucket instead of touching every sample.
  const stride = Math.max(1, Math.floor(per / 256));
  for (let i = 0; i < count; i++) {
    let lo = 0;
    let hi = 0;
    const start = a + Math.floor(i * per);
    const end = Math.min(b, a + Math.floor((i + 1) * per));
    for (let j = start; j < end; j += stride) {
      const v = samples[j];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    out[i * 2] = lo;
    out[i * 2 + 1] = hi;
  }
  return out;
}

/** Encode channel Float32Arrays as a PCM WAV file (16- or 24-bit). */
export function encodeWav(channels: Float32Array[], sampleRate: number, bits: 16 | 24 = 16): Uint8Array {
  const numCh = Math.max(1, channels.length);
  const frames = channels[0]?.length ?? 0;
  const bytesPerSample = bits === 24 ? 3 : 2;
  const blockAlign = numCh * bytesPerSample;
  const dataSize = frames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numCh, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bits, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);
  let off = 44;
  if (bits === 24) {
    for (let f = 0; f < frames; f++) {
      for (let c = 0; c < numCh; c++) {
        const v = Math.round(clamp(channels[c]?.[f] ?? 0, -1, 1) * 8388607);
        view.setUint8(off, v & 0xff);
        view.setUint8(off + 1, (v >> 8) & 0xff);
        view.setUint8(off + 2, (v >> 16) & 0xff);
        off += 3;
      }
    }
  } else {
    for (let f = 0; f < frames; f++) {
      for (let c = 0; c < numCh; c++) {
        view.setInt16(off, Math.round(clamp(channels[c]?.[f] ?? 0, -1, 1) * 32767), true);
        off += 2;
      }
    }
  }
  return new Uint8Array(buffer);
}

/** Peak level (0..1+) across channels — used for normalize and export checks. */
export function peakLevel(channels: ArrayLike<number>[]): number {
  let peak = 0;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      const v = Math.abs(ch[i]);
      if (v > peak) peak = v;
    }
  }
  return peak;
}
