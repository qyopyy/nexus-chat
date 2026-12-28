import assert from "node:assert/strict";
import test from "node:test";
import { clock, fitTitle, pictureLine, waveBars } from "./dawPicture.ts";

test("the loudest bar fills the picture, silence stays silent", () => {
  const ch = new Float32Array(1000);
  for (let i = 500; i < 750; i++) ch[i] = 0.25;
  const bars = waveBars([ch], 4);
  assert.deepEqual(
    bars.map((b) => b.peak),
    [0, 0, 1, 0],
  );
  assert.equal(bars[2].body, 1);
});

test("both channels count, and a bar's body never passes its peak", () => {
  const l = Float32Array.from({ length: 44100 }, (_, i) => Math.sin(i / 9) * 0.5);
  const r = Float32Array.from({ length: 44100 }, (_, i) => (i > 22050 ? 0.9 : 0));
  const bars = waveBars([l, r], 10);
  assert.equal(bars.length, 10);
  assert.ok(bars[0].peak > 0.5 && bars[0].peak < 0.6);
  assert.equal(bars[9].peak, 1);
  for (const b of bars) assert.ok(b.body <= b.peak + 1e-6);
});

test("nothing to draw", () => {
  assert.deepEqual(waveBars([], 10), []);
  assert.deepEqual(waveBars([new Float32Array(0)], 10), []);
  assert.equal(waveBars([new Float32Array(3)], 10).length, 10);
});

test("titles are fitted, not squeezed", () => {
  const fits = (n: number) => (t: string) => [...t].length <= n;
  assert.deepEqual(fitTitle("Night drive", fits(20)), ["Night drive"]);
  assert.deepEqual(fitTitle("Night drive to Budapest", fits(12)), ["Night drive", "to Budapest"]);
  assert.deepEqual(fitTitle("Night drive to Budapest and back again", fits(12)), ["Night drive", "to Budapest…"]);
  assert.deepEqual(fitTitle("Megszentségteleníthetetlen", fits(10), 1), ["Megszents…"]);
  assert.deepEqual(fitTitle("   ", fits(10)), ["Untitled"]);
});

test("the facts line", () => {
  assert.equal(clock(83.4), "1:23");
  assert.equal(clock(-2), "0:00");
  assert.match(pictureLine({ bpm: 140, root: 9, scale: "minor" }, 151), /^140 bpm, A min, 2:31$/);
});
