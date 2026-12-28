import test from "node:test";
import assert from "node:assert/strict";
import { LOUDNESS_TARGETS, PEAK_CEILING, integrated, loudnessTarget, loudnessText, measureLoudness, toLoudness } from "./dawLoudness.ts";

const near = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a.toFixed(3)}, not ${b}`);
const sine = (rate: number, hz: number, sec: number, dbfs: number) => {
  const a = 10 ** (dbfs / 20);
  return Float32Array.from({ length: Math.round(rate * sec) }, (_, i) => a * Math.sin((2 * Math.PI * hz * i) / rate));
};
/** a drum-like loop: loud hits over a quiet bed */
function hits(rate: number, sec: number, level: number): Float32Array {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1;
  return Float32Array.from({ length: Math.round(rate * sec) }, (_, i) => {
    const t = (i / rate) % 0.5;
    return level * (Math.sin(2 * Math.PI * 60 * t) * Math.exp(-t * 18) + 0.35 * rnd() * Math.exp(-t * 60) + 0.12 * Math.sin((2 * Math.PI * 220 * i) / rate));
  });
}

// The check signals of the standard (EBU Tech 3341, 1 and 2): a 1 kHz tone in both channels reads as its level.
for (const rate of [44100, 48000]) {
  test(`a 1 kHz tone at -23 dB in stereo is -23 LUFS at ${rate} Hz`, async () => {
    const x = sine(rate, 1000, 8, -23);
    const got = await measureLoudness([x, x], rate);
    near(got!.lufs, -23, 0.1, "loudness");
    near(got!.peak, -23, 0.05, "peak");
  });
}

test("quiet parts are left out, as the standard's third signal says", async () => {
  const rate = 48000;
  const x = new Float32Array(rate * 80);
  x.set(sine(rate, 1000, 10, -36), 0);
  x.set(sine(rate, 1000, 60, -23), rate * 10);
  x.set(sine(rate, 1000, 10, -36), rate * 70);
  near((await measureLoudness([x, x], rate))!.lufs, -23, 0.1, "loudness");
});

test("a peak between two samples is found", async () => {
  // a quarter of the sampling rate, an eighth of a turn late: every sample is 3 dB under the wave's top
  // (faded in and out: a tone that starts at once overshoots by itself)
  const x = Float32Array.from({ length: 48000 }, (_, i) => 0.5 * Math.min(1, i / 2000, (47999 - i) / 2000) * Math.sin((Math.PI / 2) * i + Math.PI / 4));
  near((await measureLoudness([x], 48000))!.peak, 20 * Math.log10(0.5), 0.1, "peak");
});

test("silence has no loudness and stays silence", async () => {
  const x = new Float32Array(44100);
  assert.deepEqual(await measureLoudness([x, x], 44100), { lufs: -Infinity, peak: -Infinity });
  const l = await toLoudness([x, x], 44100, -14);
  assert.ok(l!.channels[0].every((v) => v === 0));
  assert.equal(loudnessText(l!.after), "silence");
  assert.equal(integrated(new Float64Array(0)), -Infinity);
});

for (const target of [-14, -11, -9]) {
  test(`a mix comes out at ${target} LUFS with its peaks under the ceiling`, async () => {
    const rate = 44100;
    const l = hits(rate, 12, 0.5);
    const r = l.map((v, i) => v * 0.9 + 0.01 * Math.sin(i / 9));
    const kept = l.slice();
    const got = await toLoudness([l, r], rate, target);
    const check = await measureLoudness(got!.channels, rate);
    near(check!.lufs, got!.after.lufs, 0.1, "what it says it is");
    assert.ok(check!.peak <= PEAK_CEILING + 0.02, `peak ${check!.peak}`);
    if (got!.gain < PEAK_CEILING - got!.before.peak + 8.9) near(check!.lufs, target, 0.15, "loudness");
    assert.ok(got!.channels.every((c) => c.length === l.length && c.every(Number.isFinite)));
    assert.deepEqual(l, kept, "the mix itself is untouched");
  });
}

test("a mix that is too loud is only turned down", async () => {
  const rate = 44100;
  const l = hits(rate, 10, 0.9);
  const got = await toLoudness([l, l], rate, -24);
  assert.equal(got!.limited, 0);
  const k = got!.channels[0][5000] / l[5000];
  for (const i of [9, 777, 30000, 200000]) near(got!.channels[0][i], l[i] * k, 1e-6, `sample ${i}`);
  near((await measureLoudness(got!.channels, rate))!.lufs, -24, 0.1, "loudness");
});

test("one lone click doesn't get everything squashed", async () => {
  const rate = 44100;
  const x = sine(rate, 220, 10, -30);
  x[rate * 5] = 0.99;
  const got = await toLoudness([x, x], rate, -9);
  // the click would be 9 dB into the limiter at most: the song stops there and says so
  assert.ok(got!.after.lufs < -15, `after ${got!.after.lufs}`);
  assert.ok(got!.limited <= 9.2, `limited ${got!.limited}`);
  const check = await measureLoudness(got!.channels, rate);
  assert.ok(check!.peak <= PEAK_CEILING + 0.02);
});

test("it can be called off", async () => {
  const x = hits(44100, 4, 0.5);
  const signal = { aborted: false };
  const work = toLoudness([x, x], 44100, -9, { signal, onProgress: () => (signal.aborted = true) });
  assert.equal(await work, null);
});

test("the choices", () => {
  assert.equal(loudnessTarget("nonsense").id, "mix");
  assert.equal(loudnessTarget("stream").lufs, -14);
  assert.equal(new Set(LOUDNESS_TARGETS.map((t) => t.id)).size, LOUDNESS_TARGETS.length);
  assert.equal(loudnessText({ lufs: -13.94, peak: -1 }), "−13.9 LUFS, peaks at −1.0 dB");
});
