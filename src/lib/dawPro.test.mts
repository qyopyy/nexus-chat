import { test } from "node:test";
import assert from "node:assert/strict";
import { createMidiRegion, createNote, createProject, createTrack, pitchForDrum, type DawNote } from "./daw.ts";
import {
  accentBeats,
  centrePans,
  clearSoloMute,
  doubleNotes,
  mirrorNotes,
  rampVelocity,
  shufflePitches,
  staccatoNotes,
  stretchNotes,
  swingNotes,
  CHORD_STYLES,
  GM_DRUM_NOTES,
  MIDI_PPQ,
  MIDI_TICKS_PER_STEP,
  PROGRESSIONS,
  applyEuclid,
  buildProgressionNotes,
  chordName,
  chordScale,
  chordSlots,
  clearDrumRow,
  diatonicChord,
  drumRowCount,
  encodeMidi,
  euclidPattern,
  humanizeNotes,
  legatoNotes,
  midiTracks,
  midiVarLen,
  notesSpan,
  progressionChords,
  repeatFirstBar,
  reverseNotes,
  shiftDrumRow,
  toBass,
  writeDrumRow,
} from "./dawPro.ts";

const show = (p: boolean[]) => p.map((x) => (x ? "x" : ".")).join("");
const at = (notes: DawNote[], pitch: number) => notes.filter((n) => n.pitch === pitch).map((n) => n.start).sort((a, b) => a - b);
const KICK = pitchForDrum("kick");
const HAT = pitchForDrum("hat");

test("euclidPattern: the classic rhythms, rotation, and the edges", () => {
  assert.equal(show(euclidPattern(3, 8)), "x..x..x.");
  assert.equal(show(euclidPattern(4, 16)), "x...x...x...x...");
  assert.equal(show(euclidPattern(5, 8)), "x.x.xx.x");
  assert.equal(show(euclidPattern(2, 8)), "x...x...");
  assert.equal(show(euclidPattern(3, 8, 1)), ".x..x..x");
  assert.equal(show(euclidPattern(3, 8, -1)), "..x..x.x");
  assert.equal(show(euclidPattern(3, 8, 8)), "x..x..x.");
  assert.equal(show(euclidPattern(0, 8)), "........");
  assert.equal(show(euclidPattern(8, 8)), "xxxxxxxx");
  assert.equal(show(euclidPattern(99, 4)), "xxxx");
  assert.equal(show(euclidPattern(-2, 4)), "....");
  // Every count from 0 to the number of steps gives exactly that many hits.
  for (let n = 1; n <= 16; n++) for (let k = 0; k <= n; k++) assert.equal(euclidPattern(k, n).filter(Boolean).length, k, `${k}/${n}`);
});

test("drum rows: a Euclid row replaces only that pad, in every bar of the pattern", () => {
  const before = [createNote(KICK, 0), createNote(KICK, 5), createNote(HAT, 2), createNote(HAT, 40)];
  const after = applyEuclid(before, KICK, 3, 0, 16, 32, 0.7);
  assert.deepEqual(at(after, KICK), [0, 6, 11, 16, 22, 27]);
  assert.deepEqual(at(after, HAT), [2, 40]); // the other pad, parked hit included, is untouched
  assert.ok(after.filter((n) => n.pitch === KICK).every((n) => n.velocity === 0.7 && n.length === 1));
  assert.equal(drumRowCount(after, KICK, 32), 6);
  assert.equal(drumRowCount(after, HAT, 32), 1);
  // A bar shorter than 16 steps (3/4 time) repeats on its own length.
  assert.deepEqual(at(writeDrumRow([], HAT, euclidPattern(3, 12), 24), HAT), [0, 4, 8, 12, 16, 20]);
  assert.deepEqual(writeDrumRow(before, KICK, [], 32).length, 2);
});

test("drum rows: shift wraps around the pattern, clear removes one pad", () => {
  const notes = [createNote(KICK, 0), createNote(KICK, 15), createNote(HAT, 3)];
  assert.deepEqual(at(shiftDrumRow(notes, KICK, 1, 16), KICK), [0, 1]);
  assert.deepEqual(at(shiftDrumRow(notes, KICK, -1, 16), KICK), [14, 15]);
  assert.deepEqual(at(shiftDrumRow(notes, KICK, 16, 16), KICK), [0, 15]);
  assert.deepEqual(at(shiftDrumRow(notes, KICK, 1, 16), HAT), [3]);
  // Ids survive a shift, so a selection stays a selection.
  assert.deepEqual(shiftDrumRow(notes, KICK, 1, 16).map((n) => n.id), notes.map((n) => n.id));
  assert.deepEqual(at(clearDrumRow(notes, KICK), HAT), [3]);
  assert.equal(clearDrumRow(notes, KICK).length, 1);
});

test("repeatFirstBar: bar one replaces what the later bars held", () => {
  const notes = [createNote(60, 0, 2), createNote(64, 8, 12), createNote(67, 20, 1), createNote(72, 70, 1)];
  const out = repeatFirstBar(notes, 16, 48);
  assert.deepEqual(at(out, 60), [0, 16, 32]);
  assert.deepEqual(at(out, 64), [8, 24, 40]);
  assert.deepEqual(at(out, 67), []); // what was in bar two is gone
  assert.deepEqual(at(out, 72), [70]); // a note parked past the pattern stays parked
  // A note that would run past the end of the pattern is cut there.
  assert.equal(out.find((n) => n.pitch === 64 && n.start === 40)!.length, 8);
  // One bar: nothing to repeat into.
  assert.equal(repeatFirstBar(notes, 16, 16).length, notes.length);
});

test("chords: the chords of a key, in any of the eight scales", () => {
  // A minor: Am Bdim C Dm Em F G
  const names = (root: number, scale: Parameters<typeof diatonicChord>[1], sevenths = false) =>
    [1, 2, 3, 4, 5, 6, 7].map((d) => chordName(diatonicChord(root, scale, d, 3, sevenths ? 4 : 3)));
  assert.deepEqual(names(9, "minor"), ["Am", "Bdim", "C", "Dm", "Em", "F", "G"]);
  assert.deepEqual(names(0, "major"), ["C", "Dm", "Em", "F", "G", "Am", "Bdim"]);
  assert.deepEqual(names(0, "major", true), ["Cmaj7", "Dm7", "Em7", "Fmaj7", "G7", "Am7", "Bm7b5"]);
  assert.deepEqual(names(9, "harmonicMinor"), ["Am", "Bdim", "Caug", "Dm", "E", "F", "G#dim"]);
  assert.deepEqual(names(2, "dorian"), ["Dm", "Em", "F", "G", "Am", "Bdim", "C"]);
  // Five- and six-note scales borrow their parent, so there is always a third to stack.
  assert.equal(chordScale("minorPent"), "minor");
  assert.equal(chordScale("blues"), "minor");
  assert.equal(chordScale("majorPent"), "major");
  assert.deepEqual(names(9, "minorPent"), names(9, "minor"));
  assert.deepEqual(diatonicChord(9, "minor", 1, 3), [57, 60, 64]); // A3 C4 E4
  assert.deepEqual(diatonicChord(9, "minor", 8, 3), [69, 72, 76]); // degree 8 is the octave
  assert.equal(chordName([]), "");
  assert.equal(chordName([60]), "C");
});

test("progressions: every one resolves to real chords, and its slots fill the pattern exactly", () => {
  assert.equal(new Set(PROGRESSIONS.map((p) => p.id)).size, PROGRESSIONS.length);
  const song = { root: 9, scale: "minor" as const };
  for (const p of PROGRESSIONS) {
    const chords = progressionChords(song, p.degrees);
    assert.equal(chords.length, p.degrees.length, p.id);
    for (const c of chords) assert.match(chordName(c), /^[A-G]#?(m|dim|aug)?$/, p.id);
    for (const total of [16, 32, 64, 12, 24, 48]) {
      const slots = chordSlots(total, chords.length);
      assert.equal(slots[0].start, 0, `${p.id}/${total}`);
      for (let i = 1; i < slots.length; i++) assert.equal(slots[i].start, slots[i - 1].start + slots[i - 1].length, `${p.id}/${total}`);
      const last = slots[slots.length - 1];
      assert.equal(last.start + last.length, total, `${p.id}/${total}`);
    }
  }
  assert.deepEqual(progressionChords(song, [1, 6, 3, 7]).map(chordName), ["Am", "F", "C", "G"]);
  assert.deepEqual(progressionChords(song, [1, 6], { sevenths: true, octave: 2 }).map(chordName), ["Am7", "Fmaj7"]);
  assert.deepEqual(chordSlots(64, 4), [0, 16, 32, 48].map((start) => ({ start, length: 16 })));
  assert.deepEqual(chordSlots(16, 8).map((s) => s.length), [2, 2, 2, 2, 2, 2, 2, 2]);
});

test("buildProgressionNotes: block chords, arpeggios and bass lines", () => {
  const chords = progressionChords({ root: 9, scale: "minor" }, [1, 6, 3, 7]);
  const block = buildProgressionNotes(chords, 64, "block");
  assert.equal(block.length, 12);
  assert.deepEqual(block.filter((n) => n.start === 16).map((n) => n.pitch), chords[1]);
  assert.ok(block.every((n) => n.length === 16));
  const up = buildProgressionNotes(chords, 64, "arpUp");
  assert.equal(up.length, 32); // eighth notes
  assert.deepEqual(up.slice(0, 4).map((n) => n.pitch), [57, 60, 64, 57]);
  assert.deepEqual(buildProgressionNotes(chords, 64, "arpDown").slice(0, 4).map((n) => n.pitch), [64, 60, 57, 64]);
  assert.deepEqual(buildProgressionNotes(chords, 64, "arpUpDown").slice(0, 5).map((n) => n.pitch), [57, 60, 64, 60, 57]);
  // The first note of each chord is accented.
  assert.ok(up[0].velocity > up[1].velocity && up[8].velocity > up[9].velocity);
  const held = buildProgressionNotes(chords, 64, "bassHeld");
  assert.deepEqual(held.map((n) => [n.pitch, n.start, n.length]), [[45, 0, 16], [41, 16, 16], [36, 32, 16], [43, 48, 16]]);
  const eighths = buildProgressionNotes(chords, 64, "bassEighths");
  assert.equal(eighths.length, 32);
  assert.ok(eighths.slice(0, 8).every((n) => n.pitch === 45 && n.length === 2));
  // Nothing ever runs past the pattern.
  for (const style of CHORD_STYLES) for (const total of [16, 24, 40]) for (const n of buildProgressionNotes(chords, total, style.id)) assert.ok(n.start + n.length <= total + 1e-6, `${style.id}/${total}`);
  assert.equal(toBass(57), 45);
  assert.equal(toBass(84), 36);
  assert.equal(toBass(12), 24);
});

test("humanizeNotes: velocities move within the amount, the same seed gives the same result, nothing else changes", () => {
  const notes = Array.from({ length: 24 }, (_, i) => createNote(60 + (i % 5), i, 1, 0.8));
  const a = humanizeNotes(notes, 0.15, 7);
  const b = humanizeNotes([...notes].reverse(), 0.15, 7).reverse();
  assert.deepEqual(a.map((n) => n.velocity), b.map((n) => n.velocity)); // order in the array does not matter
  assert.notDeepEqual(a.map((n) => n.velocity), humanizeNotes(notes, 0.15, 8).map((n) => n.velocity));
  assert.ok(a.every((n) => n.velocity >= 0.65 - 1e-9 && n.velocity <= 0.95 + 1e-9));
  assert.ok(new Set(a.map((n) => n.velocity)).size > 12);
  assert.deepEqual(a.map((n) => [n.id, n.pitch, n.start, n.length]), notes.map((n) => [n.id, n.pitch, n.start, n.length]));
  assert.deepEqual(humanizeNotes(notes, 0, 3).map((n) => n.velocity), notes.map((n) => n.velocity));
  assert.ok(humanizeNotes([createNote(60, 0, 1, 1)], 0.5, 2)[0].velocity <= 1);
  assert.ok(humanizeNotes([createNote(60, 0, 1, 0.05)], 0.5, 2)[0].velocity >= 0.05);
});

test("legatoNotes and reverseNotes", () => {
  const notes = [createNote(60, 0, 1), createNote(64, 0, 1), createNote(62, 4, 1), createNote(65, 10, 2)];
  const leg = legatoNotes(notes, 16);
  assert.deepEqual(leg.map((n) => n.length), [4, 4, 6, 6]); // a chord stays a chord; the last note runs to the end
  assert.deepEqual(leg.map((n) => n.id), notes.map((n) => n.id));
  assert.equal(legatoNotes([createNote(60, 0, 20)], 16)[0].length, 20); // never shortens the last note
  const rev = reverseNotes(notes, 0, 16);
  assert.deepEqual(rev.map((n) => [n.pitch, n.start, n.length]), [[60, 15, 1], [64, 15, 1], [62, 11, 1], [65, 4, 2]]);
  // Reversing twice is where it started.
  assert.deepEqual(reverseNotes(rev, 0, 16).map((n) => [n.pitch, n.start, n.length]), notes.map((n) => [n.pitch, n.start, n.length]));
  // Inside a selection's own span.
  const part = [createNote(60, 4, 1), createNote(62, 6, 2)];
  assert.deepEqual(notesSpan(part), { from: 4, to: 8 });
  assert.deepEqual(reverseNotes(part, 4, 8).map((n) => n.start), [7, 4]);
  assert.equal(notesSpan([]), null);
});

function readMidi(bytes: Uint8Array) {
  const text = (o: number, n: number) => String.fromCharCode(...bytes.slice(o, o + n));
  const u32 = (o: number) => ((bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0;
  const u16 = (o: number) => (bytes[o] << 8) | bytes[o + 1];
  assert.equal(text(0, 4), "MThd");
  assert.equal(u32(4), 6);
  const head = { format: u16(8), tracks: u16(10), ppq: u16(12) };
  const tracks: { tick: number; status: number; data: number[] }[][] = [];
  let o = 14;
  while (o < bytes.length) {
    assert.equal(text(o, 4), "MTrk");
    const end = o + 8 + u32(o + 4);
    o += 8;
    const events: { tick: number; status: number; data: number[] }[] = [];
    let tick = 0;
    while (o < end) {
      let delta = 0;
      for (;;) {
        const b = bytes[o++];
        delta = (delta << 7) | (b & 0x7f);
        if (!(b & 0x80)) break;
      }
      tick += delta;
      const status = bytes[o++];
      if (status === 0xff) {
        const type = bytes[o++];
        const len = bytes[o++];
        events.push({ tick, status: 0xff00 | type, data: [...bytes.slice(o, o + len)] });
        o += len;
      } else {
        const len = (status & 0xf0) === 0xc0 ? 1 : 2;
        events.push({ tick, status, data: [...bytes.slice(o, o + len)] });
        o += len;
      }
    }
    assert.equal(o, end);
    tracks.push(events);
  }
  return { head, tracks };
}

test("encodeMidi: a valid format-1 file with tempo, time signature, repeating patterns, and drums on channel 10", () => {
  const p = createProject("My Song", 140, 9, "minor", 4);
  const drums = createTrack("drums", 0, "Drums");
  // A one-bar pattern that repeats over two bars on the timeline.
  drums.regions = [{ ...createMidiRegion(16, 32, "Beat", [createNote(KICK, 0, 1, 1), createNote(pitchForDrum("snap"), 4, 1, 0.5)]), loopLength: 16 }];
  const keys = createTrack("keys", 1, "Keys");
  keys.regions = [createMidiRegion(0, 16, "Chords", [createNote(57, 0, 8, 0.8), createNote(60, 8, 20, 0.8)])];
  const voice = createTrack("audio", 2, "Voice");
  const empty = createTrack("keys", 3, "Empty");
  p.tracks = [drums, keys, voice, empty];
  assert.deepEqual(midiTracks(p).map((t) => t.name), ["Drums", "Keys"]);

  const { head, tracks } = readMidi(encodeMidi(p, (t) => (t.name === "Keys" ? 4 : null)));
  assert.deepEqual(head, { format: 1, tracks: 3, ppq: MIDI_PPQ });
  // Conductor: name, tempo (140 bpm = 428571 µs per beat), 4/4.
  const [conductor, drumTrack, keyTrack] = tracks;
  assert.equal(String.fromCharCode(...conductor[0].data), "My Song");
  const tempo = conductor.find((e) => e.status === 0xff51)!.data;
  assert.equal((tempo[0] << 16) | (tempo[1] << 8) | tempo[2], 428571);
  assert.deepEqual(conductor.find((e) => e.status === 0xff58)!.data, [4, 2, 24, 8]);
  assert.equal(conductor.at(-1)!.status, 0xff2f);
  // Drums: channel 10, General MIDI notes, the pattern written out twice from step 16.
  const kicks = drumTrack.filter((e) => e.status === 0x99 && e.data[0] === GM_DRUM_NOTES.kick);
  assert.deepEqual(kicks.map((e) => e.tick), [16 * MIDI_TICKS_PER_STEP, 32 * MIDI_TICKS_PER_STEP]);
  assert.equal(kicks[0].data[1], 127);
  assert.deepEqual(drumTrack.filter((e) => e.status === 0x99 && e.data[0] === GM_DRUM_NOTES.snap).map((e) => e.tick), [20 * MIDI_TICKS_PER_STEP, 36 * MIDI_TICKS_PER_STEP]);
  assert.equal(drumTrack.filter((e) => e.status === 0x99).length, drumTrack.filter((e) => e.status === 0x89).length);
  // Keys: channel 1, the program asked for, and a note that outlasts its region is cut at the region's end.
  assert.deepEqual(keyTrack.find((e) => (e.status & 0xf0) === 0xc0), { tick: 0, status: 0xc0, data: [4] });
  const offs = keyTrack.filter((e) => e.status === 0x80);
  assert.deepEqual(offs.map((e) => [e.data[0], e.tick]), [[57, 8 * MIDI_TICKS_PER_STEP], [60, 16 * MIDI_TICKS_PER_STEP]]);
  // At one tick a note-off comes before a note-on, so a repeated note is never cut by its own ending.
  const eight = keyTrack.filter((e) => e.tick === 8 * MIDI_TICKS_PER_STEP).map((e) => e.status);
  assert.deepEqual(eight, [0x80, 0x90]);
});

test("encodeMidi: an empty song is still a readable file; var-len numbers are right", () => {
  const { head, tracks } = readMidi(encodeMidi(createProject("Empty")));
  assert.deepEqual(head, { format: 1, tracks: 1, ppq: MIDI_PPQ });
  assert.equal(tracks[0].at(-1)!.status, 0xff2f);
  assert.deepEqual(midiVarLen(0), [0]);
  assert.deepEqual(midiVarLen(127), [0x7f]);
  assert.deepEqual(midiVarLen(128), [0x81, 0x00]);
  assert.deepEqual(midiVarLen(0x3fff), [0xff, 0x7f]);
  assert.deepEqual(midiVarLen(0x4000), [0x81, 0x80, 0x00]);
  // Sixteen instrument tracks never land on the drum channel.
  const big = createProject("Big");
  big.tracks = Array.from({ length: 16 }, (_, i) => {
    const t = createTrack("keys", i, `K${i}`);
    t.regions = [createMidiRegion(0, 16, "P", [createNote(60, 0, 1)])];
    return t;
  });
  const channels = readMidi(encodeMidi(big)).tracks.slice(1).map((t) => t.find((e) => (e.status & 0xf0) === 0x90)!.status & 0x0f);
  assert.ok(!channels.includes(9));
  assert.equal(new Set(channels).size, 15);
});

// ---- shaping tools (1.108.0)
const nt = (id: string, pitch: number, start: number, length = 1, velocity = 0.8): DawNote => ({ id, pitch, start, length, velocity });

test("Staccato halves every note and never goes under a quarter step", () => {
  const out = staccatoNotes([nt("a", 60, 0, 4), nt("b", 62, 4, 1), nt("c", 64, 5, 0.3)]);
  assert.deepEqual(out.map((n) => n.length), [2, 0.5, 0.25]);
  assert.deepEqual(out.map((n) => [n.id, n.pitch, n.start]), [["a", 60, 0], ["b", 62, 4], ["c", 64, 5]], "nothing else moves");
});

test("Mirror turns the tune upside down about the middle of its range, and stays in key when given one", () => {
  const tune = [nt("a", 60, 0), nt("b", 64, 1), nt("c", 67, 2), nt("d", 72, 3)];
  assert.deepEqual(mirrorNotes(tune).map((n) => n.pitch), [72, 68, 65, 60]);
  assert.deepEqual(mirrorNotes(mirrorNotes(tune)).map((n) => n.pitch), [60, 64, 67, 72], "twice is back where it began");
  const inKey = mirrorNotes(tune, 0, "major").map((n) => n.pitch);
  for (const p of inKey) assert.ok([0, 2, 4, 5, 7, 9, 11].includes(p % 12), `${p} is in C major`);
  assert.equal(inKey[0], 72);
  assert.equal(inKey[3], 60);
  assert.deepEqual(mirrorNotes([]), []);
  assert.deepEqual(mirrorNotes([nt("x", 127, 0), nt("y", 0, 1)]).map((n) => n.pitch), [0, 127], "never off the keyboard");
});

test("Swell and Fade ramp the loudness evenly across the notes by where they start", () => {
  const notes = [nt("a", 60, 0), nt("b", 60, 2), nt("c", 60, 4), nt("d", 60, 8)];
  assert.deepEqual(rampVelocity(notes, 0.3, 1).map((n) => n.velocity), [0.3, 0.475, 0.65, 1]);
  assert.deepEqual(rampVelocity(notes, 1, 0.3).map((n) => n.velocity), [1, 0.825, 0.65, 0.3]);
  assert.deepEqual(rampVelocity([nt("a", 60, 4), nt("b", 64, 4)], 0.3, 1).map((n) => n.velocity), [1, 1], "one moment: all at the end value");
  assert.deepEqual(rampVelocity(notes, -1, 3).map((n) => n.velocity), [0.05, 0.05, 1, 1], "kept inside what a note can be");
});

test("Double time and Half time keep the shape and respect the end of the pattern", () => {
  const notes = [nt("a", 60, 4, 2), nt("b", 62, 8, 2), nt("c", 64, 12, 4)];
  assert.deepEqual(stretchNotes(notes, 0.5, 4, 16).map((n) => [n.start, n.length]), [[4, 1], [6, 1], [8, 2]]);
  assert.deepEqual(stretchNotes(notes, 2, 4, 16).map((n) => [n.id, n.start, n.length]), [["a", 4, 4], ["b", 12, 4]], "the note that would start past the end is left out");
  assert.deepEqual(stretchNotes([nt("a", 60, 0, 6)], 2, 0, 8).map((n) => n.length), [8], "and one that would run past it is cut there");
  assert.deepEqual(stretchNotes([nt("a", 60, 0, 0.25)], 0.5, 0, 8).map((n) => n.length), [0.25], "nothing shorter than a quarter step");
});

test("Add octave copies each note twelve up, quieter, and never doubles up or leaves the keyboard", () => {
  const out = doubleNotes([nt("a", 60, 0, 2, 0.8), nt("b", 72, 0, 2, 0.8), nt("c", 120, 4)]);
  assert.equal(out.length, 4, "a gets a copy at 72? no: b is already there. b gets 84. c would be 132: off the keyboard");
  const extra = out.filter((n) => !["a", "b", "c"].includes(n.id));
  assert.deepEqual(extra.map((n) => [n.pitch, n.start, n.length, n.velocity]), [[84, 0, 2, 0.64]]);
  assert.deepEqual(doubleNotes([nt("a", 60, 0)], -12).map((n) => n.pitch), [60, 48]);
  assert.equal(new Set(doubleNotes([nt("a", 60, 0), nt("b", 62, 1)], 12, (n) => n.id + "!").map((n) => n.id)).size, 4, "the copies have ids of their own");
});

test("Shuffle deals the same pitches out in another order, the same way for the same seed", () => {
  const tune = [nt("a", 60, 0), nt("b", 62, 1), nt("c", 64, 2), nt("d", 65, 3), nt("e", 67, 4), nt("f", 69, 5)];
  const one = shufflePitches(tune, 3);
  assert.deepEqual(one.map((n) => [n.id, n.start]), tune.map((n) => [n.id, n.start]), "the rhythm is untouched");
  assert.deepEqual(one.map((n) => n.pitch).sort((x, y) => x - y), [60, 62, 64, 65, 67, 69], "the same pitches");
  assert.notDeepEqual(one.map((n) => n.pitch), tune.map((n) => n.pitch), "in another order");
  assert.deepEqual(shufflePitches(tune, 3), one);
  assert.notDeepEqual(shufflePitches(tune, 4).map((n) => n.pitch), one.map((n) => n.pitch));
});

test("Accent brings out the beat: on it louder, between softer", () => {
  const out = accentBeats([nt("a", 60, 0, 1, 0.6), nt("b", 60, 2, 1, 0.6), nt("c", 60, 4, 1, 0.95), nt("d", 60, 5, 1, 0.1)], 4, 0.15);
  assert.deepEqual(out.map((n) => n.velocity), [0.75, 0.45, 1, 0.05]);
});

test("Swing brings the off-beat in late and ends it where it ended; a second press changes nothing", () => {
  const notes = [nt("a", 60, 0, 2), nt("b", 60, 2, 2), nt("c", 60, 4, 1), nt("d", 60, 6, 0.5), nt("e", 60, 7, 1)];
  const out = swingNotes(notes, 4, 1);
  assert.deepEqual(out.map((n) => n.start), [0, 2.6667, 4, 6.6667, 7]);
  assert.deepEqual(out.map((n) => n.length), [2, 1.3333, 1, 0.25, 1]);
  assert.deepEqual(swingNotes(out, 4, 1), out, "already swung: left alone");
  assert.deepEqual(swingNotes(notes, 4, 0).map((n) => n.start), [0, 2, 4, 6, 7], "no swing asked for, none given");
  assert.deepEqual(swingNotes(notes, 4, 0.6).map((n) => n.start), [0, 2.4, 4, 6.4, 7]);
});

test("the mixer's two resets: every track heard again, every track back in the middle", () => {
  const p = createProject("Mix");
  const a = { ...createTrack("drums", 0), mute: true, pan: -0.5 };
  const b = { ...createTrack("synth", 1), solo: true, pan: 0.25, auto: { pan: [{ id: "p", t: 0, v: 0.25 }] } };
  const c = createTrack("synth", 2);
  const project = { ...p, tracks: [a, b, c] };
  const heard = clearSoloMute(project);
  assert.ok(heard.tracks.every((t) => !t.solo && !t.mute));
  assert.equal(heard.tracks[2], c, "a track with nothing to clear is the same object");
  assert.equal(clearSoloMute(heard), heard, "nothing to clear: the same project");
  const mid = centrePans(project);
  assert.equal(mid.tracks[0].pan, 0);
  assert.equal(mid.tracks[1].pan, 0.25, "a pan drawn as a lane is left to its lane");
  assert.equal(centrePans(mid), mid);
});
