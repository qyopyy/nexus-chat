import test from "node:test";
import assert from "node:assert/strict";
import { createAudioRegion, createTrack, defaultFx } from "./daw.ts";
import { FX_PRESETS } from "./dawSounds.ts";
import { FeedbackGuard, LevelWatch, hearTrackOf, isHeadset, isWireless, micProblem, rackName, singsHere } from "./dawHear.ts";

const SR = 48000;
const N = 2048;
const BAND = SR / N;

// The levels an AnalyserNode gives (Blackman window, 2048 samples), worked out the slow way for the bands that matter.
function bands(sample: (i: number) => number): Float32Array {
  const out = new Float32Array(N / 2).fill(-140);
  const x = new Float64Array(N);
  for (let i = 0; i < N; i++) x[i] = sample(i) * (0.42 - 0.5 * Math.cos((2 * Math.PI * i) / N) + 0.08 * Math.cos((4 * Math.PI * i) / N));
  const re = Float64Array.from(x);
  const im = new Float64Array(N);
  // a plain radix-2 transform
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let len = 2; len <= N; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    for (let i = 0; i < N; i += len) for (let k = 0; k < len / 2; k++) {
      const c = Math.cos(a * k);
      const s = Math.sin(a * k);
      const p = i + k + len / 2;
      const tr = re[p] * c - im[p] * s;
      const ti = re[p] * s + im[p] * c;
      re[p] = re[i + k] - tr;
      im[p] = im[i + k] - ti;
      re[i + k] += tr;
      im[i + k] += ti;
    }
  }
  for (let k = 0; k < N / 2; k++) out[k] = 20 * Math.log10(Math.max(1e-9, Math.hypot(re[k], im[k]) / N));
  return out;
}
let seed = 11;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) - 0.5;

/** Runs a sound past the guard, a look every 80 ms. Answers with the second it went off, or null. */
function watch(sound: (t: number) => number, sec = 6): number | null {
  const g = new FeedbackGuard();
  for (let ms = 0; ms < sec * 1000; ms += 80) if (g.feed(bands((i) => sound(ms / 1000 + i / SR)), BAND, ms)) return ms / 1000;
  return null;
}
const voice = (t: number, hz: number, level: number, tone: readonly number[] = [1, 0.7, 0.5, 0.4, 0.3, 0.2, 0.12]) => tone.reduce((a, h, i) => a + h * Math.sin(2 * Math.PI * hz * (i + 1) * t), 0) * level;

test("feedback is caught: a bare squeal, growing or at full level", () => {
  const grows = watch((t) => Math.min(0.5, 0.002 * Math.exp(t * 6)) * Math.sin(2 * Math.PI * 2350 * t) + rnd() * 0.002);
  assert.ok(grows !== null && grows < 2.2, `after ${grows} s`);
  const steady = watch((t) => 0.2 * Math.sin(2 * Math.PI * 870 * t) + rnd() * 0.004);
  assert.ok(steady !== null && steady < 1, `after ${steady} s`);
});

test("and one that a driven preset has squared off, which has overtones like a voice", () => {
  const square = watch((t) => Math.tanh(9 * Math.sin(2 * Math.PI * 1180 * t)) * 0.4 + rnd() * 0.004);
  assert.ok(square !== null && square < 2, `after ${square} s`);
});

test("singing, talking and holding a note are not feedback", () => {
  assert.equal(watch((t) => voice(t, 196 * (1 + 0.008 * Math.sin(35 * t)), 0.18 * (1 + 0.12 * Math.sin(7 * t)))), null, "a held note with vibrato");
  assert.equal(watch((t) => voice(t, 440, 0.05 * (1 + 0.2 * Math.sin(2 * t)), [1, 0.12, 0.05])), null, "a soft “oo”, nearly a plain tone");
  assert.equal(watch((t) => (t % 0.4 < 0.28 ? voice(t, 120 + 40 * Math.sin(4 * t), 0.2) : rnd() * 0.05)), null, "talking");
  assert.equal(watch(() => rnd() * 0.3), null, "breath and hiss");
  assert.equal(watch(() => 0), null, "nothing");
  assert.equal(watch((t) => (t % 1.1 < 0.5 ? 0.2 : 0) * Math.sin(2 * Math.PI * 1500 * t)), null, "short whistles");
  assert.equal(watch((t) => voice(t, 90, 0.2) + (t % 0.5 < 0.1 ? rnd() * 0.4 : 0)), null, "a beat in the room");
});

test("a quiet voice is noticed, and how much it needs", () => {
  const run = (level: (t: number) => number, sec = 6) => {
    const w = new LevelWatch();
    for (let ms = 0; ms < sec * 1000; ms += 40) w.feed(level(ms / 1000), ms);
    return w.raise;
  };
  const talk = (db: number) => (t: number) => (t % 1 < 0.6 ? Math.pow(10, db / 20) : 0.0008);
  assert.equal(run(talk(-32)), 22, "words at -32 dB are raised to -10");
  assert.equal(run(talk(-14)), 0, "loud enough");
  assert.equal(run(talk(-24)), 0, "a little quiet is still fine");
  assert.equal(run(() => 0.0008), 0, "an empty room is not a quiet voice");
  assert.equal(run(talk(-32), 1.5), 0, "too soon to tell");
  const w = new LevelWatch();
  for (let ms = 0; ms < 6000; ms += 40) w.feed(talk(-32)(ms / 1000), ms);
  w.reset();
  assert.equal(w.raise, 0, "starts over after a change");
});

test("headphones are told from their names", () => {
  for (const l of ["Martin’s AirPods Pro", "Headset Microphone", "Wired Headphones", "Galaxy Buds2 (Bluetooth)", "WH-1000XM5", "EarPods"]) assert.equal(isHeadset(l), true, l);
  for (const l of ["iPhone Microphone", "Built-in Audio Analog Stereo", "Scarlett 2i2 USB", "", "Default"]) assert.equal(isHeadset(l), false, l);
  assert.equal(isWireless("Martin’s AirPods Pro"), true);
  assert.equal(isWireless("Headset Microphone"), false);
});

test("what you are live through has a name", () => {
  const juice = FX_PRESETS.find((p) => p.id === "vox-style-juice")!;
  const fx = { ...defaultFx(), ...juice.fx, preset: juice.id };
  assert.equal(rackName(fx, []), "Juice WRLD style");
  assert.equal(rackName({ ...fx, preset: "" }, []), "5 effects", "changed by hand");
  assert.equal(rackName({ ...defaultFx(), reverbOn: true }, []), "Reverb");
  assert.equal(rackName(defaultFx(), []), null);
  assert.equal(rackName({ ...fx, preset: "user:9a1e5c02-7b4d-4c1a-8e21-0f6d3b9a4caa" }, [{ id: "9a1e5c02-7b4d-4c1a-8e21-0f6d3b9a4caa", name: "My lead" }]), "My lead");
});

test("a microphone that didn't open says what to do", () => {
  assert.match(micProblem({ name: "NotAllowedError" }, "press record again"), /Allow the microphone.*then press record again\.$/);
  assert.match(micProblem({ name: "NotFoundError" }, "try again"), /No microphone was found/);
  assert.match(micProblem(new Error("x"), "try again"), /couldn't be opened/);
});

test("you are heard through the track you sing on, not through the beat", () => {
  const vocals = createTrack("audio", 0, "Vocals");
  const adlibs = createTrack("audio", 1, "Ad-libs");
  adlibs.regions = [createAudioRegion(0, "c1", 4, "Take 1")];
  const beat = createTrack("audio", 2, "Beat");
  beat.regions = [createAudioRegion(0, "c2", 90, "night drive 140bpm")];
  const drums = createTrack("drums", 3);
  assert.deepEqual([vocals, adlibs, beat, drums].map(singsHere), [true, true, false, false]);
  const song = [beat, drums, vocals, adlibs];
  assert.equal(hearTrackOf(song, null), vocals.id, "the first one that is for singing");
  assert.equal(hearTrackOf(song, adlibs.id), adlibs.id, "the one that was picked");
  assert.equal(hearTrackOf(song, beat.id), beat.id, "also an imported one, when that was picked");
  assert.equal(hearTrackOf([beat, drums, vocals], adlibs.id), vocals.id, "the picked one was removed");
  assert.equal(hearTrackOf([drums, beat], null), beat.id, "better than nothing");
  assert.equal(hearTrackOf([drums], null), null);
});
