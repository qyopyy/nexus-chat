import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STEPS_PER_BAR,
  clampBpm,
  createDemoProject,
  createProject,
  cutoffHz,
  encodeWav,
  eventsAtStep,
  exportProjectsBundle,
  isInScale,
  loopDurSec,
  midiToFreq,
  noteName,
  parseProject,
  parseProjectsBundle,
  resizeProject,
  scalePitchClasses,
  serializeProject,
  snapToScale,
  stepDurSec,
  stepToBarBeat,
  totalSteps,
  trackAudible,
  transposeRate,
  waveformPeaks,
} from "./daw.ts";

test("sequencer math: step duration and loop length follow BPM and bars", () => {
  assert.equal(stepDurSec(120), 0.125); // 16th at 120 BPM
  assert.equal(stepDurSec(60), 0.25);
  const p = createProject("T", 120, 9, "minor", 4);
  assert.equal(totalSteps(p), 64);
  assert.equal(loopDurSec(p), 8);
  assert.equal(totalSteps(createProject("T", 120, 9, "minor", 2)), 2 * STEPS_PER_BAR);
});

test("stepToBarBeat is 1-based and rolls over per bar", () => {
  assert.deepEqual(stepToBarBeat(0), { bar: 1, beat: 1 });
  assert.deepEqual(stepToBarBeat(4), { bar: 1, beat: 2 });
  assert.deepEqual(stepToBarBeat(16), { bar: 2, beat: 1 });
  assert.deepEqual(stepToBarBeat(31), { bar: 2, beat: 4 });
});

test("music theory: frequencies, names, scales, snapping", () => {
  assert.equal(midiToFreq(69), 440);
  assert.equal(Math.round(midiToFreq(60) * 100), 26163);
  assert.equal(noteName(60), "C4");
  assert.equal(noteName(69), "A4");
  assert.equal(noteName(33), "A1");
  assert.deepEqual(scalePitchClasses(9, "minor"), [0, 2, 4, 5, 7, 9, 11]); // A B C D E F G
  assert.deepEqual(scalePitchClasses(0, "major"), [0, 2, 4, 5, 7, 9, 11]);
  assert.equal(isInScale(45, 9, "minor"), true); // A
  assert.equal(isInScale(46, 9, "minor"), false); // A#
  assert.equal(snapToScale(46, 9, "minor"), 45); // ties/downward to A
  assert.equal(snapToScale(61, 0, "major"), 60); // C# → C in C major
});

test("transposeRate: octaves and semitones", () => {
  assert.equal(transposeRate(0), 1);
  assert.equal(transposeRate(12), 2);
  assert.equal(transposeRate(-12), 0.5);
  assert.ok(Math.abs(transposeRate(7) - 1.4983) < 0.001);
});

test("clampBpm and cutoffHz stay in range", () => {
  assert.equal(clampBpm(10), 40);
  assert.equal(clampBpm(999), 240);
  assert.equal(clampBpm(140.6), 141);
  assert.equal(cutoffHz(0), 120);
  assert.equal(cutoffHz(1), 16000);
  assert.ok(cutoffHz(0.5) > 1200 && cutoffHz(0.5) < 1600);
});

test("eventsAtStep: demo project fires drums, notes and respects mute/solo", () => {
  const demo = createDemoProject();
  const at0 = eventsAtStep(demo, 0);
  const drums0 = at0.filter((e) => e.type === "drum").map((e) => (e.type === "drum" ? e.drum : ""));
  assert.ok(drums0.includes("kick"));
  assert.ok(drums0.includes("crash"));
  assert.ok(drums0.includes("hat"));
  const notes0 = at0.filter((e) => e.type === "note");
  assert.equal(notes0.length, 2); // arp A2 + bass A1
  const at8 = eventsAtStep(demo, 8);
  assert.ok(at8.some((e) => e.type === "drum" && e.drum === "snare"));
  // wrap-around: step 32 == step 0 in a 2-bar loop
  assert.equal(eventsAtStep(demo, 32).length, at0.length);
  // mute the drum track → no drum events
  const muted = createDemoProject();
  muted.tracks[0].mute = true;
  assert.equal(eventsAtStep(muted, 0).filter((e) => e.type === "drum").length, 0);
  // solo the keys track → drums fall silent
  const soloed = createDemoProject();
  soloed.tracks[1].solo = true;
  assert.equal(eventsAtStep(soloed, 0).filter((e) => e.type === "drum").length, 0);
  assert.equal(trackAudible(soloed.tracks, soloed.tracks[0]), false);
  assert.equal(trackAudible(soloed.tracks, soloed.tracks[1]), true);
});

test("serialization round-trips and sanitizes junk", () => {
  const demo = createDemoProject();
  const back = parseProject(serializeProject(demo));
  assert.ok(back);
  assert.equal(back!.name, demo.name);
  assert.equal(back!.bpm, 140);
  assert.equal(back!.tracks.length, 3);
  assert.equal(back!.tracks[0].steps?.kick[0], true);
  assert.equal(back!.tracks[1].notes?.length, 8);
  assert.equal(parseProject("not json"), null);
  assert.equal(parseProject("{}"), null);
  const junk = parseProject(JSON.stringify({ id: "x", bpm: 5000, bars: 99, tracks: [{ kind: "drums", steps: { kick: [true] } }] }));
  assert.ok(junk);
  assert.equal(junk!.bpm, 240);
  assert.equal(junk!.bars, 8);
  assert.equal(junk!.tracks[0].steps?.kick.length, 8 * STEPS_PER_BAR);
  assert.equal(junk!.tracks[0].steps?.kick[0], true);
});

test("resizeProject grows and shrinks patterns safely", () => {
  const demo = createDemoProject(); // 2 bars
  const grown = resizeProject(demo, 4);
  assert.equal(totalSteps(grown), 64);
  assert.equal(grown.tracks[0].steps?.kick.length, 64);
  assert.equal(grown.tracks[0].steps?.kick[26], true); // old content kept
  const shrunk = resizeProject(demo, 1);
  assert.equal(shrunk.tracks[0].steps?.kick.length, 16);
  assert.equal(shrunk.tracks[1].notes?.every((n) => n.start < 16), true);
});

test("waveformPeaks returns min/max pairs and handles silence", () => {
  const samples = new Float32Array([0, 0.5, -0.5, 1, -1, 0.25, 0, 0]);
  const peaks = waveformPeaks(samples, 2);
  assert.equal(peaks.length, 4);
  assert.equal(peaks[0], -0.5);
  assert.equal(peaks[1], 1);
  assert.equal(peaks[2], -1);
  assert.equal(peaks[3], 0.25);
  const silent = waveformPeaks(new Float32Array(0), 4);
  assert.equal(silent.length, 8);
  assert.ok([...silent].every((v) => v === 0));
});

test("encodeWav writes a valid 16-bit PCM header and interleaves channels", () => {
  const left = new Float32Array([0, 0.5, -0.5, 1]);
  const right = new Float32Array([0, -0.5, 0.5, -1]);
  const wav = encodeWav([left, right], 44100);
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), "RIFF");
  assert.equal(String.fromCharCode(...wav.slice(8, 12)), "WAVE");
  assert.equal(wav.length, 44 + 4 * 2 * 2);
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  assert.equal(view.getUint16(22, true), 2); // channels
  assert.equal(view.getUint32(24, true), 44100);
  assert.equal(view.getInt16(44 + 4, true), Math.round(0.5 * 32767)); // frame 1, left
  assert.equal(view.getInt16(44 + 6, true), Math.round(-0.5 * 32767)); // frame 1, right
  assert.equal(view.getInt16(44 + 8, true), Math.round(-0.5 * 32767)); // frame 2, left
});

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
