import { test } from "node:test";
import assert from "node:assert/strict";
import { chopSlices, padLabel, setSliceTranspose, sliceSteps } from "./dawChop.ts";

test("eight equal slices cover the source exactly", () => {
  const slices = chopSlices(16);
  assert.equal(slices.length, 8);
  assert.equal(slices[0].offset, 0);
  assert.equal(slices[7].offset, 14);
  assert.equal(slices[7].dur, 2);
  const total = slices.reduce((a, s) => a + s.dur, 0);
  assert.ok(Math.abs(total - 16) < 0.01);
});

test("junk durations chop to nothing", () => {
  assert.deepEqual(chopSlices(0), []);
  assert.deepEqual(chopSlices(-3), []);
  assert.deepEqual(chopSlices(Number.NaN), []);
});

test("transpose clamps to an octave and labels the pad", () => {
  const slices = setSliceTranspose(chopSlices(8), 2, 99);
  assert.equal(slices[2].transpose, 12);
  assert.equal(padLabel(slices[2]), "3 +12");
  assert.equal(padLabel(slices[0]), "1");
  const down = setSliceTranspose(chopSlices(8), 0, -3);
  assert.equal(padLabel(down[0]), "1 -3");
});

test("slice steps follow the tempo", () => {
  // 2s at 120bpm = 4 beats = 16 steps
  assert.equal(sliceSteps(2, 120), 16);
  // 1s at 60bpm = 1 beat = 4 steps
  assert.equal(sliceSteps(1, 60), 4);
  assert.equal(sliceSteps(0.01, 120), 1);
});
