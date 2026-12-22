import assert from "node:assert/strict";
import test from "node:test";
import { computePeaks, earLevel, gradeAnswer, makeQuestion, mergeChannels, midiFreq, midiName, EMPTY_EAR_SCORE } from "./musicEar.ts";

test("computePeaks downsamples to max-per-window bars in 0..1", () => {
  const samples = [0, 0.5, -0.25, 0.125, 0.875, -0.875, 0.25, 0];
  assert.deepEqual(computePeaks(samples, 4), [0.5, 0.25, 0.875, 0.25]);
  assert.deepEqual(computePeaks(new Float32Array(0), 3), [0, 0, 0]);
  assert.equal(computePeaks(samples, 100).length, 100);
});

test("mergeChannels keeps the loudest sample per index", () => {
  const merged = mergeChannels([new Float32Array([0.25, -0.75]), new Float32Array([0.5, 0.125, 0.375])]);
  assert.deepEqual([...merged], [0.5, -0.75, 0.375]);
});

test("midi math: A4 is 440 and names line up", () => {
  assert.equal(midiFreq(69), 440);
  assert.equal(midiName(60), "C4");
  assert.equal(midiName(69), "A4");
});

test("makeQuestion is deterministic with a seeded rng and consistent", () => {
  let s = 42;
  const rng = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
  const q1 = makeQuestion(rng);
  s = 42;
  const rng2 = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
  const q2 = makeQuestion(rng2);
  assert.deepEqual(q1, q2);
  const delta = q1.direction === "up" ? q1.targetMidi - q1.rootMidi : q1.rootMidi - q1.targetMidi;
  assert.equal(delta, q1.interval.semitones);
  assert.equal(q1.choices.length, 4);
  assert.ok(q1.choices.includes(q1.interval));
});

test("grading grows and resets streaks", () => {
  let sc = gradeAnswer(EMPTY_EAR_SCORE, true);
  sc = gradeAnswer(sc, true);
  assert.deepEqual(sc, { asked: 2, correct: 2, streak: 2, best: 2 });
  sc = gradeAnswer(sc, false);
  assert.equal(sc.streak, 0);
  assert.equal(sc.best, 2);
  assert.equal(earLevel({ asked: 10, correct: 10, streak: 0, best: 0 }), "Golden ears 🏆");
});
