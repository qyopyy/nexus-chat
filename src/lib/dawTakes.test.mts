import test from "node:test";
import assert from "node:assert/strict";
import { createAudioRegion, createProject, createTrack, goesIn, pickTake, sanitizeProject, splitRegion, stepsToSec } from "./daw.ts";

const rounds = (n: number, sec = 8) => ({ ...createAudioRegion(16, "c", n * sec, "Take 1"), dur: sec, takes: { at: Array.from({ length: n }, (_, i) => i * sec), on: 0 } });

test("how many goes a recording holds", () => {
  assert.deepEqual(goesIn(5, 8), { count: 1, whole: 0, seconds: 5 }, "stopped before the loop came round: one take, as long as it is");
  assert.deepEqual(goesIn(16.01, 8), { count: 2, whole: 2, seconds: 16 });
  assert.deepEqual(goesIn(17.5, 8), { count: 2, whole: 2, seconds: 16 }, "the moment it takes to press stop is no take");
  assert.deepEqual(goesIn(22, 8), { count: 3, whole: 2, seconds: 24 }, "most of a third one is");
  assert.deepEqual(goesIn(15.99, 8), { count: 2, whole: 2, seconds: 16 }, "a hair short is whole");
  assert.deepEqual(goesIn(4, 0), { count: 1, whole: 0, seconds: 4 });
});

test("another take plays at the same place, for as long", () => {
  const r = pickTake(rounds(3), 2);
  assert.equal(r.offset, 16);
  assert.equal(r.dur, 8);
  assert.equal(r.start, 16);
  assert.equal(r.takes?.on, 2);
  assert.equal(pickTake(r, 9), r, "one that isn't there changes nothing");
  assert.equal(pickTake(r, 0).offset, 0);
  const plain = createAudioRegion(0, "c", 8);
  assert.equal(pickTake(plain, 1), plain);
});

test("trims stay when the take changes", () => {
  const r = pickTake({ ...rounds(3), offset: 1.5, dur: 5 }, 1);
  assert.equal(r.offset, 9.5);
  assert.equal(r.dur, 5);
});

test("backwards, it is the same go backwards", () => {
  // as the editor's Reverse switch leaves it: the offset is counted from the other end
  const back = { ...rounds(3), reverse: true, offset: 24 - 0 - 8 };
  const r = pickTake(back, 2);
  assert.equal(r.srcDur - r.offset - r.dur, 16, "plays the third go");
});

test("split, each part can play another take", () => {
  const p = createProject("x", 120, 9, "minor");
  const [a, b] = splitRegion(p, rounds(2), 16 + 32) as [ReturnType<typeof rounds>, ReturnType<typeof rounds>];
  assert.equal(b.offset, stepsToSec(32, 120));
  const other = pickTake(b, 1);
  assert.equal(other.offset, 8 + 4);
  assert.equal(other.dur, 4);
  assert.equal(a.takes.on, 0);
  assert.equal(pickTake(other, 0).offset, 4);
});

test("the song keeps them, and broken ones are dropped", () => {
  const p = createProject("x", 120, 9, "minor");
  const t = createTrack("audio", 0);
  t.regions = [pickTake(rounds(3), 1)];
  const read = (x: unknown) => (sanitizeProject(JSON.parse(JSON.stringify({ ...p, tracks: [{ ...t, regions: [{ ...t.regions[0], takes: x }] }] })))?.tracks[0].regions[0] as ReturnType<typeof rounds>).takes;
  assert.deepEqual(read({ at: [0, 8, 16], on: 1 }), { at: [0, 8, 16], on: 1 });
  assert.deepEqual(read({ at: [0, 8, 16], on: 77 }), { at: [0, 8, 16], on: 2 });
  assert.equal(read({ at: [0], on: 0 }), undefined);
  assert.equal(read({ at: [0, 99], on: 0 }), undefined, "one that begins after the recording ends");
  assert.equal(read("x"), undefined);
});
