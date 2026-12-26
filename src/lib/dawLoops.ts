// 999 Studio — loop library + song starters (2.0).
//
// Loops here are *patterns*, not audio files: drum grids and scale-degree
// phrases that are turned into notes in the project's own key and tempo
// the moment they are added. That is why every loop always fits the song
// — there is nothing to time-stretch or re-pitch. All patterns are
// original and written for 999 Studio's built-in kits and patches.
//
// Pure module (no DOM / Web Audio) so the catalog is unit tested.

import {
  type DawNote,
  type DawProject,
  type DawTrack,
  type DrumId,
  type MidiRegion,
  type ScaleId,
  type TrackKind,
  DRUM_IDS,
  STEPS_PER_BAR,
  TRACK_COLORS,
  createMidiRegion,
  createNote,
  createProject,
  createTrack,
  degreeToMidi,
  fitLength,
  pitchForDrum,
} from "./daw.ts";
import { fxFromPreset, kitName, patchName } from "./dawSounds.ts";

export type LoopKind = "drums" | "bass" | "chords" | "melody";
export const LOOP_KINDS: { id: LoopKind; label: string }[] = [
  { id: "drums", label: "Drums" },
  { id: "bass", label: "Bass" },
  { id: "chords", label: "Chords" },
  { id: "melody", label: "Melody" },
];

/** [start step, length steps, scale degree(s), velocity?] */
export type LoopNote = [number, number, number | number[], number?];

export interface LoopDef {
  id: string;
  name: string;
  pack: string;
  kind: LoopKind;
  bars: number;
  /** drum kit id (drums) or synth patch id (everything else) */
  sound: string;
  /** per-pad step grids; bars separated by "|" — x hit, X accent, o ghost, r 32nd roll, . rest */
  drums?: Partial<Record<DrumId, string>>;
  notes?: LoopNote[];
  /** effect-rack preset the loop's track starts with */
  fx?: string;
}

export interface LoopPack {
  id: string;
  name: string;
  blurb: string;
  bpm: number;
  root: number;
  scale: ScaleId;
  /** loop ids used by the song starter: chords, melody, main drums, variation drums, bass */
  starter: { chords: string; melody: string; drumsA: string; drumsB: string; bass: string };
}

const rep = (start: number, count: number, every: number, len: number, degree: number | number[], vel?: number): LoopNote[] =>
  Array.from({ length: count }, (_, i) => [start + i * every, len, degree, vel] as LoopNote);

export const LOOP_PACKS: LoopPack[] = [
  { id: "trap", name: "Trap", blurb: "Half-time bounce, 808 subs and night-time keys.", bpm: 140, root: 9, scale: "minor", starter: { chords: "trap-chords", melody: "trap-melody", drumsA: "trap-drums-a", drumsB: "trap-drums-b", bass: "trap-bass" } },
  { id: "drill", name: "Drill", blurb: "Skittering hats, sliding lows and cold piano.", bpm: 142, root: 6, scale: "minor", starter: { chords: "drill-keys", melody: "drill-melody", drumsA: "drill-drums-a", drumsB: "drill-drums-b", bass: "drill-bass" } },
  { id: "boombap", name: "Boom Bap", blurb: "Head-nod drums, upright bass and dusty chords.", bpm: 90, root: 2, scale: "minor", starter: { chords: "bap-keys", melody: "bap-melody", drumsA: "bap-drums-a", drumsB: "bap-drums-b", bass: "bap-bass" } },
  { id: "lofi", name: "Lo-Fi", blurb: "Soft drums, seventh chords and nylon doodles.", bpm: 78, root: 5, scale: "major", starter: { chords: "lofi-keys", melody: "lofi-melody", drumsA: "lofi-drums-a", drumsB: "lofi-drums-b", bass: "lofi-bass" } },
  { id: "house", name: "House", blurb: "Four on the floor, offbeat bass and organ stabs.", bpm: 124, root: 7, scale: "minor", starter: { chords: "house-chords", melody: "house-lead", drumsA: "house-drums-a", drumsB: "house-drums-b", bass: "house-bass" } },
  { id: "rnb", name: "R&B", blurb: "Slow-jam drums, velvet bass and glassy sevenths.", bpm: 72, root: 0, scale: "minor", starter: { chords: "rnb-keys", melody: "rnb-melody", drumsA: "rnb-drums-a", drumsB: "rnb-drums-b", bass: "rnb-bass" } },
  { id: "afro", name: "Afro", blurb: "Rolling percussion, bouncing bass and sunny plucks.", bpm: 104, root: 4, scale: "minor", starter: { chords: "afro-keys", melody: "afro-lead", drumsA: "afro-drums-a", drumsB: "afro-drums-b", bass: "afro-bass" } },
  { id: "wave", name: "Synthwave", blurb: "Driving eighths, wide saw chords and a razor lead.", bpm: 110, root: 6, scale: "minor", starter: { chords: "wave-chords", melody: "wave-lead", drumsA: "wave-drums-a", drumsB: "wave-drums-b", bass: "wave-bass" } },
  { id: "reggaeton", name: "Reggaeton", blurb: "Dembow drums, sub hits and plucked minor stabs.", bpm: 95, root: 11, scale: "minor", starter: { chords: "rgt-keys", melody: "rgt-lead", drumsA: "rgt-drums-a", drumsB: "rgt-drums-b", bass: "rgt-bass" } },
];

// Common triads / sevenths as scale degrees (close voicings around the root).
const I = [0, 2, 4];
const VI = [0, 2, 5];
const III = [-1, 2, 4];
const VII = [-1, 1, 3];

export const LOOPS: LoopDef[] = [
  // ------------------------------------------------------------------ Trap
  {
    id: "trap-drums-a", name: "Trap Bounce", pack: "trap", kind: "drums", bars: 2, sound: "trap-999",
    drums: {
      kick: "X......x..x.....|X.....x...x.....",
      snare: "........X.......|........X.......",
      clap: "........x.......|........x.......",
      hat: "x.x.x.x.x.x.x.xx|x.x.x.x.xrx.x...",
      ohat: "................|..............x.",
    },
  },
  {
    id: "trap-drums-b", name: "Halftime Rolls", pack: "trap", kind: "drums", bars: 2, sound: "trap-999",
    drums: {
      kick: "X.........x..x..|X......x..x.....",
      snare: "........X.......|........X.....o.",
      hat: "xxx.x.xxx.x.xrxr|x.xxx.x.xrx.xxxx",
      perc: "...x......x.....|...x......x.....",
    },
  },
  {
    id: "trap-drums-c", name: "Sparse Night", pack: "trap", kind: "drums", bars: 2, sound: "trap-999",
    drums: {
      kick: "X.........x.....|X.......x.x.....",
      clap: "........X.......|........X.......",
      hat: "x...x...x.x.x...|x...x...x.xrx.x.",
      rim: "......x.......x.|......x.........",
    },
  },
  { id: "trap-bass", name: "808 Bounce", pack: "trap", kind: "bass", bars: 2, sound: "sub-808", notes: [[0, 6, 0], [7, 2, 0], [10, 5, 0], [16, 5, -2], [22, 3, -2], [26, 6, -3]] },
  { id: "trap-bass-b", name: "808 Long Notes", pack: "trap", kind: "bass", bars: 4, sound: "sub-808", notes: [[0, 14, 0], [16, 14, -2], [32, 14, 2], [48, 8, -1], [58, 6, -1]] },
  { id: "trap-chords", name: "Midnight Keys", pack: "trap", kind: "chords", bars: 4, sound: "dusty-ep", fx: "keys-wide", notes: [[0, 15, I], [16, 15, VI], [32, 15, III], [48, 15, VII]] },
  { id: "trap-pad", name: "Halo Wash", pack: "trap", kind: "chords", bars: 4, sound: "halo-pad", fx: "keys-space", notes: [[0, 32, [0, 4]], [32, 32, [-2, 2]]] },
  {
    id: "trap-melody", name: "Night Pluck", pack: "trap", kind: "melody", bars: 2, sound: "night-pluck", fx: "keys-space",
    notes: [[0, 2, 7], [3, 1, 6], [4, 2, 4], [8, 2, 7], [11, 1, 6], [12, 2, 4], [14, 2, 2], [16, 2, 4], [19, 1, 2], [20, 2, 3], [24, 3, 2], [27, 1, 0], [28, 4, -1]],
  },
  { id: "trap-bells", name: "Cold Bells", pack: "trap", kind: "melody", bars: 2, sound: "crystal-bells", notes: [[0, 6, 4], [6, 2, 2], [8, 8, 0], [16, 6, 5], [22, 2, 4], [24, 8, 2]] },

  // ----------------------------------------------------------------- Drill
  {
    id: "drill-drums-a", name: "Drill Slide", pack: "drill", kind: "drums", bars: 2, sound: "drill-uk",
    drums: {
      kick: "X....x....x.....|X..x......x..x..",
      snare: "........X.......|............X...",
      hat: "x..x..x.x..x..x.|x..x..x.x..x..xr",
      perc: "......x.......x.|......x.........",
      rim: "..x.........x...|..x.............",
    },
  },
  {
    id: "drill-drums-b", name: "Drill Skitter", pack: "drill", kind: "drums", bars: 2, sound: "drill-uk",
    drums: {
      kick: "X..x......x.....|X....x..x.x.....",
      snare: "........X.......|............X...",
      hat: "x.xx..x.x.xx..x.|x.xx..x.xrx...xx",
      ohat: "................|.....x..........",
    },
  },
  { id: "drill-bass", name: "Sliding 808", pack: "drill", kind: "bass", bars: 2, sound: "sub-808", notes: [[0, 5, 0], [5, 5, 0], [10, 6, -2], [16, 3, 0], [19, 7, -3], [26, 6, -2]] },
  {
    id: "drill-keys", name: "Cold Piano", pack: "drill", kind: "chords", bars: 4, sound: "studio-piano", fx: "keys-dark",
    notes: [
      [0, 3, 0], [3, 3, 2], [6, 2, 4], [8, 3, 7], [11, 3, 4], [14, 2, 2],
      [16, 3, 0], [19, 3, 2], [22, 2, 4], [24, 3, 7], [27, 3, 4], [30, 2, 1],
      [32, 3, -2], [35, 3, 0], [38, 2, 2], [40, 3, 5], [43, 3, 2], [46, 2, 0],
      [48, 3, -3], [51, 3, -1], [54, 2, 1], [56, 3, 4], [59, 3, 1], [62, 2, -1],
    ],
  },
  { id: "drill-melody", name: "Ghost Bells", pack: "drill", kind: "melody", bars: 2, sound: "crystal-bells", fx: "keys-space", notes: [[0, 4, 4], [6, 2, 2], [8, 6, 0], [16, 4, 5], [22, 2, 4], [24, 8, 2]] },

  // -------------------------------------------------------------- Boom Bap
  {
    id: "bap-drums-a", name: "Golden Era", pack: "boombap", kind: "drums", bars: 2, sound: "boom-bap",
    drums: {
      kick: "X.........x.....|X..x......x..x..",
      snare: "....X.......X...|....X.......X...",
      hat: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.xx",
    },
  },
  {
    id: "bap-drums-b", name: "Head Nod", pack: "boombap", kind: "drums", bars: 2, sound: "boom-bap",
    drums: {
      kick: "X..x......x.....|X.....x...xx....",
      snare: "....X.......X...|....X..o....X...",
      hat: "x.xxx.x.x.xxx.x.|x.xxx.x.x.xxx.x.",
      rim: "..............x.|................",
    },
  },
  { id: "bap-bass", name: "Upright Walk", pack: "boombap", kind: "bass", bars: 2, sound: "pick-bass", notes: [[0, 4, 0], [6, 2, 0], [10, 2, 2], [12, 4, 3], [16, 4, 0], [22, 2, -1], [24, 3, -2], [28, 4, -3]] },
  {
    id: "bap-keys", name: "Dusty Sevenths", pack: "boombap", kind: "chords", bars: 4, sound: "dusty-ep", fx: "keys-tape",
    notes: [
      [0, 6, [0, 2, 4, 6]], [10, 5, [0, 2, 4, 6]],
      [16, 6, [2, 3, 5, 7]], [26, 5, [2, 3, 5, 7]],
      [32, 6, [2, 4, 5, 7]], [42, 5, [2, 4, 5, 7]],
      [48, 6, [1, 3, 4, 6]], [58, 5, [1, 3, 4, 6]],
    ],
  },
  { id: "bap-melody", name: "Flute Hook", pack: "boombap", kind: "melody", bars: 2, sound: "breath-flute", notes: [[0, 3, 4], [4, 2, 2], [6, 2, 3], [8, 6, 0], [16, 3, 4], [20, 2, 6], [22, 2, 4], [24, 6, 2]] },

  // ----------------------------------------------------------------- Lo-Fi
  {
    id: "lofi-drums-a", name: "Rainy Window", pack: "lofi", kind: "drums", bars: 2, sound: "lofi-dust",
    drums: {
      kick: "X.........x.....|X......x..x.....",
      snare: "....x.......x...|....x.......x...",
      hat: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x.",
      shaker: ".o...o...o...o..|.o...o...o...o..",
    },
  },
  {
    id: "lofi-drums-b", name: "Slow Tape", pack: "lofi", kind: "drums", bars: 2, sound: "lofi-dust",
    drums: {
      kick: "X......x..x.....|X.....x...x..x..",
      rim: "....x.......x...|....x.......x...",
      hat: "x..xx.x.x..xx.x.|x..xx.x.x..xx.xr",
    },
  },
  { id: "lofi-bass", name: "Soft Bottom", pack: "lofi", kind: "bass", bars: 2, sound: "velvet-bass", notes: [[0, 6, 0], [8, 6, -2], [16, 6, 1], [24, 6, -3]] },
  {
    id: "lofi-keys", name: "Sunday Chords", pack: "lofi", kind: "chords", bars: 2, sound: "dusty-ep", fx: "keys-tape",
    notes: [[0, 7, [0, 2, 4, 6]], [8, 7, [-2, 0, 2, 4]], [16, 7, [0, 1, 3, 5]], [24, 7, [-1, 1, 3, 4]]],
  },
  { id: "lofi-melody", name: "Nylon Doodle", pack: "lofi", kind: "melody", bars: 2, sound: "nylon-pluck", fx: "keys-tape", notes: [[0, 2, 4], [2, 2, 5], [4, 3, 4], [8, 2, 2], [10, 2, 1], [12, 4, 0], [18, 2, 1], [20, 2, 2], [22, 2, 4], [24, 6, 2]] },

  // ----------------------------------------------------------------- House
  {
    id: "house-drums-a", name: "Four Floor", pack: "house", kind: "drums", bars: 2, sound: "club-house",
    drums: {
      kick: "X...X...X...X...|X...X...X...X...",
      clap: "....X.......X...|....X.......X...",
      ohat: "..x...x...x...x.|..x...x...x...x.",
      shaker: "oxo.oxo.oxo.oxo.|oxo.oxo.oxo.oxo.",
    },
  },
  {
    id: "house-drums-b", name: "Ride Out", pack: "house", kind: "drums", bars: 2, sound: "club-house",
    drums: {
      kick: "X...X...X...X...|X...X...X...X...",
      clap: "....X.......X...|....X.......X...",
      ride: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x.",
      ohat: "..x...x...x...x.|..x...x...x...x.",
      snare2: "................|..............xx",
    },
  },
  { id: "house-bass", name: "Offbeat Rubber", pack: "house", kind: "bass", bars: 2, sound: "rubber-bass", notes: [...rep(2, 4, 4, 2, 0), [18, 2, 0], [22, 2, 0], [26, 2, -2], [30, 2, -1]] },
  {
    id: "house-chords", name: "Organ Stabs", pack: "house", kind: "chords", bars: 2, sound: "drawbar-organ",
    notes: [[0, 2, I], [3, 2, I], [6, 3, I], [11, 2, I], [14, 2, I], [16, 2, VI], [19, 2, VI], [22, 3, VI], [27, 2, VII], [30, 2, VII]],
  },
  { id: "house-lead", name: "Pluck Riff", pack: "house", kind: "melody", bars: 2, sound: "chrome-pluck", fx: "keys-space", notes: [[0, 2, 0], [3, 2, 2], [6, 2, 4], [8, 2, 2], [11, 2, 4], [14, 2, 6], [16, 2, 4], [19, 2, 2], [22, 2, 0], [24, 2, -1], [27, 2, 0], [30, 2, 2]] },

  // ------------------------------------------------------------------- R&B
  {
    id: "rnb-drums-a", name: "Slow Jam", pack: "rnb", kind: "drums", bars: 2, sound: "classic-808",
    drums: {
      kick: "X.....x...X.....|X.....x..xX.....",
      snare: "....X.......X...|....X.......X...",
      hat: "x.x.x.xxx.x.x.x.|x.x.x.xxx.x.xrxr",
      snap: "....x.......x...|....x.......x...",
    },
  },
  {
    id: "rnb-drums-b", name: "Rimshot Groove", pack: "rnb", kind: "drums", bars: 2, sound: "classic-808",
    drums: {
      kick: "X.........x..x..|X......x..x.....",
      rim: "....X.......X...|....X.......X.x.",
      hat: "x.xxx.x.x.xxx.x.|x.xxx.x.x.xxx.x.",
      perc: "..............x.|......x.........",
    },
  },
  { id: "rnb-bass", name: "Velvet Line", pack: "rnb", kind: "bass", bars: 2, sound: "velvet-bass", notes: [[0, 6, 0], [6, 2, 0], [10, 4, -2], [14, 2, -1], [16, 6, -4], [22, 2, -4], [26, 4, -3], [30, 2, -1]] },
  { id: "rnb-keys", name: "Glass Sevenths", pack: "rnb", kind: "chords", bars: 4, sound: "glass-keys", fx: "keys-wide", notes: [[0, 15, [0, 2, 4, 6]], [16, 15, [0, 2, 4, 5]], [32, 15, [0, 2, 3, 5]], [48, 15, [-1, 1, 3, 4]]] },
  { id: "rnb-melody", name: "Whistle Line", pack: "rnb", kind: "melody", bars: 2, sound: "ghost-whistle", fx: "keys-space", notes: [[2, 4, 4], [6, 2, 6], [8, 6, 7], [18, 4, 6], [22, 2, 4], [24, 6, 2]] },

  // ------------------------------------------------------------------ Afro
  {
    id: "afro-drums-a", name: "Lagos Bounce", pack: "afro", kind: "drums", bars: 2, sound: "club-house",
    drums: {
      kick: "X.....x...x.....|X.....x...x..x..",
      rim: "...x..x....x..x.|...x..x....x..x.",
      snare: "............x...|............x...",
      shaker: "x.xxx.xxx.xxx.xx|x.xxx.xxx.xxx.xx",
      perc: "..x.....x.x.....|..x.....x.x.....",
    },
  },
  {
    id: "afro-drums-b", name: "Log Drum Night", pack: "afro", kind: "drums", bars: 2, sound: "club-house",
    drums: {
      kick: "X...X...X...X...|X...X...X...X...",
      snap: "....x.......x...|....x.......x...",
      shaker: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x.",
      tomL: "......x..x......|......x..x..x...",
      rim: "..x....x..x....x|..x....x..x....x",
    },
  },
  { id: "afro-bass", name: "Rolling Low", pack: "afro", kind: "bass", bars: 2, sound: "rubber-bass", notes: [[0, 3, 0], [3, 3, 0], [6, 2, 2], [8, 3, 0], [11, 3, 0], [14, 2, -1], [16, 3, -2], [19, 3, -2], [22, 2, 0], [24, 3, -3], [27, 3, -3], [30, 2, -1]] },
  {
    id: "afro-keys", name: "Sun Guitar", pack: "afro", kind: "chords", bars: 2, sound: "nylon-pluck", fx: "keys-wide",
    notes: [[0, 2, 0], [2, 2, 2], [4, 2, 4], [6, 2, 2], [8, 2, 0], [10, 2, 2], [12, 2, 4], [14, 2, 7], [16, 2, -2], [18, 2, 0], [20, 2, 2], [22, 2, 0], [24, 2, -1], [26, 2, 1], [28, 2, 3], [30, 2, 1]],
  },
  { id: "afro-lead", name: "Mallet Call", pack: "afro", kind: "melody", bars: 2, sound: "bright-mallet", fx: "keys-space", notes: [[0, 2, 4], [3, 2, 4], [6, 2, 2], [8, 4, 0], [14, 2, 2], [16, 2, 4], [19, 2, 4], [22, 2, 6], [24, 6, 4]] },

  // ------------------------------------------------------------- Synthwave
  {
    id: "wave-drums-a", name: "Neon Drive", pack: "wave", kind: "drums", bars: 2, sound: "club-house",
    drums: {
      kick: "X...X...X...X...|X...X...X...X.x.",
      snare: "....X.......X...|....X.......X...",
      hat: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x...",
      ohat: "................|..............x.",
    },
  },
  {
    id: "wave-drums-b", name: "Gated Snare", pack: "wave", kind: "drums", bars: 2, sound: "club-house",
    drums: {
      kick: "X.......X.x.....|X.......X.x.....",
      snare: "....X.......X...|....X.......X.xx",
      hat: "xxxxxxxxxxxxxxxx|xxxxxxxxxxxxxxxx",
      crash: "X...............|................",
    },
  },
  { id: "wave-bass", name: "Eighth Runner", pack: "wave", kind: "bass", bars: 2, sound: "reese-bass", notes: [...rep(0, 8, 2, 2, 0), ...rep(16, 4, 2, 2, -2), ...rep(24, 4, 2, 2, -1)] },
  { id: "wave-chords", name: "Analog Dream", pack: "wave", kind: "chords", bars: 4, sound: "super-saw", fx: "keys-wide", notes: [[0, 15, I], [16, 15, VI], [32, 15, III], [48, 15, VII]] },
  { id: "wave-lead", name: "Razor Hook", pack: "wave", kind: "melody", bars: 2, sound: "razor-lead", fx: "keys-space", notes: [[0, 4, 4], [4, 2, 2], [6, 2, 3], [8, 4, 4], [12, 2, 6], [14, 2, 4], [16, 6, 2], [22, 2, 0], [24, 8, -1]] },

  // ------------------------------------------------------------- Reggaeton
  {
    id: "rgt-drums-a", name: "Dembow", pack: "reggaeton", kind: "drums", bars: 2, sound: "classic-808",
    drums: {
      kick: "X...X...X...X...|X...X...X...X...",
      snare: "...x..x....x..x.|...x..x....x..x.",
      hat: "x.x.x.x.x.x.x.x.|x.x.x.x.x.x.x.x.",
    },
  },
  {
    id: "rgt-drums-b", name: "Perreo", pack: "reggaeton", kind: "drums", bars: 2, sound: "classic-808",
    drums: {
      kick: "X...X...X...X...|X...X...X...X..x",
      rim: "...x..x....x..x.|...x..x....x..x.",
      snare2: "......x.......x.|......x.......x.",
      shaker: "xxxxxxxxxxxxxxxx|xxxxxxxxxxxxxxxx",
      perc: "..x.......x.....|..x.......x.....",
    },
  },
  { id: "rgt-bass", name: "Dem Sub", pack: "reggaeton", kind: "bass", bars: 2, sound: "sub-808", notes: [[0, 3, 0], [4, 2, 0], [8, 3, 0], [12, 2, 0], [16, 3, -2], [20, 2, -2], [24, 3, -1], [28, 2, -1]] },
  {
    id: "rgt-keys", name: "Plucked Minor", pack: "reggaeton", kind: "chords", bars: 2, sound: "chrome-pluck", fx: "keys-wide",
    notes: [[0, 2, I], [3, 2, I], [6, 2, I], [8, 2, I], [11, 2, I], [14, 2, I], [16, 2, VI], [19, 2, VI], [22, 2, VI], [24, 2, VII], [27, 2, VII], [30, 2, VII]],
  },
  { id: "rgt-lead", name: "Flauta", pack: "reggaeton", kind: "melody", bars: 2, sound: "breath-flute", fx: "keys-space", notes: [[0, 3, 7], [3, 3, 6], [6, 2, 4], [8, 6, 6], [16, 3, 4], [19, 3, 2], [22, 2, 4], [24, 6, 3]] },
];

const LOOP_BY_ID = new Map(LOOPS.map((l) => [l.id, l]));

export function getLoop(id: string): LoopDef | null {
  return LOOP_BY_ID.get(id) ?? null;
}

export function getPack(id: string): LoopPack | null {
  return LOOP_PACKS.find((p) => p.id === id) ?? null;
}

export function loopTrackKind(def: LoopDef): TrackKind {
  return def.kind === "drums" ? "drums" : "keys";
}

export function loopSoundName(def: LoopDef): string {
  return def.kind === "drums" ? kitName(def.sound) : patchName(def.sound);
}

/** Pattern length in steps (loops are written in 4/4). */
export function loopSteps(def: LoopDef): number {
  return def.bars * STEPS_PER_BAR;
}

/**
 * Loops are written against a seven-note scale so chords can stack thirds.
 * Five- and six-note project scales borrow their seven-note parent.
 */
export function loopScale(scale: ScaleId): ScaleId {
  if (scale === "minorPent" || scale === "blues") return "minor";
  if (scale === "majorPent") return "major";
  return scale;
}

/** Octave that keeps a register in a sensible range whatever the project root is. */
export function registerOctave(kind: LoopKind, root: number): number {
  const high = ((root % 12) + 12) % 12 >= 4; // E..B sit lower so they don't end up shrill / too deep
  if (kind === "bass") return high ? 1 : 2;
  if (kind === "melody") return high ? 4 : 5;
  return high ? 3 : 4;
}

const DRUM_VEL: Record<string, number> = { X: 1, x: 0.8, o: 0.45 };

/** Parse one pad's grid ("x..." with | bar separators) into [step, velocity, length] hits. */
export function parseDrumGrid(grid: string): [number, number, number][] {
  const out: [number, number, number][] = [];
  const cells = grid.replace(/[|\s]/g, "");
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (c === "r") {
      out.push([i, 0.72, 0.5], [i + 0.5, 0.58, 0.5]);
    } else if (DRUM_VEL[c] !== undefined) {
      out.push([i, DRUM_VEL[c], 1]);
    }
  }
  return out;
}

/** Turn a loop into notes for a project's key (drums ignore the key). */
export function loopNotes(def: LoopDef, key: Pick<DawProject, "root" | "scale">): DawNote[] {
  const out: DawNote[] = [];
  if (def.kind === "drums") {
    for (const drum of DRUM_IDS) {
      const grid = def.drums?.[drum];
      if (!grid) continue;
      const pitch = pitchForDrum(drum);
      for (const [step, vel, len] of parseDrumGrid(grid)) out.push(createNote(pitch, step, len, vel));
    }
    return out.sort((a, b) => a.start - b.start);
  }
  const scale = loopScale(key.scale);
  const octave = registerOctave(def.kind, key.root);
  for (const [start, length, degree, vel] of def.notes ?? []) {
    const degrees = Array.isArray(degree) ? degree : [degree];
    const base = vel ?? (def.kind === "chords" ? 0.72 : def.kind === "bass" ? 0.95 : 0.85);
    for (const d of degrees) out.push(createNote(degreeToMidi(d, key.root, scale, octave), start, length, base));
  }
  return out;
}

/** A region playing `def` at `atStep`, repeated to fill `bars` (defaults to one pass). */
export function loopRegion(def: LoopDef, key: Pick<DawProject, "root" | "scale">, atStep: number, bars = def.bars): MidiRegion {
  const region = createMidiRegion(atStep, bars * STEPS_PER_BAR, def.name, loopNotes(def, key));
  region.loopLength = loopSteps(def);
  return region;
}

/** A fresh track set up for a loop's sound (kit / patch / rack preset). */
export function loopTrack(def: LoopDef, index: number): DawTrack {
  const kind = loopTrackKind(def);
  const track = createTrack(kind, index, def.kind === "drums" ? kitName(def.sound) : patchName(def.sound));
  track.instrument = def.sound;
  if (def.fx) track.fx = fxFromPreset(def.fx);
  if (def.kind === "bass") track.volume = 0.84;
  if (def.kind === "chords") track.volume = 0.66;
  if (def.kind === "melody") track.volume = 0.7;
  return track;
}

/** True when a loop can drop onto an existing track without changing its sound. */
export function loopFitsTrack(def: LoopDef, track: DawTrack): boolean {
  return track.kind === loopTrackKind(def) && track.instrument === def.sound;
}

// ---------------------------------------------------------------------------
// Song starters — a 16-bar sketch per pack: intro, full section, variation.

const STARTER_COLORS: Record<LoopKind, string> = {
  drums: TRACK_COLORS[0],
  bass: TRACK_COLORS[5],
  chords: TRACK_COLORS[7],
  melody: TRACK_COLORS[2],
};

export function createStarter(packId: string, name?: string): DawProject {
  const pack = getPack(packId) ?? LOOP_PACKS[0];
  const p = createProject(name?.trim() || `${pack.name} idea`, pack.bpm, pack.root, pack.scale);
  const need = (id: string) => getLoop(id) ?? LOOPS[0];
  const drumsA = need(pack.starter.drumsA);
  const drumsB = need(pack.starter.drumsB);
  const bass = need(pack.starter.bass);
  const chords = need(pack.starter.chords);
  const melody = need(pack.starter.melody);
  const B = STEPS_PER_BAR;

  const drumTrack = loopTrack(drumsA, 0);
  drumTrack.name = "Drums";
  drumTrack.color = STARTER_COLORS.drums;
  drumTrack.regions = [loopRegion(drumsA, p, 4 * B, 8), loopRegion(drumsB, p, 12 * B, 4)];

  const bassTrack = loopTrack(bass, 1);
  bassTrack.name = "Bass";
  bassTrack.color = STARTER_COLORS.bass;
  bassTrack.regions = [loopRegion(bass, p, 4 * B, 12)];

  const chordTrack = loopTrack(chords, 2);
  chordTrack.name = "Chords";
  chordTrack.color = STARTER_COLORS.chords;
  chordTrack.regions = [loopRegion(chords, p, 0, 16)];

  const melodyTrack = loopTrack(melody, 3);
  melodyTrack.name = "Melody";
  melodyTrack.color = STARTER_COLORS.melody;
  melodyTrack.regions = [loopRegion(melody, p, 0, 4), loopRegion(melody, p, 8 * B, 8)];

  p.tracks = [drumTrack, bassTrack, chordTrack, melodyTrack];
  p.lengthBars = 20;
  p.loop = { on: false, start: 4 * B, end: 12 * B };
  return fitLength(p, 2);
}

/** Seeded demo so a first visit opens on a playing song. */
export function createDemoProject(): DawProject {
  return createStarter("trap", "Midnight 999 (Demo)");
}
