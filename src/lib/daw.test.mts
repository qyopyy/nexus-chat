import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DRUMS,
  PAD_LAYOUT,
  STEPS_PER_BAR,
  type AudioRegion,
  type DawProject,
  type MidiRegion,
  audioCoveringStep,
  clampBpm,
  cloneRegion,
  collectEvents,
  contentEndStep,
  createAudioRegion,
  createMidiRegion,
  createNote,
  createProject,
  createTrack,
  cutoffHz,
  dedupeNotes,
  degreeToMidi,
  drumForPitch,
  addAutoPoint,
  autoOrStatic,
  autoPoints,
  autoStatic,
  autoValueAt,
  cleanFx,
  clearAuto,
  encodeWav,
  exportProjectsBundle,
  isAutomated,
  moveAutoPoint,
  removeAutoPoint,
  tuneSpeedSec,
  fitLength,
  formatPosition,
  formatTime,
  gridSteps,
  isInScale,
  lowCutHz,
  midiToFreq,
  noteName,
  parseProject,
  parseProjectsBundle,
  peakLevel,
  pitchForDrum,
  projectClipIds,
  quantizeNotes,
  regionEnd,
  regionLength,
  regionNotesInWindow,
  resizeRegionEnd,
  sanitizeProject,
  scalePitchClasses,
  serializeProject,
  snapStep,
  snapToScale,
  songSteps,
  splitRegion,
  stepDurSec,
  stepToBarBeat,
  stepsPerBar,
  trackAudible,
  transposeNotes,
  transposeRate,
  trimRegionStart,
  unrollMidi,
  waveformPeaks,
} from "./daw.ts";

function projectWith(build: (p: DawProject) => void): DawProject {
  const p = createProject("T", 120, 9, "minor");
  build(p);
  return p;
}

test("timing: step duration, bars and song length follow BPM and time signature", () => {
  assert.equal(stepDurSec(120), 0.125); // a 16th at 120 BPM
  assert.equal(stepDurSec(60), 0.25);
  const p = createProject("T", 120, 9, "minor");
  assert.equal(stepsPerBar(p), 16);
  assert.equal(songSteps(p), 16 * 16);
  const waltz = createProject("W", 90, 0, "major", 3);
  assert.equal(stepsPerBar(waltz), 12);
  assert.equal(waltz.loop.end, 48); // four bars of 3/4
  assert.equal(clampBpm(999), 240);
  assert.equal(clampBpm(Number.NaN), 120);
});

test("position display: bar.beat.sixteenth is 1-based and respects the bar length", () => {
  assert.deepEqual(stepToBarBeat(0), { bar: 1, beat: 1, sixteenth: 1 });
  assert.deepEqual(stepToBarBeat(5), { bar: 1, beat: 2, sixteenth: 2 });
  assert.deepEqual(stepToBarBeat(16), { bar: 2, beat: 1, sixteenth: 1 });
  assert.deepEqual(stepToBarBeat(12, 12), { bar: 2, beat: 1, sixteenth: 1 });
  assert.equal(formatPosition(37), "3.2.2");
  assert.equal(formatTime(0), "0:00.0");
  assert.equal(formatTime(75.46), "1:15.4");
});

test("grid: sizes, snapping and triplets", () => {
  assert.equal(gridSteps("bar"), 16);
  assert.equal(gridSteps("bar", 12), 12);
  assert.equal(gridSteps("1/4"), 4);
  assert.equal(gridSteps("1/32"), 0.5);
  assert.equal(gridSteps("off"), 0);
  assert.equal(snapStep(5.4, 4), 4);
  assert.equal(snapStep(6.1, 4), 8);
  assert.equal(snapStep(5.37, 0), 5.37);
  assert.ok(Math.abs(snapStep(1.4, gridSteps("1/8t")) - 4 / 3) < 1e-3);
});

test("music theory: frequencies, names, scales, degrees and transpose", () => {
  assert.equal(midiToFreq(69), 440);
  assert.ok(Math.abs(midiToFreq(60) - 261.6256) < 0.001);
  assert.equal(noteName(60), "C4");
  assert.equal(noteName(33), "A1");
  assert.deepEqual(scalePitchClasses(9, "minor"), [0, 2, 4, 5, 7, 9, 11]); // A minor = white keys
  assert.ok(isInScale(60, 9, "minor"));
  assert.ok(!isInScale(61, 9, "minor"));
  assert.equal(snapToScale(61, 9, "minor"), 60);
  assert.equal(degreeToMidi(0, 9, "minor", 3), 57); // A3
  assert.equal(degreeToMidi(2, 9, "minor", 3), 60); // C4
  assert.equal(degreeToMidi(7, 9, "minor", 3), 69); // an octave up
  assert.equal(degreeToMidi(-1, 9, "minor", 3), 55); // G below
  assert.equal(degreeToMidi(5, 0, "minorPent", 4), 72); // wraps a 5-note scale
  assert.equal(transposeRate(12), 2);
  assert.equal(transposeRate(-12), 0.5);
  assert.equal(transposeRate(0), 1);
});

test("drum map: 16 unique pads on 36..51 and a full 4x4 layout", () => {
  assert.equal(DRUMS.length, 16);
  const pitches = DRUMS.map((d) => d.pitch).sort((a, b) => a - b);
  assert.deepEqual(pitches, Array.from({ length: 16 }, (_, i) => 36 + i));
  for (const d of DRUMS) {
    assert.equal(drumForPitch(d.pitch), d.id);
    assert.equal(pitchForDrum(d.id), d.pitch);
  }
  assert.equal(drumForPitch(20), null);
  assert.deepEqual([...PAD_LAYOUT].sort(), DRUMS.map((d) => d.id).sort());
});

test("fx knobs map onto useful ranges", () => {
  assert.equal(cutoffHz(1), 18000);
  assert.equal(cutoffHz(0), 120);
  assert.equal(lowCutHz(0), 10); // off
  assert.equal(lowCutHz(1), 500);
  assert.ok(lowCutHz(0.44) > 70 && lowCutHz(0.44) < 95);
});

test("looping regions: the pattern repeats until the region ends", () => {
  const r = createMidiRegion(16, 64, "Loop", [createNote(60, 0, 2), createNote(64, 8, 20)]);
  r.loopLength = 16; // one bar, played four times
  const all = regionNotesInWindow("t", r, 0, 1000);
  assert.equal(all.length, 8);
  assert.deepEqual(
    all.filter((e) => e.pitch === 60).map((e) => e.step),
    [16, 32, 48, 64],
  );
  // the last pass of the long note is clipped at the region end (80)
  const last = all.filter((e) => e.pitch === 64).pop()!;
  assert.equal(last.step, 72);
  assert.equal(last.length, 8);
  // windows are half-open: [from, to)
  assert.equal(regionNotesInWindow("t", r, 32, 33).length, 1);
  assert.equal(regionNotesInWindow("t", r, 31, 32).length, 0);
  // notes parked past the pattern length stay silent
  const parked = createMidiRegion(0, 32, "P", [createNote(60, 20, 1)]);
  parked.loopLength = 16;
  assert.equal(regionNotesInWindow("t", parked, 0, 100).length, 0);
});

test("collectEvents: windows, mute/solo and instrument kinds", () => {
  const p = projectWith((proj) => {
    const drums = createTrack("drums", 0);
    drums.regions = [createMidiRegion(0, 16, "D", [createNote(36, 0), createNote(38, 4), createNote(36, 8)])];
    const keys = createTrack("keys", 1);
    keys.regions = [createMidiRegion(16, 16, "K", [createNote(57, 0, 4)])];
    const vox = createTrack("audio", 2);
    vox.regions = [createAudioRegion(8, "clip1", 4)];
    proj.tracks = [drums, keys, vox];
  });
  const first = collectEvents(p, 0, 8);
  assert.equal(first.notes.length, 2);
  assert.equal(first.audio.length, 0);
  const second = collectEvents(p, 8, 32);
  assert.equal(second.notes.length, 2);
  assert.equal(second.audio.length, 1);
  assert.equal(second.audio[0].skipSec, 0);
  // mute hides a track; solo isolates one; `all` ignores both (live engine)
  p.tracks[0].mute = true;
  assert.ok(!trackAudible(p.tracks, p.tracks[0]));
  assert.equal(collectEvents(p, 0, 16).notes.length, 0);
  assert.equal(collectEvents(p, 0, 16, true).notes.length, 3);
  p.tracks[0].mute = false;
  p.tracks[1].solo = true;
  assert.equal(collectEvents(p, 0, 32).notes.length, 1);
  assert.equal(collectEvents(p, 0, 32).audio.length, 0);
});

test("audio regions: length follows tempo + transpose, and mid-region starts carry an offset", () => {
  const p = projectWith((proj) => {
    const vox = createTrack("audio", 0);
    vox.regions = [createAudioRegion(16, "c", 4)]; // 4 s at 120 BPM = 32 steps
    proj.tracks = [vox];
  });
  const r = p.tracks[0].regions[0] as AudioRegion;
  assert.equal(regionLength(p, r), 32);
  assert.equal(regionEnd(p, r), 48);
  assert.equal(contentEndStep(p), 48);
  assert.equal(regionLength({ bpm: 60 }, r), 16); // slower song, same seconds
  assert.equal(regionLength(p, { ...r, transpose: 12 }), 16); // an octave up plays twice as fast
  const mid = audioCoveringStep(p, 24);
  assert.equal(mid.length, 1);
  assert.equal(mid[0].skipSec, 1);
  assert.equal(audioCoveringStep(p, 16).length, 0); // exactly at the start is a normal start
  assert.equal(audioCoveringStep(p, 48).length, 0);
  assert.deepEqual(projectClipIds(p), ["c"]);
});

test("split: MIDI regions cut their notes, looping regions are baked first", () => {
  const r = createMidiRegion(0, 32, "R", [createNote(60, 0, 2), createNote(62, 12, 8)]);
  r.loopLength = 16;
  const cut = splitRegion({ bpm: 120 }, r, 16);
  assert.ok(cut);
  const [a, b] = cut as [MidiRegion, MidiRegion];
  assert.equal(a.length, 16);
  assert.equal(b.start, 16);
  assert.equal(b.length, 16);
  assert.deepEqual(a.notes.map((n) => [n.pitch, n.start, n.length]), [[60, 0, 2], [62, 12, 4]]); // long note clipped at the cut
  assert.deepEqual(b.notes.map((n) => [n.pitch, n.start]), [[60, 0], [62, 12]]); // the second pass, re-based
  assert.notEqual(a.id, b.id);
  assert.equal(splitRegion({ bpm: 120 }, r, 0), null);
  assert.equal(splitRegion({ bpm: 120 }, r, 32), null);
});

test("split: audio regions share the source and stay continuous", () => {
  const r = createAudioRegion(0, "c", 8);
  const cut = splitRegion({ bpm: 120 }, r, 16); // 2 s in
  assert.ok(cut);
  const [a, b] = cut as [AudioRegion, AudioRegion];
  assert.equal(a.dur, 2);
  assert.equal(b.offset, 2);
  assert.equal(b.dur, 6);
  assert.equal(b.start, 16);
  assert.equal(a.clipId, b.clipId);
  assert.equal(regionEnd({ bpm: 120 }, a), b.start);
});

test("trim + resize: edges move without shifting what stays", () => {
  const bpm = { bpm: 120 };
  const m = createMidiRegion(16, 16, "M", [createNote(60, 0), createNote(62, 8)]);
  const grown = resizeRegionEnd(bpm, m, 64) as MidiRegion;
  assert.equal(grown.length, 48);
  assert.equal(grown.loopLength, 16); // keeps looping the same bar
  const trimmed = trimRegionStart(bpm, m, 24) as MidiRegion;
  assert.equal(trimmed.start, 24);
  assert.equal(trimmed.length, 8);
  assert.deepEqual(trimmed.notes.map((n) => [n.pitch, n.start]), [[62, 0]]);
  const widened = trimRegionStart(bpm, m, 8) as MidiRegion;
  assert.equal(widened.start, 8);
  assert.deepEqual(widened.notes.map((n) => n.start), [8, 16]); // same song positions as before

  const a = { ...createAudioRegion(16, "c", 8), offset: 1, dur: 4 };
  const aTrim = trimRegionStart(bpm, a, 24) as AudioRegion; // +1 s
  assert.equal(aTrim.offset, 2);
  assert.equal(aTrim.dur, 3);
  assert.equal(regionEnd(bpm, aTrim), regionEnd(bpm, a));
  const aOpen = trimRegionStart(bpm, a, 0) as AudioRegion; // can only reveal the 1 s that exists
  assert.equal(aOpen.offset, 0);
  assert.equal(aOpen.start, 8);
  const aLong = resizeRegionEnd(bpm, a, 1000) as AudioRegion; // can't play past the source
  assert.equal(aLong.dur, 7);
});

test("unroll + clone: loops bake into notes and copies get fresh ids", () => {
  const r = createMidiRegion(0, 48, "R", [createNote(60, 4)]);
  r.loopLength = 16;
  const flat = unrollMidi(r);
  assert.equal(flat.loopLength, 48);
  assert.deepEqual(flat.notes.map((n) => n.start), [4, 20, 36]);
  const copy = cloneRegion(r, { start: 64 });
  assert.equal(copy.start, 64);
  assert.notEqual(copy.id, r.id);
  assert.notEqual(copy.notes[0].id, r.notes[0].id);
  assert.equal(copy.notes[0].pitch, 60);
});

test("note tools: quantize, transpose, dedupe", () => {
  const notes = [createNote(60, 0.3), createNote(62, 3.8), createNote(64, 5.9)];
  assert.deepEqual(quantizeNotes(notes, 1).map((n) => n.start), [0, 4, 6]);
  assert.deepEqual(quantizeNotes(notes, 4).map((n) => n.start), [0, 4, 4]);
  assert.equal(quantizeNotes(notes, 1, 0.5)[1].start, 3.9);
  assert.equal(quantizeNotes(notes, 0), notes);
  assert.deepEqual(transposeNotes(notes, 12).map((n) => n.pitch), [72, 74, 76]);
  assert.equal(transposeNotes([createNote(126, 0)], 12)[0].pitch, 127);
  assert.equal(dedupeNotes([createNote(60, 0), createNote(60, 0), createNote(60, 1)]).length, 2);
});

test("fitLength grows the arrangement for content and never shrinks it", () => {
  const p = projectWith((proj) => {
    const keys = createTrack("keys", 0);
    keys.regions = [createMidiRegion(30 * 16, 16)];
    proj.tracks = [keys];
  });
  assert.equal(p.lengthBars, 16);
  const grown = fitLength(p);
  assert.equal(grown.lengthBars, 35); // 31 bars of content + 4 of room
  assert.equal(fitLength({ ...grown, tracks: [] }).lengthBars, 35);
});

test("serialization round-trips a 2.0 project and sanitizes junk", () => {
  const p = projectWith((proj) => {
    const drums = createTrack("drums", 0);
    drums.regions = [createMidiRegion(0, 32, "Beat", [createNote(36, 0), createNote(42, 2.5, 0.5, 0.4)])];
    const vox = createTrack("audio", 1);
    vox.regions = [{ ...createAudioRegion(16, "clipA", 3.5, "Take 1"), fadeIn: 0.1, gain: 1.2, reverse: true }];
    proj.tracks = [drums, vox];
    proj.lyrics = "line one";
    proj.loop = { on: true, start: 16, end: 48 };
    proj.metronome = true;
  });
  const back = parseProject(serializeProject(p));
  assert.ok(back);
  assert.deepEqual(back, fitLength(p, 2));
  assert.equal(parseProject("not json"), null);
  assert.equal(sanitizeProject({ nope: true }), null);
  const messy = sanitizeProject({
    version: 2,
    id: "x",
    bpm: 9999,
    root: 14,
    scale: "nonsense",
    beatsPerBar: 99,
    loop: { on: 1, start: -5, end: -9 },
    tracks: [
      { kind: "keys", volume: 5, pan: -9, regions: [{ type: "midi", start: -3, length: 0, notes: [{ pitch: 300, start: 1 }, { pitch: "x" }] }, { type: "audio", clipId: "c" }] },
      { kind: "audio", regions: [{ type: "audio" }, { type: "audio", clipId: "ok", srcDur: 2, offset: 9, dur: 99 }] },
      "junk",
    ],
  });
  assert.ok(messy);
  assert.equal(messy.bpm, 240);
  assert.equal(messy.root, 2);
  assert.equal(messy.scale, "minor");
  assert.equal(messy.beatsPerBar, 7);
  assert.ok(messy.loop.end > messy.loop.start);
  assert.equal(messy.tracks.length, 2);
  assert.equal(messy.tracks[0].volume, 1);
  assert.equal(messy.tracks[0].pan, -1);
  assert.equal(messy.tracks[0].regions.length, 1); // the audio region on a keys track is dropped
  const mr = messy.tracks[0].regions[0] as MidiRegion;
  assert.equal(mr.start, 0);
  assert.ok(mr.length > 0);
  assert.equal(mr.notes.length, 1);
  assert.equal(mr.notes[0].pitch, 127);
  const ar = messy.tracks[1].regions[0] as AudioRegion;
  assert.equal(messy.tracks[1].regions.length, 1);
  assert.ok(ar.offset + ar.dur <= ar.srcDur + 1e-9);
});

test("1.x loop projects migrate into regions and keep cycling", () => {
  const v1 = {
    version: 1,
    id: "old",
    name: "Old loop",
    bpm: 140,
    root: 9,
    scale: "minor",
    bars: 2,
    tracks: [
      { id: "d", kind: "drums", name: "999 Drums", color: "#E10600", volume: 0.85, pan: 0, mute: false, solo: false, fx: { delayOn: true, delayAmt: 0.4, cutoff: 0.8 }, steps: { kick: [true, false, false, false, true], tom: [false, true], crash: [true] } },
      { id: "k", kind: "keys", name: "Keys", preset: "glass-keys", knobs: { tone: 0.5, attack: 0.1, release: 0.6, detune: 5 }, notes: [{ id: "n1", pitch: 57, start: 0, length: 3, velocity: 0.9 }, { id: "n2", pitch: 60, start: 40, length: 2, velocity: 0.9 }] },
      { id: "a", kind: "audio", name: "Vocals", polish: 0.6, clips: [{ id: "clp_1", name: "Take 1", startStep: 16, durationSec: 2.5, transpose: -2 }] },
    ],
  };
  const p = sanitizeProject(v1);
  assert.ok(p);
  assert.equal(p.version, 2);
  assert.equal(p.name, "Old loop");
  assert.deepEqual(p.loop, { on: true, start: 0, end: 32 });
  assert.ok(p.lengthBars >= 8);
  const [d, k, a] = p.tracks;
  assert.equal(d.regions.length, 1);
  const dr = d.regions[0] as MidiRegion;
  assert.equal(dr.length, 32);
  assert.deepEqual(dr.notes.map((n) => [n.pitch, n.start]).sort((x, y) => x[0] - y[0] || x[1] - y[1]), [[36, 0], [36, 4], [41, 1], [49, 0]]);
  assert.equal(d.fx.delayOn, true);
  assert.equal(d.fx.delayAmt, 0.4);
  assert.equal(d.fx.cutoff, 0.8);
  assert.equal(k.instrument, "glass-keys");
  assert.deepEqual(k.knobs, { tone: 0.5, attack: 0.1, release: 0.6, detune: 5, glide: 0 });
  assert.equal((k.regions[0] as MidiRegion).notes.length, 1); // the note past the 2-bar loop is dropped
  const ar = a.regions[0] as AudioRegion;
  assert.equal(ar.clipId, "clp_1");
  assert.equal(ar.start, 16);
  assert.equal(ar.dur, 2.5);
  assert.equal(ar.transpose, -2);
  assert.ok(a.fx.chorusOn); // 1.x vocal polish carried over as rack settings
  assert.ok(a.fx.lowCut > 0);
  // migrating twice is stable
  assert.deepEqual(sanitizeProject(JSON.parse(JSON.stringify(p))), p);
});

test("waveformPeaks returns min/max pairs per bucket, optionally for a slice", () => {
  const samples = new Float32Array([0.1, -0.5, 0.9, -0.2, 0.3, -0.8, 0.4, 0.0]);
  const peaks = waveformPeaks(samples, 2);
  assert.equal(peaks.length, 4);
  assert.ok(Math.abs(peaks[0] - -0.5) < 1e-6);
  assert.ok(Math.abs(peaks[1] - 0.9) < 1e-6);
  assert.ok(Math.abs(peaks[2] - -0.8) < 1e-6);
  assert.ok(Math.abs(peaks[3] - 0.4) < 1e-6);
  const slice = waveformPeaks(samples, 1, 4, 8);
  assert.ok(Math.abs(slice[0] - -0.8) < 1e-6);
  assert.ok(Math.abs(slice[1] - 0.4) < 1e-6);
  assert.equal(waveformPeaks(new Float32Array(0), 4).length, 8);
});

test("encodeWav writes valid 16- and 24-bit PCM", () => {
  const left = new Float32Array([0, 0.5, -0.5, 2]); // the 2 clamps to full scale
  const right = new Float32Array([0, -1, 1, 0]);
  const wav = encodeWav([left, right], 44100);
  const view = new DataView(wav.buffer);
  const tag = (off: number) => String.fromCharCode(wav[off], wav[off + 1], wav[off + 2], wav[off + 3]);
  assert.equal(tag(0), "RIFF");
  assert.equal(tag(8), "WAVE");
  assert.equal(tag(36), "data");
  assert.equal(view.getUint16(22, true), 2);
  assert.equal(view.getUint32(24, true), 44100);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(view.getUint32(40, true), 16);
  assert.equal(wav.length, 44 + 16);
  assert.equal(view.getInt16(44 + 4, true), Math.round(0.5 * 32767));
  assert.equal(view.getInt16(44 + 6, true), -32767);
  assert.equal(view.getInt16(44 + 12, true), 32767);
  const wav24 = encodeWav([left], 48000, 24);
  const v24 = new DataView(wav24.buffer);
  assert.equal(v24.getUint16(34, true), 24);
  assert.equal(v24.getUint16(32, true), 3);
  assert.equal(wav24.length, 44 + 12);
  const s = wav24[44 + 3] | (wav24[44 + 4] << 8) | (wav24[44 + 5] << 16);
  assert.equal(s, Math.round(0.5 * 8388607));
  assert.equal(peakLevel([left, right]), 2);
});

// The two project-file tests below came with 1.98.0 and hold unchanged on the 2.0 song model.
test("project bundles (1.98.0): export → import round-trips with fresh ids", () => {
  const a = createProject("Beat A", 140, 9, "minor", 4);
  const b = createProject("Beat B", 128, 0, "major", 2);
  const json = exportProjectsBundle([a, b]);
  const res = parseProjectsBundle(json);
  assert.ok(res);
  assert.equal(res!.projects.length, 2);
  assert.equal(res!.skipped, 0);
  assert.equal(res!.projects[0]!.name, "Beat A");
  assert.equal(res!.projects[1]!.bpm, 128);
  // Fresh ids — an import never overwrites an existing project.
  assert.notEqual(res!.projects[0]!.id, a.id);
  assert.notEqual(res!.projects[1]!.id, b.id);
});

test("project bundles (1.98.0): bare project and junk handling", () => {
  const a = createProject("Solo", 120, 9, "minor", 4);
  const single = parseProjectsBundle(serializeProject(a));
  assert.equal(single?.projects.length, 1);
  assert.equal(single?.projects[0]!.name, "Solo");
  assert.equal(parseProjectsBundle("not json"), null);
  assert.equal(parseProjectsBundle('{"app":"other","projects":[]}'), null);
  const mixed = parseProjectsBundle(JSON.stringify({ app: "999-studio", version: 1, exportedAt: 0, projects: [a, { nope: true }] }));
  assert.equal(mixed?.projects.length, 1);
  assert.equal(mixed?.skipped, 1);
});

test("automation: a lane is straight lines between points, flat outside them", () => {
  let t = createTrack("keys");
  assert.equal(isAutomated(t, "volume"), false);
  assert.equal(autoValueAt(autoPoints(t, "volume"), 10), null);
  assert.equal(autoOrStatic(t, "volume", 10), 0.8, "no lane: the knob");
  t = addAutoPoint(t, "volume", 16, 0.8).track;
  t = addAutoPoint(t, "volume", 32, 0).track;
  t = addAutoPoint(t, "volume", 0, 0.2).track; // added out of order: lanes stay sorted
  const pts = autoPoints(t, "volume");
  assert.deepEqual(
    pts.map((p) => p.step),
    [0, 16, 32],
  );
  assert.equal(autoValueAt(pts, 0), 0.2);
  assert.ok(Math.abs(autoValueAt(pts, 8)! - 0.5) < 1e-9);
  assert.equal(autoValueAt(pts, 16), 0.8);
  assert.ok(Math.abs(autoValueAt(pts, 24)! - 0.4) < 1e-9);
  assert.equal(autoValueAt(pts, 500), 0, "flat after the last point");
  assert.equal(autoValueAt(pts, -5), 0.2, "flat before the first");
  assert.equal(isAutomated(t, "volume"), true);
  assert.equal(isAutomated(t, "pan"), false, "other lanes are untouched");
});

test("automation: points move between their neighbours, clamp, and can be removed", () => {
  let t = createTrack("audio");
  const a = addAutoPoint(t, "pan", 0, 0.5);
  const b = addAutoPoint(a.track, "pan", 16, 1);
  const c = addAutoPoint(b.track, "pan", 32, 0);
  t = c.track;
  // the middle point cannot be dragged past either neighbour
  t = moveAutoPoint(t, "pan", b.id, 90, 2);
  let mid = autoPoints(t, "pan")[1];
  assert.ok(mid.step < 32 && mid.step > 31.9);
  assert.equal(mid.value, 1);
  t = moveAutoPoint(t, "pan", b.id, -10, -1);
  mid = autoPoints(t, "pan")[1];
  assert.ok(mid.step > 0 && mid.step < 0.1);
  assert.equal(mid.value, 0);
  // tapping where a point already sits moves it instead of stacking a second one
  const again = addAutoPoint(t, "pan", 32, 0.7);
  assert.equal(again.id, c.id);
  assert.equal(autoPoints(again.track, "pan").length, 3);
  t = removeAutoPoint(again.track, "pan", a.id);
  assert.equal(autoPoints(t, "pan").length, 2);
  assert.equal(removeAutoPoint(t, "pan", "nope"), t, "unknown id: untouched");
  t = clearAuto(t, "pan");
  assert.equal(isAutomated(t, "pan"), false);
  assert.equal("pan" in t.auto, false);
});

test("automation: the knob value on the lane's scale, and lanes survive save and load", () => {
  const t = createTrack("keys");
  t.pan = -1;
  t.fx.cutoff = 0.4;
  t.fx.reverbOn = true;
  t.fx.reverbAmt = 0.25;
  assert.equal(autoStatic(t, "pan"), 0);
  assert.equal(autoStatic(t, "cutoff"), 0.4);
  assert.equal(autoStatic(t, "reverb"), 0.25);
  assert.equal(autoStatic(t, "delay"), 0, "a switched-off effect sends nothing");
  const p = createProject("Auto");
  let track = addAutoPoint(t, "volume", 4, 0.5).track;
  track = addAutoPoint(track, "volume", 20, 1).track;
  track = { ...track, autoLane: "volume" };
  p.tracks.push(track);
  const back = parseProject(serializeProject(p))!;
  assert.deepEqual(
    autoPoints(back.tracks[0], "volume").map((x) => [x.step, x.value]),
    [
      [4, 0.5],
      [20, 1],
    ],
  );
  assert.equal(back.tracks[0].autoLane, "volume");
  // junk in a lane is dropped, values are clamped, unknown lanes ignored
  const dirty = JSON.parse(serializeProject(p));
  dirty.tracks[0].auto = { volume: [{ step: 3, value: 7 }, { step: "x", value: 1 }, null], warp: [{ step: 1, value: 1 }] };
  dirty.tracks[0].autoLane = "warp";
  const clean = parseProject(JSON.stringify(dirty))!;
  assert.deepEqual(
    autoPoints(clean.tracks[0], "volume").map((x) => [x.step, x.value]),
    [[3, 1]],
  );
  assert.deepEqual(Object.keys(clean.tracks[0].auto), ["volume"]);
  assert.equal(clean.tracks[0].autoLane, "");
  // projects from before lanes existed load with none
  delete dirty.tracks[0].auto;
  delete dirty.tracks[0].autoLane;
  assert.deepEqual(parseProject(JSON.stringify(dirty))!.tracks[0].auto, {});
});

test("AutoPitch settings: defaults are off, junk is cleaned, the speed knob maps to milliseconds", () => {
  const fx = createTrack("audio").fx;
  assert.equal(fx.tuneOn, false);
  assert.equal(fx.tuneKey, "song");
  const cleaned = cleanFx({ tuneOn: 1, tuneStyle: "chipmunk", tuneAmt: 9, tuneSpeed: -3, tuneKey: "anything" });
  assert.equal(cleaned.tuneOn, true);
  assert.equal(cleaned.tuneStyle, "natural");
  assert.equal(cleaned.tuneAmt, 1);
  assert.equal(cleaned.tuneSpeed, 0);
  assert.equal(cleaned.tuneKey, "song");
  assert.equal(cleanFx({ tuneKey: "chromatic", tuneStyle: "duet" }).tuneKey, "chromatic");
  assert.equal(cleanFx({ tuneStyle: "duet" }).tuneStyle, "duet");
  assert.equal(tuneSpeedSec(0), 0);
  assert.equal(tuneSpeedSec(1), 0.25);
  // a rack saved before AutoPitch existed
  assert.equal(cleanFx({ compOn: true }).tuneOn, false);
});

// ---------------------------------------------------------------------------
// 1.103.0: the rack's new settings

import { cleanFx as cleanRack, defaultFx, deessHz, deessMaxCutDb, deessThresholdDb, gateFadeSec, gateThresholdDb, notesMask, tunePitchClasses } from "./daw.ts";

test("a rack saved before 1.103.0 opens as it sounded: EQ and filter on, the new effects off", () => {
  const old = { preset: "vox-clean", lowCut: 0.44, eqLow: 0, eqMid: 0, eqHigh: 0.22, compOn: true, compAmt: 0.5, driveOn: false, driveAmt: 0.3, cutoff: 1, reso: 0, chorusOn: false, chorusAmt: 0.3, delayOn: false, delayAmt: 0.3, delayDiv: "1/8d", delayFb: 0.35, reverbOn: true, reverbAmt: 0.16, reverbType: "plate", tuneOn: true, tuneStyle: "hard", tuneAmt: 1, tuneSpeed: 0, tuneKey: "song" };
  const fx = cleanRack(old);
  assert.deepEqual([fx.eqOn, fx.filterOn, fx.gateOn, fx.deessOn, fx.tuneNotes, fx.tuneDetune], [true, true, false, false, 0, 0]);
  for (const [k, v] of Object.entries(old)) assert.deepEqual((fx as unknown as Record<string, unknown>)[k], v, k);
  // …and a new rack keeps what it is given, held to each setting's range.
  const next = cleanRack({ ...old, eqOn: false, filterOn: false, gateOn: true, gateAmt: 2, gateFade: -1, deessOn: 1, deessAmt: 0.7, deessTone: 0.2, tuneNotes: 0b101010110101, tuneDetune: -80.4 });
  assert.deepEqual([next.eqOn, next.filterOn, next.gateOn, next.gateAmt, next.gateFade, next.deessOn, next.deessAmt, next.deessTone, next.tuneNotes, next.tuneDetune], [false, false, true, 1, 0, true, 0.7, 0.2, 0b101010110101, -50]);
  assert.equal(cleanRack({ tuneNotes: 99999 }).tuneNotes, 0xfff);
  assert.equal(cleanRack({ tuneNotes: "all", tuneDetune: NaN }).tuneNotes, 0);
  assert.equal(cleanRack({ tuneNotes: "all", tuneDetune: NaN }).tuneDetune, 0);
  assert.deepEqual(cleanRack(defaultFx()), defaultFx());
});

test("the noise remover's and the de-esser's knobs in real units", () => {
  assert.deepEqual([gateThresholdDb(0), gateThresholdDb(0.5), gateThresholdDb(1), gateThresholdDb(7)], [-66, -48, -30, -30]);
  assert.ok(Math.abs(gateFadeSec(0) - 0.03) < 1e-9 && Math.abs(gateFadeSec(1) - 0.6) < 1e-9);
  assert.deepEqual([deessHz(0), deessHz(0.5), deessHz(1)], [3000, 5196, 9000]);
  assert.deepEqual([deessThresholdDb(0), deessThresholdDb(1)], [-28, -40]);
  assert.deepEqual([deessMaxCutDb(0), deessMaxCutDb(1)], [4, 16]);
});

test("the notes AutoPitch may land on: the song's key, every note, or the ones picked by hand", () => {
  const fx = defaultFx();
  assert.deepEqual(tunePitchClasses(fx, 9, "minor"), [0, 2, 4, 5, 7, 9, 11]); // A minor: the white keys
  assert.deepEqual(tunePitchClasses(fx, 7, "major"), [0, 2, 4, 6, 7, 9, 11]); // G major: one sharp
  assert.equal(tunePitchClasses({ ...fx, tuneKey: "chromatic" }, 9, "minor").length, 12);
  // picked by hand wins over both
  assert.deepEqual(tunePitchClasses({ ...fx, tuneKey: "chromatic", tuneNotes: notesMask([0, 7]) }, 9, "minor"), [0, 7]);
  assert.equal(notesMask([0, 7]), 0b10000001);
  assert.equal(notesMask([12, -1, 11]), 0b100000000001);
  assert.equal(notesMask([]), 0);
  assert.equal(notesMask(tunePitchClasses(fx, 0, "major")), 0b101010110101);
});
