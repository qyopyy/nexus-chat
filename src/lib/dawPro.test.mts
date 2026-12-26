import { test } from "node:test";
import assert from "node:assert/strict";
import { DRUM_IDS, STEPS_PER_BAR, createDemoProject, createProject, createTrack, isInScale, parseProject, serializeProject, totalSteps } from "./daw.ts";
import type { DawProject, DawTrack } from "./daw.ts";
import {
  CHORD_STYLES,
  DRUM_GROOVES,
  GM_DRUM_NOTES,
  HISTORY_LIMIT,
  MIDI_PPQ,
  MIDI_TICKS_PER_STEP,
  PROGRESSIONS,
  applyEuclid,
  applyGroove,
  buildProgressionNotes,
  chordName,
  chordScale,
  clearDrums,
  clipNameFromFile,
  createHistory,
  diatonicChord,
  drumHitCount,
  duplicateTrack,
  encodeMidi,
  euclidPattern,
  exportFileName,
  fillFromFirstBar,
  historyRecord,
  historyRedo,
  historyUndo,
  humanizeNotes,
  keyRootMidi,
  midiVarLen,
  orphanedClipIds,
  parsePattern,
  progressionChordSteps,
  progressionChords,
  projectSwing,
  quantizeNotes,
  scaleDegreeMidi,
  setDrumRow,
  shiftDrumRow,
  snapNotesToScale,
  swingDelaySteps,
  swingPercent,
  transposeNotes,
} from "./dawPro.ts";

const named = (name: string): DawProject => ({ ...createProject(name, 120, 0, "major", 1) });
const hits = (row: boolean[]) => row.map((on, i) => (on ? i : -1)).filter((i) => i >= 0);

// ---------------------------------------------------------------- history

test("history: undo and redo walk the edits in order", () => {
  const a = named("a");
  const b = named("b");
  const c = named("c");
  let h = createHistory();
  h = historyRecord(h, a, 1000); // editing a → b
  h = historyRecord(h, b, 5000); // editing b → c
  assert.equal(h.past.length, 2);
  const u1 = historyUndo(h, c)!;
  assert.equal(u1.project, b);
  const u2 = historyUndo(u1.history, b)!;
  assert.equal(u2.project, a);
  assert.equal(historyUndo(u2.history, a), null);
  const r1 = historyRedo(u2.history, a)!;
  assert.equal(r1.project, b);
  const r2 = historyRedo(r1.history, b)!;
  assert.equal(r2.project, c);
  assert.equal(historyRedo(r2.history, c), null);
});

test("history: a burst of edits is one undo step, a pause opens the next", () => {
  const states = Array.from({ length: 6 }, (_, i) => named(`s${i}`));
  let h = createHistory();
  h = historyRecord(h, states[0], 1000);
  h = historyRecord(h, states[1], 1100); // same drag
  h = historyRecord(h, states[2], 1300); // same drag (gap measured from the previous edit)
  assert.equal(h.past.length, 1);
  assert.equal(h.past[0], states[0], "undo returns to the state before the gesture began");
  h = historyRecord(h, states[3], 2500);
  assert.equal(h.past.length, 2);
  // Recording the same snapshot twice (React strict-mode double invoke) never duplicates a step.
  assert.equal(historyRecord(h, states[3], 9000).past.length, 2);
});

test("history: a new edit after undo drops redo and always opens a fresh step", () => {
  const a = named("a");
  const b = named("b");
  let h = historyRecord(createHistory(), a, 1000);
  const undone = historyUndo(h, b)!;
  assert.equal(undone.history.future.length, 1);
  h = historyRecord(undone.history, a, 1001); // 1 ms later, but undo reset the gesture clock
  assert.equal(h.future.length, 0);
  assert.equal(h.past.length, 1);
  assert.equal(h.past[0], a);
});

test("history: capped so a long session cannot grow without bound", () => {
  let h = createHistory();
  for (let i = 0; i < HISTORY_LIMIT + 25; i++) h = historyRecord(h, named(`p${i}`), i * 10_000);
  assert.equal(h.past.length, HISTORY_LIMIT);
  assert.equal(h.past[h.past.length - 1].name, `p${HISTORY_LIMIT + 24}`);
});

// ------------------------------------------------------------------ swing

test("swing: only off-beat 16ths move, by at most half a step", () => {
  assert.equal(swingDelaySteps(0, 1), 0);
  assert.equal(swingDelaySteps(2, 1), 0);
  assert.equal(swingDelaySteps(1, 1), 0.5);
  assert.equal(swingDelaySteps(7, 0.5), 0.25);
  assert.equal(swingDelaySteps(3, 0), 0);
  assert.equal(swingDelaySteps(3, 9), 0.5, "clamped");
  assert.equal(swingDelaySteps(3, Number.NaN), 0);
  assert.equal(swingPercent(0), 50);
  assert.equal(swingPercent(1), 75);
  assert.equal(swingPercent(2 / 3), 67);
  assert.equal(projectSwing({}), 0);
  assert.equal(projectSwing({ swing: 0.4 }), 0.4);
  assert.equal(projectSwing({ swing: 7 }), 1);
});

test("swing: saved with the project, and absent from straight projects", () => {
  const p = createProject("Swung", 96, 0, "major", 2);
  const straight = parseProject(serializeProject(p))!;
  assert.equal("swing" in straight, false, "old and straight projects keep their exact shape");
  const swung = parseProject(serializeProject({ ...p, swing: 0.6 }))!;
  assert.equal(swung.swing, 0.6);
  assert.equal(parseProject(serializeProject({ ...p, swing: 42 }))!.swing, 1);
  assert.equal("swing" in parseProject(JSON.stringify({ ...p, swing: "lots" }))!, false);
});

// ------------------------------------------------------------- drum tools

test("euclid: known rhythms, exact pulse counts, rotation", () => {
  assert.deepEqual(hits(euclidPattern(3, 8)), [0, 3, 6], "tresillo");
  assert.deepEqual(hits(euclidPattern(4, 16)), [0, 4, 8, 12], "four on the floor");
  assert.deepEqual(hits(euclidPattern(2, 16)), [0, 8]);
  assert.deepEqual(hits(euclidPattern(3, 8, 1)), [1, 4, 7]);
  assert.deepEqual(hits(euclidPattern(3, 8, -1)), [2, 5, 7]);
  assert.deepEqual(euclidPattern(0, 4), [false, false, false, false]);
  assert.deepEqual(euclidPattern(9, 4), [true, true, true, true], "pulses clamp to the step count");
  for (let n = 1; n <= 16; n++) {
    for (let k = 0; k <= n; k++) {
      assert.equal(euclidPattern(k, n).filter(Boolean).length, k, `E(${k},${n})`);
      assert.equal(euclidPattern(k, n, 5).filter(Boolean).length, k, `E(${k},${n}) rotated`);
    }
  }
});

test("drum rows: euclid tiles every bar, shift wraps, clear and bar-1 fill", () => {
  const drums = createTrack("drums", 32, 0);
  const e = applyEuclid(drums, "hat", 4);
  assert.deepEqual(hits(e.steps!.hat), [0, 4, 8, 12, 16, 20, 24, 28]);
  assert.equal(drums.steps!.hat.some(Boolean), false, "the original track is untouched");
  const shifted = shiftDrumRow(e, "hat", -1);
  assert.deepEqual(hits(shifted.steps!.hat), [3, 7, 11, 15, 19, 23, 27, 31]);
  assert.deepEqual(hits(shiftDrumRow(shifted, "hat", 1).steps!.hat), hits(e.steps!.hat));
  const custom = setDrumRow(e, "kick", [true, false, false]);
  assert.deepEqual(hits(custom.steps!.kick).slice(0, 4), [0, 3, 6, 9]);
  assert.equal(setDrumRow(custom, "kick", []).steps!.kick.some(Boolean), false);
  const oneRow = clearDrums(custom, "hat");
  assert.equal(oneRow.steps!.hat.some(Boolean), false);
  assert.equal(oneRow.steps!.kick.some(Boolean), true);
  assert.equal(drumHitCount(clearDrums(custom)), 0);
  // bar 1 → all bars
  const lopsided = createTrack("drums", 32, 0);
  lopsided.steps!.snare[4] = true;
  lopsided.steps!.snare[30] = true;
  assert.deepEqual(hits(fillFromFirstBar(lopsided).steps!.snare), [4, 20]);
  // tools never touch non-drum tracks
  const keys = createTrack("keys", 32, 1);
  assert.equal(applyEuclid(keys, "kick", 4), keys);
  assert.equal(clearDrums(keys), keys);
  assert.equal(drumHitCount(keys), 0);
});

test("grooves: every starter is one clean bar and fills the loop", () => {
  assert.ok(DRUM_GROOVES.length >= 8);
  assert.equal(new Set(DRUM_GROOVES.map((g) => g.id)).size, DRUM_GROOVES.length);
  for (const g of DRUM_GROOVES) {
    assert.ok(g.name && g.hint, g.id);
    for (const [drum, pattern] of Object.entries(g.rows)) {
      assert.ok((DRUM_IDS as string[]).includes(drum), `${g.id}: ${drum}`);
      assert.equal(parsePattern(pattern).length, STEPS_PER_BAR, `${g.id}/${drum} is 16 steps`);
    }
    assert.ok(g.rows.kick, `${g.id} has a kick`);
    const track = applyGroove(createTrack("drums", 48, 0), g.id);
    for (const d of DRUM_IDS) {
      const row = track.steps![d];
      assert.equal(row.length, 48);
      assert.deepEqual(row.slice(16, 32), row.slice(0, 16), `${g.id}/${d} repeats in bar 2`);
      assert.deepEqual(row.slice(32, 48), row.slice(0, 16), `${g.id}/${d} repeats in bar 3`);
    }
    assert.ok(drumHitCount(track) > 0);
  }
  const dembow = applyGroove(createTrack("drums", 16, 0), "dembow");
  assert.deepEqual(hits(dembow.steps!.snare), [3, 6, 11, 14]);
  assert.deepEqual(hits(dembow.steps!.kick), [0, 4, 8, 12]);
  // a groove replaces what was there, and an unknown id changes nothing
  const busy = createTrack("drums", 16, 0);
  busy.steps!.tom = busy.steps!.tom.map(() => true);
  assert.equal(applyGroove(busy, "house").steps!.tom.some(Boolean), false);
  assert.equal(applyGroove(busy, "nope"), busy);
});

// ------------------------------------------------------------------ chords

test("chords: diatonic triads and sevenths in the project key", () => {
  const a3 = keyRootMidi(9, 3);
  assert.equal(a3, 57);
  assert.equal(keyRootMidi(0, 3), 48);
  assert.deepEqual(diatonicChord(a3, "minor", 0), [57, 60, 64]);
  assert.equal(chordName(diatonicChord(a3, "minor", 0)), "Am");
  assert.deepEqual(diatonicChord(a3, "minor", 5), [53, 57, 60], "VI drops an octave to stay near the tonic");
  assert.equal(chordName(diatonicChord(a3, "minor", 5)), "F");
  const c3 = keyRootMidi(0, 3);
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 6].map((d) => chordName(diatonicChord(c3, "major", d))),
    ["C", "Dm", "Em", "F", "G", "Am", "Bdim"],
  );
  assert.equal(chordName(diatonicChord(c3, "major", 0, 4)), "Cmaj7");
  assert.equal(chordName(diatonicChord(c3, "major", 4, 4)), "G7");
  assert.equal(chordName(diatonicChord(c3, "major", 1, 4)), "Dm7");
  assert.equal(chordName(diatonicChord(a3, "harmonicMinor", 2)), "Caug");
  assert.equal(chordName([]), "");
  // degrees run past the octave and below it
  assert.equal(scaleDegreeMidi(48, "major", 7), 60);
  assert.equal(scaleDegreeMidi(48, "major", -1), 47);
  // pentatonic / blues keys borrow their parent scale so chords are real triads
  assert.equal(chordScale("minorPent"), "minor");
  assert.equal(chordScale("blues"), "minor");
  assert.equal(chordScale("majorPent"), "major");
  assert.equal(chordScale("dorian"), "dorian");
  assert.equal(chordName(diatonicChord(a3, "minorPent", 0)), "Am");
});

test("progressions: chords fill the loop on whole beats for every loop length", () => {
  assert.equal(progressionChordSteps(16, 4), 4);
  assert.equal(progressionChordSteps(32, 4), 8);
  assert.equal(progressionChordSteps(48, 4), 12);
  assert.equal(progressionChordSteps(64, 4), 16);
  assert.equal(progressionChordSteps(128, 4), 32);
  assert.equal(progressionChordSteps(16, 9), 4, "never shorter than a beat");
  assert.ok(PROGRESSIONS.length >= 6);
  assert.equal(new Set(PROGRESSIONS.map((p) => p.id)).size, PROGRESSIONS.length);
  for (const prog of PROGRESSIONS) {
    assert.ok(prog.degrees.length >= 2 && prog.degrees.every((d) => d >= 0 && d <= 6), prog.id);
  }
  const anthem = PROGRESSIONS.find((p) => p.id === "1564")!;
  assert.deepEqual(progressionChords({ root: 0, scale: "major" }, anthem.degrees).map(chordName), ["C", "G", "Am", "F"]);
  for (const bars of [1, 2, 3, 4, 6, 8]) {
    const project = { root: 9, scale: "minor" as const, bars };
    const total = totalSteps(project);
    const notes = buildProgressionNotes(project, anthem.degrees);
    const slot = progressionChordSteps(total, 4);
    assert.equal(notes.length, Math.ceil(total / slot) * 3, `${bars} bars: three tones per chord`);
    for (const n of notes) {
      assert.ok(n.start >= 0 && n.start + n.length <= total, `${bars} bars: note stays in the loop`);
      assert.equal(n.start % 4, 0);
      assert.ok(isInScale(n.pitch, 9, "minor"));
    }
    assert.equal(new Set(notes.map((n) => n.id)).size, notes.length);
  }
  assert.deepEqual(buildProgressionNotes({ root: 0, scale: "major", bars: 1 }, []), []);
});

test("progressions: arpeggio styles walk the chord tones in order", () => {
  const project = { root: 0, scale: "major" as const, bars: 2 };
  assert.deepEqual(CHORD_STYLES.map((s) => s.id), ["block", "arpUp", "arpDown", "arpUpDown"]);
  const up = buildProgressionNotes(project, [0, 3], { style: "arpUp" });
  // 32 steps, 2 chords → 16 steps each, 8th notes → 8 notes per chord
  assert.equal(up.length, 16);
  assert.deepEqual(up.slice(0, 4).map((n) => n.pitch), [48, 52, 55, 60]);
  assert.deepEqual(up.slice(8, 12).map((n) => n.pitch), [53, 57, 60, 65]);
  assert.ok(up.every((n) => n.length === 2 && n.start % 2 === 0 && n.start + n.length <= 32));
  assert.equal(up[0].velocity, 0.95);
  assert.equal(up[1].velocity, 0.78);
  const down = buildProgressionNotes(project, [0], { style: "arpDown" });
  assert.deepEqual(down.slice(0, 4).map((n) => n.pitch), [60, 55, 52, 48]);
  const upDown = buildProgressionNotes(project, [0], { style: "arpUpDown", rate: 1 });
  assert.deepEqual(upDown.slice(0, 7).map((n) => n.pitch), [48, 52, 55, 60, 55, 52, 48]);
  assert.equal(upDown.length, 32);
  const sevenths = buildProgressionNotes(project, [0], { style: "arpUp", sevenths: true, octave: 4 });
  assert.deepEqual(sevenths.slice(0, 4).map((n) => n.pitch), [60, 64, 67, 71]);
});

// -------------------------------------------------------------- note tools

test("note tools: transpose moves the part as a block and stops at the MIDI edge", () => {
  const notes = [
    { id: "a", pitch: 60, start: 0, length: 2, velocity: 0.9 },
    { id: "b", pitch: 67, start: 4, length: 2, velocity: 0.5 },
  ];
  assert.deepEqual(transposeNotes(notes, 12).map((n) => n.pitch), [72, 79]);
  assert.deepEqual(transposeNotes(notes, -1).map((n) => n.pitch), [59, 66]);
  assert.deepEqual(transposeNotes(notes, 500).map((n) => n.pitch), [120, 127], "interval kept at the top edge");
  assert.deepEqual(transposeNotes(notes, -500).map((n) => n.pitch), [0, 7]);
  assert.deepEqual(transposeNotes([], 3), []);
  assert.equal(notes[0].pitch, 60, "input untouched");
});

test("note tools: quantize, humanize and snap to scale", () => {
  const notes = [
    { id: "a", pitch: 61, start: 1, length: 2, velocity: 0.9 },
    { id: "b", pitch: 64, start: 3, length: 4, velocity: 0.9 },
    { id: "c", pitch: 66, start: 15, length: 6, velocity: 0.9 },
  ];
  const q = quantizeNotes(notes, 2, 16);
  assert.deepEqual(q.map((n) => n.start), [0, 2, 14], "ties snap earlier; the last note stays inside the loop");
  assert.deepEqual(q.map((n) => n.length), [2, 4, 2]);
  assert.deepEqual(quantizeNotes(notes, 4, 16).map((n) => n.start), [0, 4, 12]);
  const h1 = humanizeNotes(notes, 0.2, 7);
  const h2 = humanizeNotes(notes, 0.2, 7);
  assert.deepEqual(h1, h2, "deterministic for a seed");
  assert.notDeepEqual(h1.map((n) => n.velocity), humanizeNotes(notes, 0.2, 8).map((n) => n.velocity));
  for (const n of h1) assert.ok(n.velocity >= 0.69 && n.velocity <= 1, `velocity ${n.velocity} within ±0.2 and capped`);
  assert.deepEqual(humanizeNotes(notes, 0, 3).map((n) => n.velocity), [0.9, 0.9, 0.9]);
  const snapped = snapNotesToScale(notes, 0, "major");
  assert.deepEqual(snapped.map((n) => n.pitch), [60, 64, 65]);
  assert.ok(snapped.every((n) => isInScale(n.pitch, 0, "major")));
});

// ------------------------------------------------------- tracks + storage

test("duplicate track: a deep copy with fresh ids that shares recorded takes", () => {
  const demo = createDemoProject();
  const keys = demo.tracks[1];
  const copy = duplicateTrack({ ...keys, solo: true }, "#00C2FF");
  assert.notEqual(copy.id, keys.id);
  assert.equal(copy.name, "Chrome Keys copy");
  assert.equal(copy.color, "#00C2FF");
  assert.equal(copy.solo, false);
  assert.equal(copy.notes!.length, keys.notes!.length);
  assert.ok(copy.notes!.every((n, i) => n.id !== keys.notes![i].id && n.pitch === keys.notes![i].pitch));
  copy.notes![0].pitch = 1;
  copy.fx.delayOn = true;
  copy.knobs!.tone = 0;
  assert.notEqual(keys.notes![0].pitch, 1);
  assert.equal(keys.fx.delayOn, false);
  assert.notEqual(keys.knobs!.tone, 0);
  const drums = duplicateTrack(demo.tracks[0]);
  drums.steps!.kick[1] = true;
  assert.equal(demo.tracks[0].steps!.kick[1], false);
  const audio: DawTrack = { ...createTrack("audio", 32, 2), clips: [{ id: "clp_1", name: "Take 1", startStep: 0, durationSec: 2, transpose: 0 }] };
  assert.equal(duplicateTrack(audio).clips![0].id, "clp_1");
  assert.equal(duplicateTrack({ ...audio, name: "x".repeat(40) }).name.length, 40);
});

test("storage clean-up: only takes no project references are purged", () => {
  const withClips = (ids: string[]): DawProject => ({
    ...createProject("p"),
    tracks: [{ ...createTrack("audio", 64, 0), clips: ids.map((id) => ({ id, name: id, startStep: 0, durationSec: 1, transpose: 0 })) }],
  });
  const current = withClips(["keep"]);
  const other = withClips(["shared"]);
  assert.deepEqual(orphanedClipIds(["keep", "gone", "shared", "gone"], [current, other]), ["gone"]);
  assert.deepEqual(orphanedClipIds([], [current]), []);
  assert.deepEqual(orphanedClipIds(["a"], []), ["a"]);
  assert.equal(clipNameFromFile("My Beat (final).wav"), "My Beat (final)");
  assert.equal(clipNameFromFile(".mp3"), "Imported audio");
  assert.equal(clipNameFromFile("vocal\ttake.m4a"), "vocal take");
  assert.equal(clipNameFromFile(`${"n".repeat(90)}.flac`).length, 60);
  assert.equal(exportFileName("My Beat!! (v2)", "mid"), "My Beat v2.mid");
  assert.equal(exportFileName("???", ".wav"), "999-studio.wav");
});

// -------------------------------------------------------------------- MIDI

interface ParsedTrack {
  events: { tick: number; status: number; data: number[] }[];
  endTick: number;
}

function parseMidi(bytes: Uint8Array): { format: number; ntrks: number; division: number; tracks: ParsedTrack[] } {
  const str = (o: number) => String.fromCharCode(...bytes.slice(o, o + 4));
  const u32 = (o: number) => ((bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0;
  const u16 = (o: number) => (bytes[o] << 8) | bytes[o + 1];
  assert.equal(str(0), "MThd");
  assert.equal(u32(4), 6);
  const out = { format: u16(8), ntrks: u16(10), division: u16(12), tracks: [] as ParsedTrack[] };
  let pos = 14;
  while (pos < bytes.length) {
    assert.equal(str(pos), "MTrk");
    const len = u32(pos + 4);
    const end = pos + 8 + len;
    assert.ok(end <= bytes.length, "chunk length stays inside the file");
    let p = pos + 8;
    let tick = 0;
    const track: ParsedTrack = { events: [], endTick: -1 };
    const varLen = () => {
      let v = 0;
      for (;;) {
        const b = bytes[p++];
        v = v * 128 + (b & 0x7f);
        if (!(b & 0x80)) return v;
      }
    };
    while (p < end) {
      tick += varLen();
      const status = bytes[p++];
      if (status === 0xff) {
        const type = bytes[p++];
        const n = varLen();
        const data = [...bytes.slice(p, p + n)];
        p += n;
        if (type === 0x2f) track.endTick = tick;
        track.events.push({ tick, status: 0xff00 | type, data });
      } else {
        const n = (status & 0xf0) === 0xc0 ? 1 : 2;
        track.events.push({ tick, status, data: [...bytes.slice(p, p + n)] });
        p += n;
      }
    }
    assert.equal(p, end, "events consume the chunk exactly");
    assert.ok(track.endTick >= 0, "track ends with End of Track");
    out.tracks.push(track);
    pos = end;
  }
  return out;
}

test("midi: variable-length quantities", () => {
  assert.deepEqual(midiVarLen(0), [0x00]);
  assert.deepEqual(midiVarLen(127), [0x7f]);
  assert.deepEqual(midiVarLen(128), [0x81, 0x00]);
  assert.deepEqual(midiVarLen(480), [0x83, 0x60]);
  assert.deepEqual(midiVarLen(16383), [0xff, 0x7f]);
  assert.deepEqual(midiVarLen(16384), [0x81, 0x80, 0x00]);
  assert.deepEqual(midiVarLen(0x0fffffff), [0xff, 0xff, 0xff, 0x7f]);
});

test("midi: the demo project exports as a valid format-1 file", () => {
  const demo = createDemoProject();
  const file = parseMidi(encodeMidi(demo));
  assert.equal(file.format, 1);
  assert.equal(file.division, MIDI_PPQ);
  assert.equal(file.ntrks, 4, "tempo track + drums + keys + bass");
  assert.equal(file.tracks.length, file.ntrks);
  const loopTicks = totalSteps(demo) * MIDI_TICKS_PER_STEP;
  for (const t of file.tracks) assert.equal(t.endTick, loopTicks, "every track is exactly one loop long");

  const tempo = file.tracks[0].events.find((e) => e.status === 0xff51)!;
  assert.equal((tempo.data[0] << 16) | (tempo.data[1] << 8) | tempo.data[2], Math.round(60_000_000 / 140));
  assert.deepEqual(file.tracks[0].events.find((e) => e.status === 0xff58)!.data, [4, 2, 24, 8]);
  assert.equal(String.fromCharCode(...file.tracks[0].events.find((e) => e.status === 0xff03)!.data), "Midnight 999 (Demo)");

  const drums = file.tracks[1];
  const drumOns = drums.events.filter((e) => (e.status & 0xf0) === 0x90);
  assert.equal(drumOns.length, drumHitCount(demo.tracks[0]));
  assert.ok(drumOns.every((e) => e.status === 0x99), "drums use the GM percussion channel");
  assert.equal(drumOns.filter((e) => e.data[0] === GM_DRUM_NOTES.kick).length, 6);
  assert.deepEqual(drumOns.filter((e) => e.data[0] === GM_DRUM_NOTES.snare).map((e) => e.tick), [8 * 120, 24 * 120]);

  const keys = file.tracks[2];
  assert.deepEqual(keys.events.find((e) => (e.status & 0xf0) === 0xc0), { tick: 0, status: 0xc0, data: [80] });
  const keyOns = keys.events.filter((e) => (e.status & 0xf0) === 0x90);
  const keyOffs = keys.events.filter((e) => (e.status & 0xf0) === 0x80);
  assert.equal(keyOns.length, 8);
  assert.equal(keyOffs.length, 8);
  assert.deepEqual(keyOns.map((e) => e.data[0]), [45, 48, 52, 57, 41, 45, 48, 53]);
  assert.ok(keyOns.every((e) => e.data[1] === Math.round(0.9 * 127)));
  assert.equal(keyOffs[0].tick - keyOns[0].tick, 3 * MIDI_TICKS_PER_STEP);

  const bass = file.tracks[3];
  assert.deepEqual(bass.events.find((e) => (e.status & 0xf0) === 0xc0), { tick: 0, status: 0xc1, data: [38] });
  assert.equal(bass.events.filter((e) => e.status === 0x91).length, 2);
});

test("midi: mute/solo, swing timing, loop bounds and empty projects", () => {
  const demo = createDemoProject();
  const muted: DawProject = { ...demo, tracks: demo.tracks.map((t, i) => (i === 0 ? { ...t, mute: true } : t)) };
  assert.equal(parseMidi(encodeMidi(muted)).ntrks, 3, "muted drums are left out");
  const solo: DawProject = { ...demo, tracks: demo.tracks.map((t, i) => (i === 2 ? { ...t, solo: true } : t)) };
  assert.equal(parseMidi(encodeMidi(solo)).ntrks, 2, "solo exports just that track");

  const swung = parseMidi(encodeMidi({ ...demo, swing: 1 }));
  const straight = parseMidi(encodeMidi(demo));
  const hatTicks = (f: ReturnType<typeof parseMidi>) => f.tracks[1].events.filter((e) => e.status === 0x99 && e.data[0] === GM_DRUM_NOTES.hat).map((e) => e.tick);
  assert.equal(hatTicks(straight).at(-1), 31 * 120);
  assert.equal(hatTicks(swung).at(-1), 31 * 120 + 60, "the off-beat 16th lands half a step late");
  assert.equal(hatTicks(swung)[1], 2 * 120, "on-beat hits do not move");

  // a note hanging past the loop end is cut at the loop, never written past it
  const long = createProject("Long", 120, 0, "major", 1);
  long.tracks[1].notes = [{ id: "n", pitch: 60, start: 14, length: 12, velocity: 1 }];
  const longFile = parseMidi(encodeMidi(long));
  const off = longFile.tracks[1].events.find((e) => (e.status & 0xf0) === 0x80)!;
  assert.equal(off.tick, 16 * 120);
  assert.equal(longFile.tracks[1].events.find((e) => (e.status & 0xf0) === 0x90)!.data[1], 127);

  // nothing to play → just the tempo track, still a valid file
  const empty = parseMidi(encodeMidi(createProject("Empty")));
  assert.equal(empty.ntrks, 1);
  // audio tracks never appear, and non-ASCII names cannot corrupt the file
  const audio: DawProject = { ...demo, name: "Éjfél 🎹", tracks: [...demo.tracks, { ...createTrack("audio", 32, 3), clips: [{ id: "c", name: "Take", startStep: 0, durationSec: 1, transpose: 0 }] }] };
  const audioFile = parseMidi(encodeMidi(audio));
  assert.equal(audioFile.ntrks, 4);
  assert.equal(String.fromCharCode(...audioFile.tracks[0].events.find((e) => e.status === 0xff03)!.data), "?jf?l ?");
});

test("midi: more than nine keys tracks skip the percussion channel", () => {
  const p = createProject("Many", 120, 0, "major", 1);
  p.tracks = Array.from({ length: 11 }, (_, i) => ({ ...createTrack("keys", 16, i), notes: [{ id: `n${i}`, pitch: 60 + i, start: 0, length: 4, velocity: 0.8 }] }));
  const file = parseMidi(encodeMidi(p));
  assert.equal(file.ntrks, 12);
  const channels = file.tracks.slice(1).map((t) => t.events.find((e) => (e.status & 0xf0) === 0x90)!.status & 0x0f);
  assert.deepEqual(channels, [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11]);
});

// -------------------------------------------------- starters + peak limiter

test("starters: every starter builds a playable, valid project in the chosen key", async () => {
  const { STARTERS, bassLineNotes, createStarterProject, limitPeak, projectClipIds } = await import("./dawPro.ts");
  assert.ok(STARTERS.length >= 6);
  assert.equal(new Set(STARTERS.map((s) => s.id)).size, STARTERS.length);
  for (const st of STARTERS) {
    assert.ok(DRUM_GROOVES.some((g) => g.id === st.groove), `${st.id}: groove exists`);
    assert.ok(PROGRESSIONS.some((p) => p.id === st.progression), `${st.id}: progression exists`);
    const p = createStarterProject(st.id)!;
    assert.equal(p.bpm, st.bpm);
    assert.equal(p.scale, st.scale);
    assert.equal(p.bars, st.bars);
    assert.equal(p.swing, st.swing);
    assert.deepEqual(p.tracks.map((t) => t.kind), ["drums", "keys", "keys"]);
    assert.ok(drumHitCount(p.tracks[0]) > 0);
    assert.equal(p.tracks[1].preset, st.keysPreset);
    assert.equal(p.tracks[2].preset, st.bassPreset);
    const total = totalSteps(p);
    for (const t of p.tracks.slice(1)) {
      assert.ok(t.notes!.length > 0, `${st.id}/${t.name} has notes`);
      for (const n of t.notes!) {
        assert.ok(n.start >= 0 && n.start + n.length <= total, `${st.id}/${t.name}: inside the loop`);
        assert.ok(isInScale(n.pitch, p.root, p.scale), `${st.id}/${t.name}: in key`);
      }
    }
    assert.ok(Math.max(...p.tracks[2].notes!.map((n) => n.pitch)) < Math.min(...p.tracks[1].notes!.map((n) => n.pitch)), `${st.id}: bass sits under the chords`);
    assert.equal(projectClipIds(p).size, 0);
    // survives the device-storage round trip unchanged
    assert.deepEqual(parseProject(serializeProject(p)), p);
  }
  // the form wins over the starter's defaults, and parts follow the chosen key
  const custom = createStarterProject("house", { name: "  Night drive ", bpm: 128, root: 2, scale: "dorian", bars: 2 })!;
  assert.equal(custom.name, "Night drive");
  assert.equal(custom.bpm, 128);
  assert.equal(custom.bars, 2);
  assert.ok(custom.tracks[1].notes!.every((n) => isInScale(n.pitch, 2, "dorian")));
  assert.equal(createStarterProject("house")!.name, "House starter");
  assert.equal(createStarterProject("nope"), null);
  // bass line: one root per chord, an octave register below
  const bass = bassLineNotes({ root: 9, scale: "minor", bars: 2 }, [0, 5]);
  assert.deepEqual(bass.map((n) => [n.pitch, n.start, n.length]), [[33, 0, 14], [29, 16, 14]]);
  assert.deepEqual(bassLineNotes({ root: 9, scale: "minor", bars: 2 }, []), []);

  // peak limiter: only ever turns a hot mix down
  const hot = [new Float32Array([0.5, -2, 1]), new Float32Array([0.25, 0.5, -1])];
  const gain = limitPeak(hot, 0.98);
  assert.ok(Math.abs(gain - 0.49) < 1e-6);
  assert.ok(Math.abs(hot[0][1] + 0.98) < 1e-6);
  assert.ok(Math.abs(hot[1][0] - 0.1225) < 1e-6);
  const quiet = [new Float32Array([0.2, -0.4])];
  assert.equal(limitPeak(quiet), 1);
  assert.deepEqual([...quiet[0]].map((v) => Math.round(v * 10) / 10), [0.2, -0.4]);
  assert.equal(limitPeak([new Float32Array(0)]), 1);
  assert.equal(limitPeak([new Float32Array([Number.NaN, 0.5])]), 1, "non-finite input is left alone");
});

test("double the loop: patterns and notes are copied into the new half", async () => {
  const { canDoubleLoop, doubleLoop } = await import("./dawPro.ts");
  const demo = createDemoProject(); // 2 bars
  const doubled = doubleLoop(demo);
  assert.equal(doubled.bars, 4);
  assert.equal(demo.bars, 2, "input untouched");
  const kick = doubled.tracks[0].steps!.kick;
  assert.equal(kick.length, 64);
  assert.deepEqual(kick.slice(32), kick.slice(0, 32));
  assert.deepEqual(hits(kick), [0, 7, 10, 16, 22, 26, 32, 39, 42, 48, 54, 58]);
  const notes = doubled.tracks[1].notes!;
  assert.equal(notes.length, 16);
  assert.deepEqual(notes.slice(8).map((n) => [n.pitch, n.start, n.length]), notes.slice(0, 8).map((n) => [n.pitch, n.start + 32, n.length]));
  assert.equal(new Set(notes.map((n) => n.id)).size, 16);
  assert.equal(doubled.tracks[2].notes!.length, 4);
  assert.deepEqual(parseProject(serializeProject(doubled)), doubled, "valid for device storage as-is");
  // a note hanging past the old loop end is trimmed in its copy so it stays inside the new loop
  const hang = createProject("Hang", 120, 0, "major", 1);
  hang.tracks[1].notes = [{ id: "n", pitch: 60, start: 12, length: 9, velocity: 1 }];
  const hung = doubleLoop(hang).tracks[1].notes!;
  assert.deepEqual(hung.map((n) => [n.start, n.length]), [[12, 9], [28, 4]]);
  // takes stay put, swing survives, and 8 bars is the limit
  const withTake: DawProject = { ...demo, swing: 0.3, tracks: [...demo.tracks, { ...createTrack("audio", 32, 3), clips: [{ id: "c1", name: "Take 1", startStep: 16, durationSec: 2, transpose: 0 }] }] };
  const d2 = doubleLoop(withTake);
  assert.deepEqual(d2.tracks[3].clips, withTake.tracks[3].clips);
  assert.equal(d2.swing, 0.3);
  assert.equal(canDoubleLoop({ bars: 4 }), true);
  assert.equal(canDoubleLoop({ bars: 6 }), false);
  const six = createProject("Six", 120, 0, "major", 6);
  assert.equal(doubleLoop(six), six);
  assert.equal(doubleLoop(doubleLoop(doubleLoop(createProject("One", 120, 0, "major", 1)))).bars, 8);
});
