import test from "node:test";
import assert from "node:assert/strict";
import { SCALES } from "./daw.ts";
import { analysePitch, harmonize } from "./dawTune.ts";

const RATE = 44100;
const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);
const hzMidi = (h: number) => 69 + 12 * Math.log2(h / 440);
/** a voice-like tone: a pulse train with the lower harmonics loud, a short breath between notes */
function sing(notes: number[], each = 0.6): Float32Array {
  const x = new Float32Array(Math.round(notes.length * each * RATE));
  notes.forEach((m, i) => {
    let ph = 0;
    const from = Math.round(i * each * RATE);
    const len = Math.round((each - 0.08) * RATE);
    for (let k = 0; k < len; k++) {
      ph += (2 * Math.PI * midiHz(m + 0.12 * Math.sin((2 * Math.PI * 5 * k) / RATE))) / RATE;
      const env = Math.min(1, k / 900, (len - k) / 900);
      let v = 0;
      for (let h = 1; h <= 9; h++) v += Math.sin(ph * h) / (h * (h > 4 ? 1.8 : 1));
      x[from + k] = 0.22 * env * v;
    }
  });
  return x;
}
const voice = (steps: number, o = {}) => ({ steps, cents: 0, lateSec: 0, drift: 0, seed: 1, ...o });
async function sung(x: Float32Array, count: number, each = 0.6, late = 0): Promise<number[]> {
  const t = await analysePitch([x], RATE);
  return Array.from({ length: count }, (_, i) => {
    const mid = (i + 0.45) * each + late;
    const got: number[] = [];
    for (let k = 0; k < t.f0.length; k++) if (t.f0[k] > 0 && Math.abs(t.t0 + k * t.hop - mid) < 0.12) got.push(hzMidi(t.f0[k]));
    got.sort((a, b) => a - b);
    return got.length ? got[got.length >> 1] : NaN;
  });
}

const A_MINOR = SCALES.minor.intervals;
// A3 C4 D4 E4 in A minor
const TUNE = [57, 60, 62, 64];

for (const [name, steps, want] of [
  ["a third above", 2, [60, 64, 65, 67]],
  ["a fifth above", 4, [64, 67, 69, 71]],
  ["a third below", -2, [53, 57, 59, 60]],
  ["an octave below", -7, [45, 48, 50, 52]],
  ["the same note", 0, TUNE],
] as [string, number, number[]][]) {
  test(`${name} stays in the key`, async () => {
    const out = await harmonize([sing(TUNE)], RATE, 9, A_MINOR, [voice(steps)]);
    assert.equal(out?.length, 1);
    const got = await sung(out![0], TUNE.length);
    got.forEach((m, i) => assert.ok(Math.abs(m - want[i]) < 0.35, `note ${i + 1}: ${m.toFixed(2)}, not ${want[i]}`));
  });
}

test("it is as long as the take, and later by what was asked", async () => {
  const x = sing(TUNE);
  const [a, b] = (await harmonize([x, x], RATE, 9, A_MINOR, [voice(2), voice(0, { lateSec: 0.02, cents: 9 })])) as Float32Array[];
  assert.equal(a.length, x.length);
  assert.equal(b.length, x.length + 882);
  assert.ok(b.subarray(0, 882).every((v) => v === 0));
  assert.ok(Math.max(...a.map(Math.abs)) < 1);
});

test("nothing to sing along with, and stopping", async () => {
  assert.deepEqual(await harmonize([new Float32Array(RATE * 2)], RATE, 9, A_MINOR, [voice(2)]), []);
  assert.equal(await harmonize([sing(TUNE)], RATE, 9, A_MINOR, [voice(2)], { signal: { aborted: true } }), null);
});
