import test from "node:test";
import assert from "node:assert/strict";
import { findKey, findTempo } from "./dawBeat.ts";

const RATE = 44100;
let seed = 7;
const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;

/** A drum loop and, if asked, chords and a bass, drawn sample by sample. */
function beat(bpm: number, seconds: number, opts: { start?: number; chords?: number[][]; swing?: number; half?: boolean } = {}): Float32Array {
  const x = new Float32Array(Math.round(seconds * RATE));
  const beatSec = 60 / bpm;
  const add = (at: number, len: number, f: (t: number) => number) => {
    const i0 = Math.round(at * RATE);
    for (let i = 0; i < len * RATE && i0 + i < x.length; i++) if (i0 + i >= 0) x[i0 + i] += f(i / RATE);
  };
  const tau = 2 * Math.PI;
  for (let b = 0; (opts.start ?? 0) + b * beatSec < seconds; b++) {
    const at = (opts.start ?? 0) + b * beatSec;
    const inBar = b % 4;
    const snareOn = opts.half ? inBar === 2 : inBar === 1 || inBar === 3;
    if (inBar === 0 || (inBar === 2 && !opts.half)) add(at, 0.25, (t) => 0.9 * Math.exp(-t * 16) * Math.sin(tau * (50 * t + 5 * (1 - Math.exp(-t * 30)))));
    if (snareOn) add(at, 0.15, (t) => 0.5 * Math.exp(-t * 26) * noise());
    for (const h of [0, 0.5 + (opts.swing ?? 0)]) add(at + h * beatSec, 0.05, (t) => 0.22 * Math.exp(-t * 90) * noise());
    if (opts.chords) {
      const chord = opts.chords[Math.floor(b / 4) % opts.chords.length];
      for (const midi of chord) add(at, beatSec * 0.95, (t) => 0.07 * Math.exp(-t * 1.5) * Math.sin(tau * 440 * 2 ** ((midi - 69) / 12) * t));
      add(at, beatSec * 0.9, (t) => 0.2 * Math.exp(-t * 2) * Math.sin(tau * 440 * 2 ** ((chord[0] - 24 - 69) / 12) * t));
    }
  }
  return x;
}
const pause = async () => undefined;

test("72 with a snare on two and four is also 144 with one on three: either name is right", async () => {
  const got = await findTempo([beat(72, 40)], RATE, { pause });
  assert.ok(got?.bpm === 72 || got?.bpm === 144, String(got?.bpm));
});

for (const bpm of [90, 103, 124, 140, 145, 170]) {
  test(`a drum loop at ${bpm}`, async () => {
    const got = await findTempo([beat(bpm, 40)], RATE, { pause });
    assert.ok(got);
    assert.equal(got.bpm, bpm);
    assert.ok(got.sure > 0.3, String(got.sure));
  });
}

test("a trap beat with its snare on three is 140, not 70", async () => {
  const got = await findTempo([beat(140, 40, { half: true })], RATE, { pause });
  assert.equal(got?.bpm, 140);
});

test("a tempo that isn't a whole number", async () => {
  const got = await findTempo([beat(92.5, 60)], RATE, { pause });
  assert.ok(got && Math.abs(got.bpm - 92.5) <= 0.1, String(got?.bpm));
});

test("where the first beat falls", async () => {
  for (const start of [0, 0.12, 0.31]) {
    const got = await findTempo([beat(120, 30, { start })], RATE, { pause });
    assert.ok(got);
    const off = Math.abs(got.first - start);
    assert.ok(Math.min(off, 0.5 - off) < 0.02, `${start} → ${got.first}`);
  }
});

test("silence, a held note and something too short keep no tempo worth naming", async () => {
  assert.equal(await findTempo([new Float32Array(RATE * 10)], RATE, { pause }), null);
  assert.equal(await findTempo([beat(120, 2)], RATE, { pause }), null);
  const hum = Float32Array.from({ length: RATE * 12 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 220 * i) / RATE));
  const got = await findTempo([hum], RATE, { pause });
  assert.ok(!got || got.sure < 0.3, String(got?.sure));
});

const CASES: [string, number, "major" | "minor", number[][]][] = [
  ["A minor", 9, "minor", [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]]],
  ["C major", 0, "major", [[60, 64, 67], [53, 57, 60], [55, 59, 62], [60, 64, 67]]],
  ["D major", 2, "major", [[62, 66, 69], [55, 59, 62], [57, 61, 64], [62, 66, 69]]],
  ["C sharp minor", 1, "minor", [[61, 64, 68], [57, 61, 64], [54, 57, 61], [61, 64, 68]]],
];
for (const [name, root, scale, chords] of CASES) {
  test(`a beat in ${name}`, async () => {
    const got = await findKey([beat(130, 32, { chords })], RATE, { pause });
    assert.deepEqual([got?.root, got?.scale], [root, scale]);
  });
}

test("four chords that fit F minor and A flat major alike get one of those two", async () => {
  const got = await findKey([beat(130, 32, { chords: [[53, 56, 60], [49, 53, 56], [56, 60, 63], [51, 55, 58]] })], RATE, { pause });
  assert.ok(got && ((got.root === 5 && got.scale === "minor") || (got.root === 8 && got.scale === "major")), JSON.stringify(got));
});

test("drums alone have no key", async () => {
  const got = await findKey([beat(130, 20)], RATE, { pause });
  assert.ok(!got || got.sure < 0.25, JSON.stringify(got));
});
