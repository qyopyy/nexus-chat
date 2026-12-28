import test from "node:test";
import assert from "node:assert/strict";
import { cleanTake } from "./dawClean.ts";

const RATE = 44100;
let seed = 5;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1;
/** words of a voice-like tone with pauses, over a hiss and a hum */
function take(noise: number, sec = 6, hum = 0): { voice: Float32Array; noisy: Float32Array } {
  const n = Math.round(sec * RATE);
  const voice = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const word = t % 1.2;
    ph += (2 * Math.PI * (150 + 20 * Math.sin(t * 3))) / RATE;
    if (word > 0.35) {
      const e = Math.min(1, (word - 0.35) / 0.02, (1.2 - word) / 0.05);
      let v = 0;
      for (let h = 1; h < 12; h++) v += Math.sin(ph * h) / h;
      voice[i] = 0.22 * e * v;
    }
  }
  return { voice, noisy: voice.map((v, i) => v + noise * rnd() + hum * Math.sin((2 * Math.PI * 50 * i) / RATE)) };
}
const rms = (x: Float32Array, from: number, to: number) => {
  let s = 0;
  for (let i = Math.round(from * RATE); i < Math.round(to * RATE); i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.round((to - from) * RATE));
};
const db = (x: number) => 20 * Math.log10(x);
const quick = { tick: async () => undefined };

test("the pauses get quiet and the words stay as loud", async () => {
  const { voice, noisy } = take(0.012, 6, 0.006);
  const got = (await cleanTake([noisy], RATE, { amount: 0.6, ...quick })).result;
  assert.ok(got);
  const pause = db(rms(got.channels[0], 2.45, 2.7) / rms(noisy, 2.45, 2.7));
  const words = db(rms(got.channels[0], 2.9, 3.5) / rms(voice, 2.9, 3.5));
  assert.ok(pause < -14, `pauses ${pause.toFixed(1)} dB`);
  assert.ok(Math.abs(words) < 0.8, `words ${words.toFixed(2)} dB`);
  assert.ok(got.less > 12, `says ${got.less}`);
  assert.ok(got.noise < -35 && got.noise > -50, `noise at ${got.noise}`);
  assert.equal(got.channels[0].length, noisy.length);
});

test("stronger takes more out", async () => {
  const { noisy } = take(0.01);
  const at = async (amount: number) => (await cleanTake([noisy], RATE, { amount, ...quick })).result?.less ?? 0;
  const [a, b] = [await at(0.1), await at(1)];
  assert.ok(a > 5 && b > a + 6, `${a} ${b}`);
});

test("a clean voice stays what it was", async () => {
  const { voice, noisy } = take(0.0004);
  const got = (await cleanTake([noisy], RATE, { amount: 0.6, ...quick })).result;
  assert.ok(got);
  let err = 0;
  let all = 0;
  for (let i = Math.round(2.9 * RATE); i < Math.round(3.5 * RATE); i++) {
    err += (got.channels[0][i] - voice[i]) ** 2;
    all += voice[i] ** 2;
  }
  assert.ok(10 * Math.log10(err / all) < -25, `${(10 * Math.log10(err / all)).toFixed(1)} dB of difference`);
});

test("nothing to learn from: a beat without pauses, silence, a sound too short", async () => {
  const tone = Float32Array.from({ length: RATE * 3 }, (_, i) => 0.3 * Math.sin(i / 9));
  assert.deepEqual(await cleanTake([tone], RATE, { amount: 1, ...quick }), { result: null, why: "none" });
  assert.deepEqual(await cleanTake([new Float32Array(RATE)], RATE, { amount: 1, ...quick }), { result: null, why: "none" });
  assert.deepEqual(await cleanTake([tone.subarray(0, 3000)], RATE, { amount: 1, ...quick }), { result: null, why: "none" });
});

test("stereo keeps its sides, and it can be called off", async () => {
  const a = take(0.01).noisy;
  const b = a.map((v) => v * 0.5 + 0.004 * rnd());
  const got = (await cleanTake([a, b], RATE, { amount: 0.5, ...quick })).result;
  assert.ok(got);
  const side = db(rms(got.channels[1], 2.9, 3.5) / rms(got.channels[0], 2.9, 3.5));
  assert.ok(Math.abs(side + 6) < 0.7, `right ${side.toFixed(2)} dB of left`);
  const signal = { aborted: true };
  assert.deepEqual(await cleanTake([a], RATE, { amount: 0.5, signal, ...quick }), { result: null, why: "off" });
});
