// AutoPitch on the live microphone (public/daw/tuner-worklet.js): the very file the studio loads, run here with the few
// things an audio thread has around it.
import test from "node:test";
import assert from "node:assert/strict";
import { decimate, detectPitch } from "./dawTune.ts";

interface Tuner {
  port: { onmessage: ((e: { data: unknown }) => void) | null };
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
  tuner: { lead: { hold: number }; note: number };
}
const SR = 48000;
const told: { note: number }[] = [];
const g = globalThis as Record<string, unknown>;
let Processor: new () => Tuner = null as never;
g.sampleRate = SR;
g.AudioWorkletProcessor = class {
  port = { onmessage: null, postMessage: (m: { note: number }) => told.push(m) };
};
g.registerProcessor = (name: string, c: new () => Tuner) => {
  assert.equal(name, "daw-tuner");
  Processor = c;
};
await import(new URL("../../public/daw/tuner-worklet.js", import.meta.url).href);

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);
const cents = (a: number, b: number) => 1200 * Math.log2(a / b);
let seed = 7;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) - 0.5;

/** A voice: pulses of the vocal folds through three formants, a little unsteady, with breath in it. */
function voice(sec: number, midi: (t: number) => number, loud: (t: number) => number = () => 1, breath: (t: number) => number = () => 0.004): Float32Array {
  const out = new Float32Array(Math.round(SR * sec));
  const formants = [
    [700, 90],
    [1220, 110],
    [2600, 160],
  ].map(([f, bw]) => {
    const r = Math.exp((-Math.PI * bw) / SR);
    return { a1: 2 * r * Math.cos((2 * Math.PI * f) / SR), a2: -r * r, y1: 0, y2: 0, g: 1 - r };
  });
  let phase = 0;
  let tilt = 0;
  let wander = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / SR;
    wander = wander * 0.999 + rnd() * 0.0008;
    phase += (hz(midi(t)) * (1 + wander)) / SR;
    let pulse = 0;
    if (phase >= 1) {
      phase -= 1;
      pulse = 1;
    }
    tilt = tilt * 0.9 + pulse;
    let v = 0;
    for (const o of formants) {
      const y = tilt * o.g + o.a1 * o.y1 + o.a2 * o.y2;
      o.y2 = o.y1;
      o.y1 = y;
      v += y;
    }
    out[i] = v * loud(t) * 0.4 + rnd() * breath(t);
  }
  return out;
}

const HARD = { on: true, root: 9, scale: [0, 2, 3, 5, 7, 8, 10], strength: 1, speedSec: 0, style: "hard" };

function sing(x: Float32Array, params: unknown, later: { at: number; to: unknown }[] = []) {
  const p = new Processor();
  p.port.onmessage?.({ data: params });
  const y = new Float32Array(x.length);
  const block = [[new Float32Array(128)]];
  const todo = [...later];
  const holds: number[] = [];
  for (let i = 0; i + 128 <= x.length; i += 128) {
    while (todo.length && todo[0].at * SR <= i) p.port.onmessage?.({ data: todo.shift()!.to });
    p.process([[x.subarray(i, i + 128)]], block);
    y.set(block[0][0], i);
    if (i > SR * 0.4) holds.push((p.tuner.lead.hold / SR) * 1000);
  }
  return { y, holds: holds.sort((a, b) => a - b), p };
}

/** What is heard between two moments: how far from a note, in cents, sorted from near to far. */
async function off(x: Float32Array, note: number, from: number, to: number): Promise<number[]> {
  const track = await detectPitch(decimate(x, 4), SR / 4);
  const out: number[] = [];
  for (let k = 0; k < track.f0.length; k++) {
    const t = track.t0 + k * track.hop;
    if (t >= from && t <= to) out.push(track.f0[k] > 0 ? Math.abs(cents(track.f0[k], hz(note))) : 1200);
  }
  return out.sort((a, b) => a - b);
}
const at = (sorted: number[], share: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
const biggestStep = (x: Float32Array, from = 0, to = x.length / SR) => {
  let m = 0;
  for (let i = Math.max(1, Math.round(from * SR)); i < Math.min(x.length, to * SR); i++) m = Math.max(m, Math.abs(x[i] - x[i - 1]));
  return m;
};

test("hard tune puts every kind of voice on its note, wherever it was sung", async () => {
  for (const note of [45, 50, 57, 64, 72]) {
    const sharp = await off(sing(voice(1.6, (t) => note + 0.3 + 0.15 * Math.sin(2 * Math.PI * 5.5 * t)), HARD).y, note, 0.3, 1.5);
    assert.ok(at(sharp, 0.5) < 8 && at(sharp, 0.95) < 18, `note ${note}, sung sharp: ${at(sharp, 0.5).toFixed(1)} and ${at(sharp, 0.95).toFixed(1)} cents off`);
    const flat = await off(sing(voice(1.6, () => note - 0.4), HARD).y, note, 0.3, 1.5);
    assert.ok(at(flat, 0.5) < 8 && at(flat, 0.95) < 18, `note ${note}, sung flat: ${at(flat, 0.5).toFixed(1)} and ${at(flat, 0.95).toFixed(1)} cents off`);
  }
});

test("it keeps to the notes it may use, and follows from one to the next", async () => {
  const sung = [57, 60, 62, 64, 60];
  const { y } = sing(voice(2.5, (t) => sung[Math.min(4, Math.floor(t / 0.5))] + 0.35), HARD);
  for (let k = 0; k < sung.length; k++) {
    const d = await off(y, sung[k], k * 0.5 + 0.12, k * 0.5 + 0.46);
    assert.ok(at(d, 0.5) < 10, `note ${k + 1}: ${at(d, 0.5).toFixed(1)} cents off`);
  }
  const d = await off(sing(voice(1.4, () => 61.2), { ...HARD, scale: [0, 3, 7] }).y, 60, 0.3, 1.3);
  assert.ok(at(d, 0.5) < 10, "C sharp isn't one of A, C and E: it goes to C");
});

test("gentle settings leave the voice its own movement", async () => {
  const x = voice(1.6, (t) => 57.2 + 0.35 * Math.sin(2 * Math.PI * 5.5 * t));
  const soft = await off(sing(x, { ...HARD, strength: 0.6, speedSec: 0.12, style: "natural" }).y, 57, 0.4, 1.5);
  const hard = await off(sing(x, HARD).y, 57, 0.4, 1.5);
  assert.ok(at(soft, 0.9) > 18 && at(hard, 0.9) < 14, `vibrato left: ${at(soft, 0.9).toFixed(0)} cents, with hard tune ${at(hard, 0.9).toFixed(0)}`);
});

test("it hardly holds the voice back", () => {
  const man = sing(voice(1.5, () => 45.3), HARD).holds; // 110 Hz: a period is 9 ms
  assert.ok(at(man, 0.5) < 6.5 && at(man, 0.99) < 11, `a man's voice: ${at(man, 0.5).toFixed(1)} ms, at most ${at(man, 0.99).toFixed(1)}`);
  const woman = sing(voice(1.5, () => 57.3), HARD).holds;
  assert.ok(at(woman, 0.5) < 3.5 && at(woman, 0.99) < 6, `a woman's voice: ${at(woman, 0.5).toFixed(1)} ms, at most ${at(woman, 0.99).toFixed(1)}`);
});

test("breath and hiss come through as they are", () => {
  const x = voice(1.2, () => 57.3, (t) => (t < 0.5 ? 1 : 0), (t) => (t < 0.5 ? 0.004 : 0.25));
  const { y } = sing(x, HARD);
  const a = Math.round(0.56 * SR);
  const b = Math.round(1.1 * SR);
  let shift = 0;
  let least = Infinity;
  for (let s = 0; s < 600; s++) {
    let e = 0;
    for (let i = a; i < b; i += 9) e += (y[i] - x[i - s]) ** 2;
    if (e < least) {
      least = e;
      shift = s;
    }
  }
  let worst = 0;
  for (let i = a; i < b; i++) worst = Math.max(worst, Math.abs(y[i] - x[i - shift]));
  assert.ok(worst < 1e-6, `the same samples, ${((shift / SR) * 1000).toFixed(1)} ms later (largest difference ${worst})`);
});

test("off, it is the microphone itself; on and off again make no click", () => {
  const x = voice(2.4, () => 57.3);
  const plain = sing(x, { on: false });
  for (let i = 0; i + 128 <= x.length; i += 97) assert.equal(plain.y[i], x[i]);
  const { y } = sing(x, { on: false }, [
    { at: 0.8, to: HARD },
    { at: 1.6, to: { on: false } },
  ]);
  const usual = biggestStep(x, 0.2, 2.2);
  for (const t of [0.8, 1.6]) assert.ok(biggestStep(y, t - 0.01, t + 0.08) <= usual * 1.25, `at ${t} s: ${biggestStep(y, t - 0.01, t + 0.08).toFixed(3)} against ${usual.toFixed(3)}`);
});

test("another style or another key in the middle of a note", async () => {
  const x = voice(3.2, () => 57.3);
  const { y } = sing(x, HARD, [
    { at: 0.8, to: { ...HARD, style: "octave" } },
    { at: 1.6, to: { ...HARD, style: "robot" } },
    { at: 2.4, to: { ...HARD, root: 10, scale: [0, 4, 7] } },
  ]);
  const usual = biggestStep(x, 0.2, 3);
  for (const t of [0.8, 1.6, 2.4]) assert.ok(biggestStep(y, t - 0.01, t + 0.1) <= usual * 1.6, `at ${t} s: ${biggestStep(y, t - 0.01, t + 0.1).toFixed(3)} against ${usual.toFixed(3)}`);
  const power = (f: number, from: number, to: number) => {
    let re = 0;
    let im = 0;
    for (let i = Math.round(from * SR); i < to * SR; i++) {
      const a = (2 * Math.PI * f * i) / SR;
      re += y[i] * Math.cos(a);
      im += y[i] * Math.sin(a);
    }
    return 20 * Math.log10(Math.hypot(re, im) / ((to - from) * SR));
  };
  assert.ok(power(hz(45), 1, 1.5) > power(hz(45), 0.3, 0.75) + 15, "Octave adds the voice an octave below");
  assert.ok(at(await off(y, 57, 1.8, 2.35), 0.5) < 8, "Robot stays on the key's own note");
  assert.ok(at(await off(y, 58, 2.65, 3.1), 0.5) < 10, "B flat major: the A goes up to B flat");
});

test("silence stays silent, broken samples stay out, and it says which note it is on", () => {
  assert.ok(sing(new Float32Array(SR), HARD).y.every((v) => v === 0));
  assert.ok(sing(new Float32Array(SR / 2).fill(Number.NaN), HARD).y.every((v) => v === 0));
  const loud = sing(voice(1, () => 50.2).map((v) => v * 9), HARD).y;
  assert.ok(loud.every(Number.isFinite));
  told.length = 0;
  sing(voice(1.4, (t) => (t < 0.7 ? 57.3 : 62.2), (t) => (t < 1.1 ? 1 : 0), () => 0.0002), HARD);
  assert.deepEqual(told.map((m) => m.note).filter((n, i, a) => n !== a[i - 1] && n > 0), [57, 62]);
  assert.equal(told.at(-1)?.note, 0, "and that nothing is sung any more");
});

test("it stops when it is told to", () => {
  const { p } = sing(new Float32Array(1280), HARD);
  const out = [[new Float32Array(128)]];
  assert.equal(p.process([[]], out), true, "no microphone connected is not the end");
  p.port.onmessage?.({ data: "stop" });
  assert.equal(p.process([[]], out), false);
});
