import assert from "node:assert/strict";
import test from "node:test";
import {
  noteIndex, polyCycle, polyHits, polyAlignments, clampDivision,
  transposeNote, transposeSheet, semitoneLabel,
  parseDuration, formatDuration, planVinylSides,
} from "./nightly25Music.ts";

test("polyrhythm: shared cycle is the LCM and hits land evenly", () => {
  assert.equal(polyCycle(3, 4), 12);
  assert.equal(polyCycle(3, 2), 6);
  assert.equal(polyCycle(5, 4), 20);
  assert.equal(polyCycle(4, 4), 4);
  assert.deepEqual(polyHits(3, 12), [0, 4, 8]);
  assert.deepEqual(polyHits(4, 12), [0, 3, 6, 9]);
  assert.deepEqual(polyHits(2, 6), [0, 3]);
  assert.equal(clampDivision(0), 1);
  assert.equal(clampDivision(99), 9);
});

test("polyrhythm: voices align on the downbeat and shared anchors only", () => {
  assert.deepEqual(polyAlignments(3, 4), [0]);
  assert.deepEqual(polyAlignments(2, 4), [0, 2]);
  assert.equal(noteIndex("Bb"), 10);
  assert.equal(noteIndex("H"), -1);
});

test("transposer: chord lines shift, lyric lines and words survive", () => {
  assert.equal(transposeNote("C", 2), "D");
  assert.equal(transposeNote("B", 1), "C");
  assert.equal(transposeNote("C", -1, true), "B");
  assert.equal(transposeNote("C", 1, true), "Db");
  const sheet = "C       G/B     Am\nAmazing grace how sweet\nF  C  G  C";
  const up = transposeSheet(sheet, 2);
  const lines = up.split("\n");
  assert.ok(lines[0]!.includes("D") && lines[0]!.includes("A/C#") && lines[0]!.includes("Bm"), lines[0]);
  assert.equal(lines[1], "Amazing grace how sweet");
  assert.ok(lines[2]!.startsWith("G"));
  assert.equal(transposeSheet(sheet, 12), sheet);
  assert.equal(transposeSheet(sheet, 0), sheet);
  assert.equal(semitoneLabel("C", 7), "G");
});

test("vinyl planner: durations parse/format and sides pack in order under the cap", () => {
  assert.equal(parseDuration("3:45"), 225);
  assert.equal(parseDuration("3:75"), null);
  assert.equal(parseDuration("abc"), null);
  assert.equal(formatDuration(225), "3:45");
  assert.equal(formatDuration(65), "1:05");
  const tracks = Array.from({ length: 6 }, (_, i) => ({ title: `T${i + 1}`, seconds: 300 }));
  const plan = planVinylSides(tracks, 1320);
  assert.equal(plan.sides.length, 2); // 4×300 = 1200 per side, then 2×300
  assert.equal(plan.sides[0]!.tracks.length, 4);
  assert.equal(plan.totalSeconds, 1800);
  assert.deepEqual(plan.overlong, []);
  const long = planVinylSides([{ title: "Epic", seconds: 2000 }], 1320);
  assert.deepEqual(long.overlong, ["Epic"]);
});
