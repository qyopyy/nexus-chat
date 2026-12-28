import test from "node:test";
import assert from "node:assert/strict";
import { fitRatio, stretch } from "./dawStretch.ts";
import { analysePitch } from "./dawTune.ts";

const RATE = 44100;
const now = { tick: async () => undefined };
const voice = (sec: number, hz: number) => {
  let ph = 0;
  return Float32Array.from({ length: Math.round(sec * RATE) }, () => {
    ph += (2 * Math.PI * hz) / RATE;
    let v = 0;
    for (let h = 1; h < 8; h++) v += Math.sin(ph * h) / h;
    return v * 0.2;
  });
};
const pitchOf = async (x: Float32Array) => {
  const f = [...(await analysePitch([x], RATE)).f0].filter((v) => v > 0).sort((a, b) => a - b);
  return f[f.length >> 1];
};
/** a click every half second */
const clicks = (sec: number, every: number) => {
  const x = new Float32Array(Math.round(sec * RATE));
  for (let t = 0.25; t < sec - 0.1; t += every) for (let i = 0; i < 900; i++) x[Math.round(t * RATE) + i] += 0.9 * Math.exp(-i / 160) * Math.sin(i / 3);
  return x;
};
const hits = (x: Float32Array) => {
  const at: number[] = [];
  let quiet = RATE;
  for (let i = 0; i < x.length; i++) {
    if (Math.abs(x[i]) > 0.3) {
      if (quiet > RATE * 0.12) at.push(i / RATE);
      quiet = 0;
    } else quiet++;
  }
  return at;
};

for (const ratio of [0.8, 0.93, 1.1, 1.35]) {
  test(`${ratio} times as long, at the same pitch and as loud`, async () => {
    const x = voice(3, 196);
    const [y] = (await stretch([x], RATE, ratio, now)) as Float32Array[];
    assert.equal(y.length, Math.round(x.length * ratio));
    const hz = await pitchOf(y);
    assert.ok(Math.abs(1200 * Math.log2(hz / 196)) < 12, `${hz} Hz`);
    const rms = (a: Float32Array) => Math.sqrt(a.subarray(RATE / 2, RATE).reduce((s, v) => s + v * v, 0) / (RATE / 2));
    assert.ok(Math.abs(20 * Math.log10(rms(y) / rms(x))) < 0.6, `${20 * Math.log10(rms(y) / rms(x))} dB`);
  });
}

test("the beats land where the new tempo has them, once each", async () => {
  const x = clicks(6, 0.5);
  for (const ratio of [0.9, 1.12]) {
    const [y] = (await stretch([x], RATE, ratio, now)) as Float32Array[];
    const a = hits(x);
    const b = hits(y);
    assert.equal(b.length, a.length, `${ratio}: ${b.length} hits, not ${a.length}`);
    b.forEach((t, i) => assert.ok(Math.abs(t - a[i] * ratio) < 0.016, `hit ${i + 1}: ${t.toFixed(3)}, not ${(a[i] * ratio).toFixed(3)}`));
  }
});

test("both sides of a stereo sound stay together", async () => {
  const l = voice(2, 220);
  const [a, b] = (await stretch([l, l.map((v) => -0.5 * v)], RATE, 1.2, now)) as Float32Array[];
  for (let i = 3000; i < a.length - 3000; i += 977) assert.ok(Math.abs(b[i] + 0.5 * a[i]) < 1e-5);
});

test("nothing to do, and stopping", async () => {
  const x = voice(1, 200);
  assert.deepEqual((await stretch([x], RATE, 1, now))?.[0], x);
  assert.equal(await stretch([voice(3, 200)], RATE, 1.2, { signal: { aborted: true }, ...now }), null);
});

test("which way a beat fits a song", () => {
  assert.deepEqual(fitRatio(93, 100), { ratio: 0.93, plays: 100 });
  assert.deepEqual(fitRatio(70, 140), { ratio: 1, plays: 70 });
  assert.equal(fitRatio(75, 140)?.plays, 70);
  assert.equal(fitRatio(160, 90)?.plays, 180);
  assert.equal(fitRatio(100, 100)?.ratio, 1);
  assert.equal(fitRatio(40, 230), null);
});
