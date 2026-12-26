// 999 Studio — producer tools (1.99.0).
//
// Pure helpers layered on the daw.ts core — no DOM, no Web Audio — so
// every one of them is unit tested: undo/redo history, swing timing,
// Euclidean rhythms + groove starters, diatonic chords + progressions,
// note tools, starter projects, track duplication, device-storage
// clean-up, the export peak limiter and the Standard MIDI File exporter.

import { DRUM_IDS, NOTE_NAMES, SCALES, STEPS_PER_BAR, TRACK_COLORS, clamp, createProject, createTrack, snapToScale, totalSteps, trackAudible, uid } from "./daw.ts";
import type { DawNote, DawProject, DawTrack, DrumId, ScaleId } from "./daw.ts";

// ---------------------------------------------------------------------------
// Undo / redo

export const HISTORY_LIMIT = 100;
/** Edits closer together than this share one undo step (a fader drag is one step, not sixty). */
export const HISTORY_COALESCE_MS = 450;

export interface DawHistory {
  past: DawProject[];
  future: DawProject[];
  /** When the newest edit landed (ms). 0 forces the next edit to open a new step. */
  lastAt: number;
}

export function createHistory(): DawHistory {
  return { past: [], future: [], lastAt: 0 };
}

/** Record the project as it was *before* an edit. Any redo stack is dropped. */
export function historyRecord(h: DawHistory, before: DawProject, now: number = Date.now(), coalesceMs: number = HISTORY_COALESCE_MS): DawHistory {
  const top = h.past[h.past.length - 1];
  const sameGesture = h.past.length > 0 && h.future.length === 0 && now - h.lastAt < coalesceMs;
  if (top === before || sameGesture) return { past: h.past, future: [], lastAt: now };
  const past = [...h.past, before];
  if (past.length > HISTORY_LIMIT) past.splice(0, past.length - HISTORY_LIMIT);
  return { past, future: [], lastAt: now };
}

export function historyUndo(h: DawHistory, current: DawProject): { history: DawHistory; project: DawProject } | null {
  if (h.past.length === 0) return null;
  const project = h.past[h.past.length - 1];
  return { project, history: { past: h.past.slice(0, -1), future: [...h.future, current], lastAt: 0 } };
}

export function historyRedo(h: DawHistory, current: DawProject): { history: DawHistory; project: DawProject } | null {
  if (h.future.length === 0) return null;
  const project = h.future[h.future.length - 1];
  return { project, history: { past: [...h.past, current].slice(-HISTORY_LIMIT), future: h.future.slice(0, -1), lastAt: 0 } };
}

// ---------------------------------------------------------------------------
// Swing

/** Project swing as a clean 0..1 amount (0 = straight). */
export function projectSwing(p: Pick<DawProject, "swing">): number {
  const s = p.swing;
  return typeof s === "number" && Number.isFinite(s) ? clamp(s, 0, 1) : 0;
}

/**
 * How late (in steps) a 16th plays. Only the off-beat 16ths move:
 * 0 = straight, 2/3 ≈ triplet shuffle, 1 = the hardest shuffle (half a step late).
 */
export function swingDelaySteps(step: number, swing: number): number {
  const s = Number.isFinite(swing) ? clamp(swing, 0, 1) : 0;
  return Math.abs(Math.floor(step)) % 2 === 1 ? s * 0.5 : 0;
}

/** The classic drum-machine readout: 50% = straight, 75% = hardest shuffle. */
export function swingPercent(swing: number): number {
  return Math.round(50 + (Number.isFinite(swing) ? clamp(swing, 0, 1) : 0) * 25);
}

// ---------------------------------------------------------------------------
// Drum tools: Euclidean rhythms, groove starters, row edits

/** `pulses` hits spread as evenly as possible over `steps` (Bresenham form), rotated right by `rotate`. */
export function euclidPattern(pulses: number, steps: number, rotate = 0): boolean[] {
  const n = Math.max(1, Math.floor(steps) || 1);
  const k = clamp(Math.floor(pulses) || 0, 0, n);
  const base = Array.from({ length: n }, (_, i) => k > 0 && (i * k) % n < k);
  const r = (((Math.floor(rotate) || 0) % n) + n) % n;
  return r === 0 ? base : base.map((_, i) => base[(i - r + n) % n]);
}

/** "x...|x..." → booleans ("x"/"X" = hit; "|" and spaces are just for reading). */
export function parsePattern(pattern: string): boolean[] {
  return [...pattern].filter((c) => c !== "|" && c !== " ").map((c) => c === "x" || c === "X");
}

function withRows(track: DawTrack, fn: (rows: Record<DrumId, boolean[]>) => void): DawTrack {
  if (track.kind !== "drums" || !track.steps) return track;
  const rows = {} as Record<DrumId, boolean[]>;
  for (const d of DRUM_IDS) rows[d] = [...track.steps[d]];
  fn(rows);
  return { ...track, steps: rows };
}

/** Tile `pattern` across the whole loop for one drum (an empty pattern clears the row). */
export function setDrumRow(track: DawTrack, drum: DrumId, pattern: readonly boolean[]): DawTrack {
  return withRows(track, (rows) => {
    const len = rows[drum].length;
    rows[drum] = Array.from({ length: len }, (_, i) => (pattern.length ? !!pattern[i % pattern.length] : false));
  });
}

/** One-bar Euclidean rhythm for a drum, repeated in every bar. */
export function applyEuclid(track: DawTrack, drum: DrumId, pulses: number, rotate = 0): DawTrack {
  return setDrumRow(track, drum, euclidPattern(pulses, STEPS_PER_BAR, rotate));
}

/** Rotate one drum's whole row by `by` steps (positive = later), wrapping around the loop. */
export function shiftDrumRow(track: DawTrack, drum: DrumId, by: number): DawTrack {
  return withRows(track, (rows) => {
    const row = rows[drum];
    const n = row.length;
    if (n === 0) return;
    const r = (((Math.round(by) || 0) % n) + n) % n;
    rows[drum] = row.map((_, i) => row[(i - r + n) % n]);
  });
}

/** Clear one drum's row, or the whole pattern when no drum is given. */
export function clearDrums(track: DawTrack, drum?: DrumId): DawTrack {
  return withRows(track, (rows) => {
    for (const d of DRUM_IDS) if (!drum || d === drum) rows[d] = rows[d].map(() => false);
  });
}

/** Copy bar 1 into every other bar (all drums). */
export function fillFromFirstBar(track: DawTrack): DawTrack {
  return withRows(track, (rows) => {
    for (const d of DRUM_IDS) rows[d] = rows[d].map((_, i) => !!rows[d][i % STEPS_PER_BAR]);
  });
}

export function drumHitCount(track: DawTrack): number {
  if (track.kind !== "drums" || !track.steps) return 0;
  let n = 0;
  for (const d of DRUM_IDS) for (const on of track.steps[d]) if (on) n++;
  return n;
}

export interface DrumGroove {
  id: string;
  name: string;
  /** Where the groove usually sits — shown as a hint, never applied to the project. */
  hint: string;
  rows: Partial<Record<DrumId, string>>;
}

/** One-bar groove starters (16 steps). Generic rhythm patterns written for 999 Studio. */
export const DRUM_GROOVES: DrumGroove[] = [
  {
    id: "trap",
    name: "Trap bounce",
    hint: "130–150 BPM",
    rows: { kick: "x...|...x|..x.|....", snare: "....|....|x...|....", clap: "....|....|x...|....", hat: "x.x.|x.x.|x.x.|x.xx", ohat: "....|..x.|....|...." },
  },
  {
    id: "boombap",
    name: "Boom bap",
    hint: "85–95 BPM · try swing",
    rows: { kick: "x...|...x|.x..|....", snare: "....|x...|....|x...", hat: "x.x.|x.x.|x.x.|x.x." },
  },
  {
    id: "house",
    name: "Four on the floor",
    hint: "120–128 BPM",
    rows: { kick: "x...|x...|x...|x...", clap: "....|x...|....|x...", hat: "x.x.|x.x.|x.x.|x.x.", ohat: "..x.|..x.|..x.|..x." },
  },
  {
    id: "dembow",
    name: "Dembow",
    hint: "90–100 BPM",
    rows: { kick: "x...|x...|x...|x...", snare: "...x|..x.|...x|..x.", hat: "x.x.|x.x.|x.x.|x.x." },
  },
  {
    id: "break",
    name: "Breakbeat",
    hint: "125–140 BPM",
    rows: { kick: "x.x.|....|..x.|....", snare: "....|x..x|.x..|x...", hat: "x.x.|x.x.|x.x.|x.x.", crash: "x...|....|....|...." },
  },
  {
    id: "halftime",
    name: "Half-time",
    hint: "70 or 140 BPM",
    rows: { kick: "x...|....|..x.|....", snare: "....|....|x...|....", hat: "x.x.|x.x.|x.x.|x.x.", rim: "....|..x.|....|..x." },
  },
  {
    id: "disco",
    name: "Disco",
    hint: "110–122 BPM",
    rows: { kick: "x...|x...|x...|x...", snare: "....|x...|....|x...", hat: "xxxx|xxxx|xxxx|xxxx", ohat: "..x.|..x.|..x.|..x." },
  },
  {
    id: "twostep",
    name: "2-step",
    hint: "128–136 BPM · try swing",
    rows: { kick: "x...|....|..x.|....", snare: "....|x...|....|x...", hat: "..x.|..x.|..x.|..x.", rim: "...x|....|.x..|...." },
  },
];

/** Replace the track's pattern with a groove starter, repeated in every bar. Unknown ids leave the track alone. */
export function applyGroove(track: DawTrack, grooveId: string): DawTrack {
  const groove = DRUM_GROOVES.find((g) => g.id === grooveId);
  if (!groove) return track;
  return withRows(track, (rows) => {
    for (const d of DRUM_IDS) {
      const pat = parsePattern(groove.rows[d] ?? "");
      rows[d] = rows[d].map((_, i) => (pat.length ? !!pat[i % pat.length] : false));
    }
  });
}

// ---------------------------------------------------------------------------
// Chords + progressions

/** Five- and six-note scales borrow their parent seven-note scale so chords stack in thirds. */
export function chordScale(scale: ScaleId): ScaleId {
  if (scale === "majorPent") return "major";
  if (scale === "minorPent" || scale === "blues") return "minor";
  return scale;
}

/** MIDI root for a project key in a given octave (octave 3 → C3 = 48). */
export function keyRootMidi(root: number, octave = 3): number {
  return 12 * (clamp(Math.round(octave), 0, 7) + 1) + ((((Math.round(root) || 0) % 12) + 12) % 12);
}

/** MIDI pitch of scale degree `degree` (0-based; may run past the octave, or below it) above `rootMidi`. */
export function scaleDegreeMidi(rootMidi: number, scale: ScaleId, degree: number): number {
  const iv = SCALES[chordScale(scale)].intervals;
  const n = iv.length;
  const d = Math.round(degree) || 0;
  const idx = ((d % n) + n) % n;
  return rootMidi + iv[idx] + 12 * Math.floor(d / n);
}

/** Diatonic chord on a scale degree: stacked thirds (3 = triad, 4 = seventh), voiced near the tonic. */
export function diatonicChord(rootMidi: number, scale: ScaleId, degree: number, size = 3): number[] {
  const count = clamp(Math.round(size) || 3, 2, 5);
  const tones: number[] = [];
  for (let i = 0; i < count; i++) tones.push(scaleDegreeMidi(rootMidi, scale, degree + i * 2));
  // Chords rooted more than a fifth above the tonic drop an octave so the part stays in one register.
  const drop = tones[0] - rootMidi > 7 ? 12 : 0;
  return tones.map((t) => clamp(t - drop, 0, 127));
}

/** "Am", "F", "Bdim", "Caug" — named from the chord's own third and fifth. */
export function chordName(tones: readonly number[]): string {
  if (tones.length === 0) return "";
  const root = NOTE_NAMES[((tones[0] % 12) + 12) % 12];
  const third = tones.length > 1 ? tones[1] - tones[0] : 4;
  const fifth = tones.length > 2 ? tones[2] - tones[0] : 7;
  let quality = "";
  if (third === 3 && fifth === 6) quality = "dim";
  else if (third === 4 && fifth === 8) quality = "aug";
  else if (third === 3) quality = "m";
  else if (third !== 4) quality = third < 3 ? "sus2" : "sus4";
  const seventh = tones.length > 3 ? tones[3] - tones[0] : 0;
  const ext = seventh === 11 ? (quality === "" ? "maj7" : "(maj7)") : seventh === 10 || seventh === 9 ? "7" : "";
  return `${root}${quality}${ext}`;
}

export interface Progression {
  id: string;
  name: string;
  /** 0-based scale degrees — they follow whatever key and scale the project is in. */
  degrees: number[];
}

export const PROGRESSIONS: Progression[] = [
  { id: "1564", name: "1 · 5 · 6 · 4 — Anthem", degrees: [0, 4, 5, 3] },
  { id: "6415", name: "6 · 4 · 1 · 5 — Emotional", degrees: [5, 3, 0, 4] },
  { id: "1637", name: "1 · 6 · 3 · 7 — Epic", degrees: [0, 5, 2, 6] },
  { id: "1767", name: "1 · 7 · 6 · 7 — Dark", degrees: [0, 6, 5, 6] },
  { id: "1454", name: "1 · 4 · 5 · 4 — Drive", degrees: [0, 3, 4, 3] },
  { id: "2511", name: "2 · 5 · 1 · 1 — Smooth", degrees: [1, 4, 0, 0] },
  { id: "1415", name: "1 · 4 · 1 · 5 — Roots", degrees: [0, 3, 0, 4] },
  { id: "1346", name: "1 · 3 · 4 · 6 — Rise", degrees: [0, 2, 3, 5] },
];

export type ChordStyle = "block" | "arpUp" | "arpDown" | "arpUpDown";

export const CHORD_STYLES: { id: ChordStyle; label: string }[] = [
  { id: "block", label: "Held chords" },
  { id: "arpUp", label: "Arp up" },
  { id: "arpDown", label: "Arp down" },
  { id: "arpUpDown", label: "Arp up-down" },
];

/** Steps each chord lasts so the progression fills the loop on whole beats. */
export function progressionChordSteps(total: number, chords: number): number {
  return Math.max(4, Math.floor(total / Math.max(1, chords) / 4) * 4);
}

export interface ProgressionOptions {
  style?: ChordStyle;
  /** Octave of the tonic (3 → the octave starting at C3). */
  octave?: number;
  sevenths?: boolean;
  /** Arp note length in steps: 1 = 16ths, 2 = 8ths, 4 = quarters. */
  rate?: number;
}

/** The chord tones (MIDI) for each slot of a progression in the project's key. */
export function progressionChords(project: Pick<DawProject, "root" | "scale">, degrees: readonly number[], opts: ProgressionOptions = {}): number[][] {
  const rootMidi = keyRootMidi(project.root, opts.octave ?? 3);
  return degrees.map((d) => diatonicChord(rootMidi, project.scale, d, opts.sevenths ? 4 : 3));
}

/** Write a progression across the whole loop as piano-roll notes (held chords or an arpeggio). */
export function buildProgressionNotes(
  project: Pick<DawProject, "root" | "scale" | "bars">,
  degrees: readonly number[],
  opts: ProgressionOptions = {},
): DawNote[] {
  if (degrees.length === 0) return [];
  const total = totalSteps(project);
  const slot = progressionChordSteps(total, degrees.length);
  const chords = progressionChords(project, degrees, opts);
  const style = opts.style ?? "block";
  const rate = clamp(Math.round(opts.rate ?? 2) || 2, 1, 4);
  const notes: DawNote[] = [];
  for (let start = 0, k = 0; start < total; start += slot, k++) {
    const tones = chords[k % chords.length];
    const len = Math.min(slot, total - start);
    if (style === "block") {
      for (const pitch of tones) notes.push({ id: uid("nte"), pitch, start, length: len, velocity: 0.8 });
      continue;
    }
    const up = tones.length >= 4 ? [...tones] : [...tones, clamp(tones[0] + 12, 0, 127)];
    const order = style === "arpUp" ? up : style === "arpDown" ? [...up].reverse() : [...up, ...up.slice(1, -1).reverse()];
    for (let s = 0, i = 0; s + rate <= len; s += rate, i++) {
      notes.push({ id: uid("nte"), pitch: order[i % order.length], start: start + s, length: rate, velocity: i === 0 ? 0.95 : 0.78 });
    }
  }
  return notes;
}

// ---------------------------------------------------------------------------
// Note tools

/** Move every note by `semitones`; the whole part stops at the edge of the MIDI range instead of squashing. */
export function transposeNotes(notes: readonly DawNote[], semitones: number): DawNote[] {
  if (notes.length === 0) return [];
  const lo = Math.min(...notes.map((n) => n.pitch));
  const hi = Math.max(...notes.map((n) => n.pitch));
  const by = clamp(Math.round(semitones) || 0, -lo, 127 - hi);
  return notes.map((n) => ({ ...n, pitch: n.pitch + by }));
}

/** Snap note starts to the nearest `grid` steps (ties go earlier) and keep every note inside the loop. */
export function quantizeNotes(notes: readonly DawNote[], grid: number, total: number): DawNote[] {
  const g = clamp(Math.round(grid) || 1, 1, STEPS_PER_BAR);
  return notes.map((n) => {
    const down = Math.floor(n.start / g) * g;
    const snapped = n.start - down <= g / 2 ? down : down + g;
    const start = clamp(snapped >= total ? down : snapped, 0, Math.max(0, total - 1));
    return { ...n, start, length: clamp(n.length, 1, Math.max(1, total - start)) };
  });
}

/** Vary velocities by up to ±`amount` so a part stops sounding typed-in. Deterministic for a given seed. */
export function humanizeNotes(notes: readonly DawNote[], amount = 0.15, seed = 1): DawNote[] {
  const a = clamp(amount, 0, 0.5);
  let state = (Math.floor(seed) || 1) >>> 0;
  return notes.map((n) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const r = state / 0xffffffff; // 0..1
    return { ...n, velocity: clamp(Math.round((n.velocity + (r * 2 - 1) * a) * 100) / 100, 0.05, 1) };
  });
}

/** Pull every out-of-key note onto the nearest scale tone. */
export function snapNotesToScale(notes: readonly DawNote[], root: number, scale: ScaleId): DawNote[] {
  return notes.map((n) => ({ ...n, pitch: clamp(snapToScale(n.pitch, root, scale), 0, 127) }));
}

// ---------------------------------------------------------------------------
// Starter projects

/** One long root note under each chord of a progression — a bass line two octaves below the chords. */
export function bassLineNotes(project: Pick<DawProject, "root" | "scale" | "bars">, degrees: readonly number[], octave = 1): DawNote[] {
  if (degrees.length === 0) return [];
  const total = totalSteps(project);
  const slot = progressionChordSteps(total, degrees.length);
  const roots = progressionChords(project, degrees, { octave }).map((tones) => tones[0]);
  const notes: DawNote[] = [];
  for (let start = 0, k = 0; start < total; start += slot, k++) {
    const len = Math.min(slot, total - start);
    notes.push({ id: uid("nte"), pitch: roots[k % roots.length], start, length: Math.max(1, len - 2), velocity: 1 });
  }
  return notes;
}

export interface Starter {
  id: string;
  name: string;
  blurb: string;
  bpm: number;
  scale: ScaleId;
  bars: number;
  swing?: number;
  groove: string;
  progression: string;
  style: ChordStyle;
  keysPreset: string;
  bassPreset: string;
}

/** Ready-to-edit starting points: a groove, a chord part and a bass line in the key you pick. */
export const STARTERS: Starter[] = [
  { id: "trap", name: "Trap", blurb: "Half-time snare, rolling hats, a dark pluck arp and an 808.", bpm: 140, scale: "minor", bars: 4, groove: "trap", progression: "1767", style: "arpUp", keysPreset: "chrome-pluck", bassPreset: "sub-808" },
  { id: "boombap", name: "Boom bap", blurb: "Swung drums under mellow electric-piano chords.", bpm: 90, scale: "dorian", bars: 4, swing: 0.5, groove: "boombap", progression: "2511", style: "block", keysPreset: "glass-keys", bassPreset: "velvet-bass" },
  { id: "house", name: "House", blurb: "Four on the floor, off-beat hats and organ chords.", bpm: 124, scale: "minor", bars: 4, groove: "house", progression: "1637", style: "block", keysPreset: "drawbar-organ", bassPreset: "velvet-bass" },
  { id: "dembow", name: "Dembow", blurb: "The 3-3-2 snare bounce with a bell arpeggio.", bpm: 96, scale: "minor", bars: 4, groove: "dembow", progression: "6415", style: "arpUpDown", keysPreset: "dream-bell", bassPreset: "sub-808" },
  { id: "breaks", name: "Breaks", blurb: "A busy breakbeat, a bright lead line and a growling bass.", bpm: 134, scale: "minor", bars: 4, groove: "break", progression: "1637", style: "arpDown", keysPreset: "neon-lead", bassPreset: "reese-bass" },
  { id: "lofi", name: "Lo-fi", blurb: "Slow, swung and soft: pad chords over a half-time beat.", bpm: 78, scale: "major", bars: 4, swing: 0.55, groove: "halftime", progression: "1564", style: "block", keysPreset: "satin-pad", bassPreset: "velvet-bass" },
];

/**
 * A new project built from a starter. The starter's tempo, scale and loop length are only
 * defaults — whatever the caller passes (the New Project form) wins, and the parts are
 * written in that key. Unknown starters return null.
 */
export function createStarterProject(
  starterId: string,
  opts: { name?: string; bpm?: number; root?: number; scale?: ScaleId; bars?: number } = {},
): DawProject | null {
  const st = STARTERS.find((x) => x.id === starterId);
  if (!st) return null;
  const p = createProject(opts.name?.trim() || `${st.name} starter`, opts.bpm ?? st.bpm, opts.root ?? 9, opts.scale ?? st.scale, opts.bars ?? st.bars);
  const degrees = (PROGRESSIONS.find((x) => x.id === st.progression) ?? PROGRESSIONS[0]).degrees;
  const drums = applyGroove(p.tracks[0], st.groove);
  const keys: DawTrack = { ...p.tracks[1], name: "Chords", preset: st.keysPreset, notes: buildProgressionNotes(p, degrees, { style: st.style, octave: 3 }) };
  const bass: DawTrack = { ...createTrack("keys", totalSteps(p), 2), name: "Bass", color: TRACK_COLORS[5], preset: st.bassPreset, notes: bassLineNotes(p, degrees, 1) };
  return { ...p, tracks: [drums, keys, bass], ...(st.swing ? { swing: st.swing } : {}) };
}

// ---------------------------------------------------------------------------
// Loop length

/** Whether the loop can be doubled without passing the 8-bar limit. */
export function canDoubleLoop(p: Pick<DawProject, "bars">): boolean {
  return clamp(Math.round(p.bars) || 1, 1, 8) * 2 <= 8;
}

/**
 * Double the loop and copy bars 1–N into N+1–2N (drum patterns and notes).
 * Recorded takes are audio, not pattern data: each stays where it was recorded.
 * Returns the same project when doubling would pass 8 bars.
 */
export function doubleLoop(p: DawProject): DawProject {
  if (!canDoubleLoop(p)) return p;
  const bars = clamp(Math.round(p.bars) || 1, 1, 8);
  const half = bars * STEPS_PER_BAR;
  const tracks = p.tracks.map((t) => {
    const copy: DawTrack = { ...t, fx: { ...t.fx } };
    if (t.kind === "drums" && t.steps) {
      const rows = {} as Record<DrumId, boolean[]>;
      for (const d of DRUM_IDS) {
        const row = Array.from({ length: half }, (_, i) => !!t.steps![d][i]);
        rows[d] = [...row, ...row];
      }
      copy.steps = rows;
    }
    if (t.kind === "keys" && t.notes) {
      const first = t.notes.filter((n) => n.start < half);
      copy.notes = [
        ...first.map((n) => ({ ...n })),
        ...first.map((n) => ({ ...n, id: uid("nte"), start: n.start + half, length: Math.min(n.length, half - n.start) })),
      ];
    }
    if (t.kind === "audio" && t.clips) copy.clips = t.clips.map((c) => ({ ...c }));
    return copy;
  });
  return { ...p, bars: bars * 2, tracks };
}

// ---------------------------------------------------------------------------
// Tracks + device storage

/** A full copy with fresh track and note ids. Audio clips keep their ids, so both tracks play the same take. */
export function duplicateTrack(track: DawTrack, color?: string): DawTrack {
  const copy: DawTrack = { ...track, id: uid("trk"), name: `${track.name} copy`.slice(0, 40), fx: { ...track.fx }, solo: false };
  if (color) copy.color = color;
  if (track.steps) {
    const rows = {} as Record<DrumId, boolean[]>;
    for (const d of DRUM_IDS) rows[d] = [...track.steps[d]];
    copy.steps = rows;
  }
  if (track.notes) copy.notes = track.notes.map((n) => ({ ...n, id: uid("nte") }));
  if (track.knobs) copy.knobs = { ...track.knobs };
  if (track.clips) copy.clips = track.clips.map((c) => ({ ...c }));
  return copy;
}

export function projectClipIds(project: Pick<DawProject, "tracks">): Set<string> {
  const ids = new Set<string>();
  for (const t of project.tracks) for (const c of t.clips ?? []) ids.add(c.id);
  return ids;
}

/** Takes seen this session that no project on the device references any more — safe to delete from storage. */
export function orphanedClipIds(seen: Iterable<string>, projects: readonly Pick<DawProject, "tracks">[]): string[] {
  const used = new Set<string>();
  for (const p of projects) for (const id of projectClipIds(p)) used.add(id);
  return [...new Set(seen)].filter((id) => !used.has(id));
}

/** File name → a tidy clip name ("My Beat (final).wav" → "My Beat (final)"). */
export function clipNameFromFile(fileName: string): string {
  const base = [...fileName.replace(/\.[A-Za-z0-9]{1,5}$/, "")].map((ch) => (ch.charCodeAt(0) < 32 ? " " : ch)).join("").trim();
  return (base || "Imported audio").slice(0, 60);
}

// ---------------------------------------------------------------------------
// Export peak limiter

/**
 * Turn a rendered mix down just enough that its loudest sample sits at `ceiling`.
 * It never boosts: a mix already under the ceiling is left untouched (gain 1).
 * Returns the gain applied, so exports stop clipping when a mix runs over full scale.
 */
export function limitPeak(channels: Float32Array[], ceiling = 0.98): number {
  let peak = 0;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      const v = Math.abs(ch[i]);
      if (v > peak) peak = v;
    }
  }
  if (!Number.isFinite(peak) || !(peak > ceiling) || !(ceiling > 0)) return 1;
  const gain = ceiling / peak;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) ch[i] *= gain;
  return gain;
}

// ---------------------------------------------------------------------------
// Standard MIDI File export

export const MIDI_PPQ = 480;
export const MIDI_TICKS_PER_STEP = MIDI_PPQ / 4;

/** General MIDI percussion keys for the eight pads. */
export const GM_DRUM_NOTES: Record<DrumId, number> = { kick: 36, snare: 38, clap: 39, hat: 42, ohat: 46, rim: 37, tom: 45, crash: 49 };

/** Closest General MIDI program (0-based) for each synth preset, so the file opens with a sensible sound. */
export const GM_PROGRAMS: Record<string, number> = {
  "chrome-pluck": 80,
  "glass-keys": 4,
  "satin-pad": 89,
  "sub-808": 38,
  "velvet-bass": 33,
  "neon-lead": 81,
  "dream-bell": 10,
  "reese-bass": 39,
  "drawbar-organ": 16,
};

/** MIDI variable-length quantity. */
export function midiVarLen(value: number): number[] {
  let v = Math.max(0, Math.floor(value));
  const out = [v & 0x7f];
  v = Math.floor(v / 128);
  while (v > 0) {
    out.unshift((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  return out;
}

function asciiBytes(text: string, max = 60): number[] {
  return [...text.slice(0, max)].map((ch) => {
    const code = ch.charCodeAt(0);
    return code >= 32 && code < 127 ? code : 63; // "?"
  });
}

function metaEvent(type: number, data: number[]): number[] {
  return [0xff, type, ...midiVarLen(data.length), ...data];
}

interface MidiEvent {
  tick: number;
  /** Lower sorts first at the same tick: setup, then note-offs, then note-ons. */
  order: number;
  bytes: number[];
}

function trackChunk(events: MidiEvent[], endTick: number): number[] {
  const sorted = [...events].sort((a, b) => a.tick - b.tick || a.order - b.order);
  const body: number[] = [];
  let last = 0;
  for (const ev of sorted) {
    const tick = Math.max(last, Math.round(ev.tick));
    body.push(...midiVarLen(tick - last), ...ev.bytes);
    last = tick;
  }
  body.push(...midiVarLen(Math.max(0, Math.round(endTick) - last)), 0xff, 0x2f, 0x00);
  const len = body.length;
  return [0x4d, 0x54, 0x72, 0x6b, (len >>> 24) & 0xff, (len >>> 16) & 0xff, (len >>> 8) & 0xff, len & 0xff, ...body];
}

/**
 * The loop as a Standard MIDI File (format 1, 480 PPQ): a tempo track plus one
 * track per audible drum/keys track. Drums land on the GM percussion channel,
 * swing is written into the note timing, and audio takes are left out (MIDI
 * carries notes, not recordings).
 */
export function encodeMidi(project: DawProject): Uint8Array {
  const total = totalSteps(project);
  const endTick = total * MIDI_TICKS_PER_STEP;
  const swing = projectSwing(project);
  const tickOf = (step: number) => Math.round((step + swingDelaySteps(step, swing)) * MIDI_TICKS_PER_STEP);
  const usPerQuarter = Math.round(60_000_000 / clamp(Math.round(project.bpm) || 120, 20, 400));

  const chunks: number[][] = [];
  chunks.push(
    trackChunk(
      [
        { tick: 0, order: 0, bytes: metaEvent(0x03, asciiBytes(project.name || "999 Studio")) },
        { tick: 0, order: 0, bytes: metaEvent(0x51, [(usPerQuarter >>> 16) & 0xff, (usPerQuarter >>> 8) & 0xff, usPerQuarter & 0xff]) },
        { tick: 0, order: 0, bytes: metaEvent(0x58, [4, 2, 24, 8]) },
      ],
      endTick,
    ),
  );

  let nextChannel = 0;
  for (const track of project.tracks) {
    if (!trackAudible(project.tracks, track)) continue;
    const events: MidiEvent[] = [{ tick: 0, order: 0, bytes: metaEvent(0x03, asciiBytes(track.name || "Track", 40)) }];
    if (track.kind === "drums" && track.steps) {
      for (const d of DRUM_IDS) {
        track.steps[d].forEach((on, step) => {
          if (!on || step >= total) return;
          const tick = tickOf(step);
          events.push({ tick, order: 2, bytes: [0x99, GM_DRUM_NOTES[d], 100] });
          events.push({ tick: Math.min(endTick, tick + MIDI_TICKS_PER_STEP / 2), order: 1, bytes: [0x89, GM_DRUM_NOTES[d], 0] });
        });
      }
    } else if (track.kind === "keys" && track.notes) {
      const channel = nextChannel;
      nextChannel = (nextChannel + 1) % 16;
      if (nextChannel === 9) nextChannel = 10; // 9 is the GM percussion channel
      events.push({ tick: 0, order: 0, bytes: [0xc0 | channel, GM_PROGRAMS[track.preset ?? ""] ?? 80] });
      for (const n of track.notes) {
        if (n.start < 0 || n.start >= total) continue;
        const pitch = clamp(Math.round(n.pitch), 0, 127);
        const on = tickOf(n.start);
        const off = Math.max(on + 1, Math.min(endTick, (n.start + Math.max(1, n.length)) * MIDI_TICKS_PER_STEP));
        events.push({ tick: on, order: 2, bytes: [0x90 | channel, pitch, clamp(Math.round(n.velocity * 127), 1, 127)] });
        events.push({ tick: off, order: 1, bytes: [0x80 | channel, pitch, 0] });
      }
    } else {
      continue;
    }
    if (events.length > (track.kind === "keys" ? 2 : 1)) chunks.push(trackChunk(events, endTick));
  }

  const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, (chunks.length >>> 8) & 0xff, chunks.length & 0xff, (MIDI_PPQ >>> 8) & 0xff, MIDI_PPQ & 0xff];
  const size = header.length + chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(size);
  out.set(header, 0);
  let off = header.length;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

/** Safe download name for exports ("My Beat!!" → "My Beat"). */
export function exportFileName(projectName: string, ext: string): string {
  const base = projectName.replace(/[^\w\- ]+/g, "").trim() || "999-studio";
  return `${base}.${ext.replace(/^\./, "")}`;
}
