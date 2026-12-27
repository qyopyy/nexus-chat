// 999 Studio — producer tools, rebuilt on the 2.0 song model (1.101.0).
//
// A first version of these tools reached main on 2026-12-26 written for the
// 1.98 model (drum `steps`, track `notes`) and was removed the same day
// because it could not compile against Studio 2.0. This is the rebuild: the
// same ideas — Euclidean rhythms, row tools, chord progressions, bass lines,
// note tools, MIDI export — as pure functions over the 2.0 shapes, where a
// pattern is a MidiRegion's notes (steps from the region start, any length)
// and a drum hit is a note on the pad's pitch.
//
// Pure: no audio, no DOM. Everything here returns new arrays; ids of notes
// that survive an edit are kept, so selection and undo keep working.

import {
  DRUMS,
  clamp,
  createNote,
  degreeToMidi,
  drumForPitch,
  isAutomated,
  NOTE_NAMES,
  snapNotesToScale,
  unrollMidi,
  type DawNote,
  type DawProject,
  type DawTrack,
  type DrumId,
  type ScaleId,
} from "./daw.ts";

const EPS = 1e-6;

// ---------------------------------------------------------------------------
// Drums: Euclidean rhythms and row tools

/**
 * `pulses` hits spread as evenly as possible over `steps`, turned right by
 * `rotate`. 3 over 8 is the tresillo (x..x..x.), 4 over 16 four-on-the-floor.
 */
export function euclidPattern(pulses: number, steps: number, rotate = 0): boolean[] {
  const n = Math.max(1, Math.floor(steps));
  const k = clamp(Math.floor(pulses), 0, n);
  const base = Array.from({ length: n }, (_, i) => k > 0 && (i * k) % n < k);
  const r = ((Math.floor(rotate) % n) + n) % n;
  return r ? base.map((_, i) => base[(i - r + n) % n]) : base;
}

const onPad = (n: DawNote, pitch: number) => Math.round(n.pitch) === pitch;

/** How many hits a pad has inside the pattern. */
export function drumRowCount(notes: readonly DawNote[], pitch: number, loopLength: number): number {
  return notes.filter((n) => onPad(n, pitch) && n.start < loopLength - EPS).length;
}

/** Replace one pad's hits with a one-bar pattern repeated over every bar of the pattern. Other pads are untouched. */
export function writeDrumRow(notes: readonly DawNote[], pitch: number, bar: readonly boolean[], loopLength: number, velocity = 0.85): DawNote[] {
  const out = notes.filter((n) => !onPad(n, pitch));
  if (!bar.length) return out;
  for (let s = 0; s < loopLength - EPS; s++) if (bar[s % bar.length]) out.push(createNote(pitch, s, 1, velocity));
  return out;
}

export function applyEuclid(notes: readonly DawNote[], pitch: number, pulses: number, rotate: number, spb: number, loopLength: number, velocity = 0.85): DawNote[] {
  return writeDrumRow(notes, pitch, euclidPattern(pulses, spb, rotate), loopLength, velocity);
}

/** Move one pad's hits `by` steps, wrapping around the end of the pattern. */
export function shiftDrumRow(notes: readonly DawNote[], pitch: number, by: number, loopLength: number): DawNote[] {
  if (!(loopLength > 0)) return [...notes];
  return notes.map((n) => {
    if (!onPad(n, pitch) || n.start >= loopLength - EPS) return n;
    const start = (((n.start + by) % loopLength) + loopLength) % loopLength;
    return { ...n, start: Math.round(start * 1e4) / 1e4 };
  });
}

export function clearDrumRow(notes: readonly DawNote[], pitch: number): DawNote[] {
  return notes.filter((n) => !onPad(n, pitch));
}

/**
 * Copy the first bar over every later bar of the pattern: what was in the
 * later bars is replaced. A note that would run past the end is cut there.
 */
export function repeatFirstBar(notes: readonly DawNote[], spb: number, loopLength: number): DawNote[] {
  const bars = Math.round(loopLength / spb);
  if (!(spb > 0) || bars < 2) return [...notes];
  const first = notes.filter((n) => n.start < spb - EPS);
  const parked = notes.filter((n) => n.start >= loopLength - EPS);
  const out = [...first, ...parked];
  for (let b = 1; b < bars; b++) {
    for (const n of first) {
      const start = n.start + b * spb;
      if (start >= loopLength - EPS) continue;
      out.push(createNote(n.pitch, start, Math.min(n.length, loopLength - start), n.velocity));
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Chords

/** Chords stack thirds, which needs seven notes: pentatonic and blues songs borrow their parent scale. */
export function chordScale(scale: ScaleId): ScaleId {
  if (scale === "minorPent" || scale === "blues") return "minor";
  if (scale === "majorPent") return "major";
  return scale;
}

/**
 * The chord on a degree of the song's scale (1 = the key's own chord), as
 * midi notes from the root up. `size` 3 is a triad, 4 adds the seventh.
 */
export function diatonicChord(root: number, scale: ScaleId, degree: number, octave = 3, size = 3): number[] {
  const s = chordScale(scale);
  const d = Math.round(degree) - 1;
  return Array.from({ length: clamp(Math.round(size), 1, 5) }, (_, i) => degreeToMidi(d + i * 2, root, s, octave));
}

/** "Am", "C", "G7", "Bdim", "Fmaj7" — from the notes of a chord, root first. */
export function chordName(tones: readonly number[]): string {
  if (!tones.length) return "";
  const pc = (m: number) => ((Math.round(m) % 12) + 12) % 12;
  const root = NOTE_NAMES[pc(tones[0])];
  const from = (i: number) => (tones[i] === undefined ? null : (((tones[i] - tones[0]) % 12) + 12) % 12);
  const third = from(1);
  const fifth = from(2);
  const seventh = from(3);
  let quality = "";
  if (third === 3 && fifth === 6) quality = "dim";
  else if (third === 4 && fifth === 8) quality = "aug";
  else if (third === 3) quality = "m";
  if (seventh === null) return `${root}${quality}`;
  if (quality === "dim") return seventh === 9 ? `${root}dim7` : `${root}m7b5`;
  if (quality === "aug") return seventh === 11 ? `${root}maj7#5` : `${root}7#5`;
  if (quality === "m") return seventh === 11 ? `${root}m(maj7)` : `${root}m7`;
  return seventh === 11 ? `${root}maj7` : `${root}7`;
}

export interface Progression {
  id: string;
  name: string;
  /** Scale degrees, 1-based, one per chord. */
  degrees: number[];
  /** Where it sits best; the tool works in any key either way. */
  mood: "major" | "minor" | "any";
}

export const PROGRESSIONS: Progression[] = [
  { id: "pop", name: "Four-chord pop", degrees: [1, 5, 6, 4], mood: "major" },
  { id: "axis", name: "Moody four-chord", degrees: [6, 4, 1, 5], mood: "major" },
  { id: "doowop", name: "Doo-wop", degrees: [1, 6, 4, 5], mood: "major" },
  { id: "rock", name: "Three-chord rock", degrees: [1, 4, 5, 4], mood: "any" },
  { id: "turnaround", name: "2-5-1 turnaround", degrees: [2, 5, 1, 6], mood: "major" },
  { id: "canon", name: "Canon", degrees: [1, 5, 6, 3, 4, 1, 4, 5], mood: "major" },
  { id: "anthem", name: "Minor anthem", degrees: [1, 6, 3, 7], mood: "minor" },
  { id: "sway", name: "Minor sway", degrees: [1, 7, 6, 7], mood: "minor" },
  { id: "fall", name: "Andalusian fall", degrees: [1, 7, 6, 5], mood: "minor" },
  { id: "ballad", name: "Minor ballad", degrees: [1, 4, 6, 5], mood: "minor" },
  { id: "dark", name: "Dark loop", degrees: [1, 3, 7, 6], mood: "minor" },
  { id: "vamp", name: "Two-chord vamp", degrees: [1, 4], mood: "any" },
];

export type ChordStyle = "block" | "arpUp" | "arpDown" | "arpUpDown" | "bassHeld" | "bassEighths";

export const CHORD_STYLES: { id: ChordStyle; label: string }[] = [
  { id: "block", label: "Block chords" },
  { id: "arpUp", label: "Arpeggio up" },
  { id: "arpDown", label: "Arpeggio down" },
  { id: "arpUpDown", label: "Arpeggio up-down" },
  { id: "bassHeld", label: "Bass line, held" },
  { id: "bassEighths", label: "Bass line, eighths" },
];

export interface ProgressionOptions {
  /** Octave of the chord roots (C-based; 3 holds the C below middle C). */
  octave?: number;
  sevenths?: boolean;
}

/** The chords of a progression in the song's key. */
export function progressionChords(project: Pick<DawProject, "root" | "scale">, degrees: readonly number[], opts: ProgressionOptions = {}): number[][] {
  return degrees.map((d) => diatonicChord(project.root, project.scale, d, opts.octave ?? 3, opts.sevenths ? 4 : 3));
}

/** Steps each chord gets when `count` chords share a pattern: whole beats, the last chord takes what is left. */
export function chordSlots(loopLength: number, count: number): { start: number; length: number }[] {
  const n = Math.max(1, Math.floor(count));
  const each = Math.max(1, Math.floor(loopLength / n / 4) * 4 || Math.floor(loopLength / n));
  const out: { start: number; length: number }[] = [];
  for (let i = 0; i < n; i++) {
    const start = i * each;
    if (start >= loopLength - EPS) break;
    out.push({ start, length: i === n - 1 ? loopLength - start : Math.min(each, loopLength - start) });
  }
  return out;
}

/** Bring a note into the bass register (C1–B2) keeping its name. */
export function toBass(midi: number): number {
  let m = Math.round(midi);
  while (m >= 48) m -= 12;
  while (m < 24) m += 12;
  return m;
}

/**
 * Notes for a progression across one pass of a pattern. Block holds each
 * chord; the arpeggios walk its notes in eighths; the bass styles play each
 * chord's root low, held or in eighths.
 */
export function buildProgressionNotes(chords: readonly (readonly number[])[], loopLength: number, style: ChordStyle, velocity = 0.8): DawNote[] {
  const notes: DawNote[] = [];
  const slots = chordSlots(loopLength, chords.length);
  slots.forEach((slot, i) => {
    const tones = chords[i];
    if (!tones?.length) return;
    if (style === "block") {
      for (const t of tones) notes.push(createNote(t, slot.start, slot.length, velocity));
      return;
    }
    if (style === "bassHeld") {
      notes.push(createNote(toBass(tones[0]), slot.start, slot.length, velocity));
      return;
    }
    const step = 2; // eighth notes
    const order =
      style === "arpDown"
        ? [...tones].reverse()
        : style === "arpUpDown"
          ? [...tones, ...[...tones].reverse().slice(1, -1)]
          : [...tones];
    for (let s = 0, k = 0; s < slot.length - EPS; s += step, k++) {
      const pitch = style === "bassEighths" ? toBass(tones[0]) : order[k % order.length];
      // The first note of each chord lands a touch harder, so the changes are heard.
      notes.push(createNote(pitch, slot.start + s, Math.min(step, slot.length - s), k === 0 ? Math.min(1, velocity + 0.1) : velocity));
    }
  });
  return notes;
}

// ---------------------------------------------------------------------------
// Note tools

/** A small deterministic generator: the same seed always gives the same feel, so undo and redo agree. */
function mulberry(seed: number): () => number {
  let a = (Math.floor(seed) || 1) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Vary how hard each note is played by up to `amount` either way, so a
 * drawn pattern stops sounding machine-flat. Timing is left on the grid.
 */
export function humanizeNotes(notes: readonly DawNote[], amount = 0.15, seed = 1): DawNote[] {
  const a = clamp(amount, 0, 0.5);
  const order = [...notes].sort((x, y) => x.start - y.start || x.pitch - y.pitch || x.id.localeCompare(y.id));
  const rand = mulberry(seed);
  const next = new Map<string, number>();
  for (const n of order) next.set(n.id, Math.round(clamp(n.velocity + (rand() * 2 - 1) * a, 0.05, 1) * 1000) / 1000);
  return notes.map((n) => ({ ...n, velocity: next.get(n.id) ?? n.velocity }));
}

/** Stretch every note to the start of the next one (the last ones to `end`): no gaps. Notes that start together stay a chord. */
export function legatoNotes(notes: readonly DawNote[], end: number): DawNote[] {
  const starts = [...new Set(notes.map((n) => n.start))].sort((a, b) => a - b);
  return notes.map((n) => {
    const after = starts.find((s) => s > n.start + EPS);
    const until = after ?? Math.max(end, n.start + n.length);
    return { ...n, length: Math.max(0.25, Math.round((until - n.start) * 1e4) / 1e4) };
  });
}

/** Play the notes backwards in time inside [from, to]: each note keeps its length and pitch. */
export function reverseNotes(notes: readonly DawNote[], from: number, to: number): DawNote[] {
  return notes.map((n) => {
    const end = Math.min(to, n.start + n.length);
    const start = Math.max(from, from + (to - end));
    return { ...n, start: Math.round(start * 1e4) / 1e4, length: Math.max(0.25, Math.round((end - n.start) * 1e4) / 1e4) };
  });
}

/** The span a set of notes covers: first start to last end. */
export function notesSpan(notes: readonly DawNote[]): { from: number; to: number } | null {
  if (!notes.length) return null;
  let from = Infinity;
  let to = -Infinity;
  for (const n of notes) {
    from = Math.min(from, n.start);
    to = Math.max(to, n.start + n.length);
  }
  return { from, to };
}

// ---------------------------------------------------------------------------
// MIDI file export

export const MIDI_PPQ = 480;
/** A step is a sixteenth note. */
export const MIDI_TICKS_PER_STEP = MIDI_PPQ / 4;

/** General MIDI percussion notes for the 16 pads, so the file plays as drums anywhere. */
export const GM_DRUM_NOTES: Record<DrumId, number> = {
  kick: 36,
  kick2: 35,
  snare: 38,
  snare2: 40,
  clap: 39,
  snap: 75,
  rim: 37,
  hat: 42,
  ohat: 46,
  shaker: 70,
  tomL: 41,
  tomM: 45,
  tomH: 48,
  crash: 49,
  ride: 51,
  perc: 56,
};

/** MIDI variable-length quantity. */
export function midiVarLen(value: number): number[] {
  let v = Math.max(0, Math.floor(value));
  const out = [v & 0x7f];
  while ((v >>= 7) > 0) out.unshift((v & 0x7f) | 0x80);
  return out;
}

const u16 = (v: number) => [(v >> 8) & 0xff, v & 0xff];
const u32 = (v: number) => [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff];
const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0) & 0x7f);
const utf8 = (s: string) => Array.from(new TextEncoder().encode(s.slice(0, 80)));
const meta = (type: number, data: number[]) => [0xff, type, ...midiVarLen(data.length), ...data];

type MidiEvent = { tick: number; order: number; bytes: number[] };

function chunk(id: string, events: MidiEvent[]): number[] {
  const sorted = [...events].sort((a, b) => a.tick - b.tick || a.order - b.order);
  const body: number[] = [];
  let at = 0;
  for (const e of sorted) {
    body.push(...midiVarLen(e.tick - at), ...e.bytes);
    at = e.tick;
  }
  body.push(0, 0xff, 0x2f, 0); // end of track
  return [...ascii(id), ...u32(body.length), ...body];
}

/** The instrument and drum tracks that have notes: what a MIDI file can carry. */
export function midiTracks(project: Pick<DawProject, "tracks">): DawTrack[] {
  return project.tracks.filter((t) => t.kind !== "audio" && t.regions.some((r) => r.type === "midi" && r.notes.length > 0));
}

/**
 * The song as a Standard MIDI File (format 1): a tempo track, then one
 * track per instrument or drum track, patterns written out as they repeat
 * on the timeline. Drums go to channel 10 on General MIDI notes. Recordings
 * and effects are not MIDI and are not in the file. `programFor` may give a
 * General MIDI program (0–127) per instrument track.
 */
export function encodeMidi(project: DawProject, programFor?: (track: DawTrack) => number | null | undefined): Uint8Array {
  const tracks = midiTracks(project);
  const usPerBeat = Math.round(60_000_000 / clamp(project.bpm, 20, 400));
  const conductor: MidiEvent[] = [
    { tick: 0, order: 0, bytes: meta(0x03, utf8(project.name || "999 Studio")) },
    { tick: 0, order: 1, bytes: meta(0x51, [(usPerBeat >> 16) & 0xff, (usPerBeat >> 8) & 0xff, usPerBeat & 0xff]) },
    { tick: 0, order: 2, bytes: meta(0x58, [clamp(Math.round(project.beatsPerBar), 1, 32), 2, 24, 8]) },
  ];
  const chunks: number[][] = [chunk("MTrk", conductor)];
  // Channel 10 (index 9) is percussion in General MIDI; instruments share the other fifteen.
  const melodic = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15];
  let used = 0;
  for (const track of tracks) {
    const drums = track.kind === "drums";
    const channel = drums ? 9 : melodic[used++ % melodic.length];
    const events: MidiEvent[] = [{ tick: 0, order: 0, bytes: meta(0x03, utf8(track.name)) }];
    const program = drums ? null : programFor?.(track);
    if (typeof program === "number") events.push({ tick: 0, order: 1, bytes: [0xc0 | channel, clamp(Math.round(program), 0, 127)] });
    for (const region of track.regions) {
      if (region.type !== "midi") continue;
      for (const n of unrollMidi(region).notes) {
        const start = region.start + n.start;
        const end = Math.min(region.start + region.length, start + n.length);
        if (end <= start + EPS) continue;
        const drum = drums ? drumForPitch(n.pitch) : null;
        const pitch = clamp(drums ? (drum ? GM_DRUM_NOTES[drum] : Math.round(n.pitch)) : Math.round(n.pitch), 0, 127);
        const on = Math.round(start * MIDI_TICKS_PER_STEP);
        const off = Math.max(on + 1, Math.round(end * MIDI_TICKS_PER_STEP));
        events.push({ tick: on, order: 3, bytes: [0x90 | channel, pitch, clamp(Math.round(n.velocity * 127), 1, 127)] });
        events.push({ tick: off, order: 2, bytes: [0x80 | channel, pitch, 0] });
      }
    }
    chunks.push(chunk("MTrk", events));
  }
  const header = [...ascii("MThd"), ...u32(6), ...u16(1), ...u16(chunks.length), ...u16(MIDI_PPQ)];
  return Uint8Array.from([...header, ...chunks.flat()]);
}

/** Pads in the order the step sequencer shows them, for pickers. */
export const DRUM_PADS = DRUMS.map((d) => ({ id: d.id, label: d.label, pitch: d.pitch }));

// ---------------------------------------------------------------------------
// Shaping tools (1.108.0): eight more ways to work on the picked notes, and two
// for the mixer. All of them are plain functions of the notes or the project.
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;

/** Halve the length of every note, never shorter than a quarter of a step: the opposite of Legato. */
export function staccatoNotes(notes: readonly DawNote[]): DawNote[] {
  return notes.map((n) => ({ ...n, length: Math.max(0.25, r4(n.length / 2)) }));
}

/** Turn the melody upside down about the middle of its range. With a key, each note then lands on the nearest note of it. */
export function mirrorNotes(notes: readonly DawNote[], root?: number, scale?: ScaleId): DawNote[] {
  if (!notes.length) return [];
  let lo = 127;
  let hi = 0;
  for (const n of notes) {
    lo = Math.min(lo, n.pitch);
    hi = Math.max(hi, n.pitch);
  }
  const flipped = notes.map((n) => ({ ...n, pitch: clamp(lo + hi - n.pitch, 0, 127) }));
  return root === undefined || scale === undefined ? flipped : snapNotesToScale(flipped, root, scale);
}

/** Loudness that climbs or falls evenly from the first note to the last, by where each starts: a swell (from low to high) or a fade. */
export function rampVelocity(notes: readonly DawNote[], from: number, to: number): DawNote[] {
  if (!notes.length) return [];
  let first = Infinity;
  let last = -Infinity;
  for (const n of notes) {
    first = Math.min(first, n.start);
    last = Math.max(last, n.start);
  }
  return notes.map((n) => ({ ...n, velocity: r3(clamp(from + (to - from) * (last > first ? (n.start - first) / (last - first) : 1), 0.05, 1)) }));
}

/** The same notes at another speed, measured from `from`: 0.5 plays them twice as fast, 2 half as fast. A note that would start at or past `end` is left out, and one that would run past it is cut there. */
export function stretchNotes(notes: readonly DawNote[], factor: number, from: number, end: number): DawNote[] {
  const f = clamp(factor, 0.125, 8);
  const out: DawNote[] = [];
  for (const n of notes) {
    const start = r4(from + (n.start - from) * f);
    if (start >= end - EPS) continue;
    out.push({ ...n, start, length: Math.max(0.25, Math.min(r4(n.length * f), r4(end - start))) });
  }
  return out;
}

/** A copy of every note `semis` away (12 is an octave up), a little quieter. A copy that would leave the keyboard, or land on a note that is already there, is left out. */
export function doubleNotes(notes: readonly DawNote[], semis = 12, makeId: (n: DawNote) => string = (n) => `${n.id}:${semis}`): DawNote[] {
  const have = new Set(notes.map((n) => `${n.pitch}@${n.start}`));
  const extra: DawNote[] = [];
  for (const n of notes) {
    const pitch = n.pitch + semis;
    const key = `${pitch}@${n.start}`;
    if (pitch < 0 || pitch > 127 || have.has(key)) continue;
    have.add(key);
    extra.push({ ...n, id: makeId(n), pitch, velocity: r3(Math.max(0.05, n.velocity * 0.8)) });
  }
  return [...notes, ...extra];
}

/** The same rhythm with the pitches dealt out in another order: the same hand for the same seed, and never a pitch that was not there. */
export function shufflePitches(notes: readonly DawNote[], seed = 1): DawNote[] {
  const order = [...notes].sort((x, y) => x.start - y.start || x.pitch - y.pitch || x.id.localeCompare(y.id));
  const pitches = order.map((n) => n.pitch);
  const rand = mulberry(seed);
  for (let i = pitches.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pitches[i], pitches[j]] = [pitches[j], pitches[i]];
  }
  const next = new Map(order.map((n, i) => [n.id, pitches[i]]));
  return notes.map((n) => ({ ...n, pitch: next.get(n.id) ?? n.pitch }));
}

/** Notes that start on a beat a little louder, the ones between a little softer: the pulse brought out. */
export function accentBeats(notes: readonly DawNote[], stepsPerBeat: number, amount = 0.15): DawNote[] {
  return notes.map((n) => {
    const beats = n.start / stepsPerBeat;
    const on = Math.abs(beats - Math.round(beats)) < 1e-4;
    return { ...n, velocity: r3(clamp(n.velocity + (on ? amount : -amount), 0.05, 1)) };
  });
}

/** Swing: every note that starts halfway through a beat comes in late, by up to a third of the half beat (amount 1), and ends where it did. Notes that are not on the half beat are left alone, so swinging twice changes nothing more. */
export function swingNotes(notes: readonly DawNote[], stepsPerBeat: number, amount = 0.6): DawNote[] {
  const late = (clamp(amount, 0, 1) * stepsPerBeat) / 6;
  return notes.map((n) => {
    const inBeat = n.start - Math.floor(n.start / stepsPerBeat + 1e-9) * stepsPerBeat;
    if (Math.abs(inBeat - stepsPerBeat / 2) > 1e-4 || late <= 0) return { ...n };
    return { ...n, start: r4(n.start + late), length: Math.max(0.25, r4(n.length - late)) };
  });
}

/** Every track heard again: no solos, no mutes. The same project when there was nothing to clear. */
export function clearSoloMute(project: DawProject): DawProject {
  if (!project.tracks.some((t) => t.solo || t.mute)) return project;
  return { ...project, tracks: project.tracks.map((t) => (t.solo || t.mute ? { ...t, solo: false, mute: false } : t)) };
}

/** Every track back in the middle of the picture. A track whose pan is drawn as a lane keeps it. The same project when nothing was off centre. */
export function centrePans(project: DawProject): DawProject {
  const off = (t: DawTrack) => t.pan !== 0 && !isAutomated(t, "pan");
  if (!project.tracks.some(off)) return project;
  return { ...project, tracks: project.tracks.map((t) => (off(t) ? { ...t, pan: 0 } : t)) };
}
