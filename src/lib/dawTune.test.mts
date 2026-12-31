import { test } from "node:test";
import assert from "node:assert/strict";
import { type PitchTrack, type TuneParams, autoTune, decimate, detectPitch, smoothTrack, tuneCacheKey, tuneRatios } from "./dawTune.ts";

const SR = 44100;
const cents = (hz: number, ref: number) => 1200 * Math.log2(hz / ref);
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];

/** A sung vowel: harmonics of a moving fundamental under three formants ("ah"). */
function voice(seconds: number, f0: (t: number) => number, level = 0.5): Float32Array {
  const n = Math.round(seconds * SR);
  const out = new Float32Array(n);
  const formant = (f: number) => 1 / (1 + ((f - 700) / 130) ** 2) + 0.6 / (1 + ((f - 1200) / 160) ** 2) + 0.25 / (1 + ((f - 2600) / 220) ** 2) + 0.03;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const f = f0(i / SR);
    phase += (2 * Math.PI * f) / SR;
    let v = 0;
    const harmonics = Math.min(40, Math.floor(4500 / f));
    for (let k = 1; k <= harmonics; k++) v += formant(k * f) * Math.sin(k * phase);
    out[i] = v;
  }
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]));
  const g = level / peak;
  const fade = Math.round(0.01 * SR);
  for (let i = 0; i < n; i++) out[i] *= g * Math.min(1, i / fade, (n - 1 - i) / fade);
  return out;
}

/** Independent pitch reading (plain autocorrelation at full rate) around a time. */
function pitchAt(x: Float32Array, sec: number, lo = 80, hi = 700): number {
  const win = Math.round(0.06 * SR);
  const s = Math.max(0, Math.min(x.length - win * 2, Math.round(sec * SR) - win / 2));
  const minLag = Math.floor(SR / hi);
  const maxLag = Math.ceil(SR / lo);
  let best = minLag;
  let bestVal = -Infinity;
  const ac = new Float64Array(maxLag + 2);
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    let sum = 0;
    for (let j = 0; j < win; j++) sum += x[s + j] * x[s + j + lag];
    ac[lag] = sum;
  }
  // the first strong peak, not a multiple of the period
  let top = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag++) top = Math.max(top, ac[lag]);
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (ac[lag] > 0.9 * top && ac[lag] >= ac[lag - 1] && ac[lag] >= ac[lag + 1]) {
      best = lag;
      bestVal = ac[lag];
      break;
    }
  }
  assert.ok(bestVal > 0, "no pitch found");
  const a = ac[best - 1];
  const b0 = ac[best];
  const c = ac[best + 1];
  const shift = (0.5 * (a - c)) / (a - 2 * b0 + c);
  return SR / (best + shift);
}

const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
const params = (over: Partial<TuneParams> = {}): TuneParams => ({ root: 9, scale: null, strength: 1, speedSec: 0, style: "hard", ...over });

test("the pitch tracker reads a steady sung note to within a few cents", async () => {
  for (const hz of [98, 220, 440, 660]) {
    const x = voice(1, () => hz);
    const factor = Math.round(SR / 11025);
    const track = await detectPitch(decimate(x, factor), SR / factor);
    const voiced = [...track.f0].filter((f) => f > 0);
    assert.ok(voiced.length > track.f0.length * 0.85, `${hz} Hz: voiced in ${voiced.length}/${track.f0.length} frames`);
    voiced.sort((a, b) => a - b);
    const med = voiced[voiced.length >> 1];
    assert.ok(Math.abs(cents(med, hz)) < 6, `${hz} Hz read as ${med.toFixed(2)} (${cents(med, hz).toFixed(1)} cents)`);
  }
});

test("silence and hiss are not given a pitch", async () => {
  const n = SR;
  const hiss = new Float32Array(n);
  let seed = 12345;
  for (let i = 0; i < n; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    hiss[i] = ((seed / 0xffffffff) * 2 - 1) * 0.2;
  }
  const factor = Math.round(SR / 11025);
  const noise = await detectPitch(decimate(hiss, factor), SR / factor);
  assert.ok([...noise.f0].filter((f) => f > 0).length < noise.f0.length * 0.05, "hiss mostly unvoiced");
  const quiet = await detectPitch(decimate(new Float32Array(n), factor), SR / factor);
  assert.equal([...quiet.f0].filter((f) => f > 0).length, 0);
});

test("hard tune lands a sharp, wobbling note on the semitone and keeps the length", async () => {
  const sharp = 220 * 2 ** (40 / 1200); // A3 + 40 cents
  const x = voice(2, (t) => sharp * 2 ** ((25 * Math.sin(2 * Math.PI * 5.5 * t)) / 1200));
  const res = await autoTune([x], SR, params());
  assert.ok(res);
  const y = res!.channels[0];
  assert.equal(y.length, x.length);
  assert.ok(y.every((v) => Number.isFinite(v)));
  assert.ok(res!.voiced > 0.85);
  for (const t of [0.4, 0.7, 1.0, 1.3, 1.6]) {
    const got = pitchAt(y, t);
    assert.ok(Math.abs(cents(got, 220)) < 8, `at ${t}s: ${got.toFixed(2)} Hz = ${cents(got, 220).toFixed(1)} cents from A3`);
  }
  // before: it really was off
  assert.ok(Math.abs(cents(pitchAt(x, 1.0), 220)) > 15);
  // loudness is about the same
  assert.ok(Math.abs(20 * Math.log10(rms(y) / rms(x))) < 1.5, `level moved ${(20 * Math.log10(rms(y) / rms(x))).toFixed(2)} dB`);
});

test("notes outside the song's scale move to the nearest note that is in it", async () => {
  const fSharpFlat = 369.99 * 2 ** (-30 / 1200); // F#4 - 30 cents: not in C major, nearer F than G
  const x = voice(1.2, () => fSharpFlat);
  const res = await autoTune([x], SR, params({ root: 0, scale: MAJOR }));
  const got = pitchAt(res!.channels[0], 0.6, 200, 700);
  assert.ok(Math.abs(cents(got, 349.23)) < 8, `${got.toFixed(2)} Hz = ${cents(got, 349.23).toFixed(1)} cents from F4`);
  // chromatic would have taken it to F#
  const chroma = await autoTune([x], SR, params({ root: 0, scale: null }));
  assert.ok(Math.abs(cents(pitchAt(chroma!.channels[0], 0.6, 200, 700), 369.99)) < 8);
});

test("natural settings pull the note in but leave the vibrato alive", async () => {
  const sharp = 220 * 2 ** (40 / 1200);
  const depth = 35;
  const x = voice(3, (t) => sharp * 2 ** ((depth * Math.sin(2 * Math.PI * 5 * t)) / 1200));
  const res = await autoTune([x], SR, params({ strength: 0.85, speedSec: 0.11, style: "natural" }));
  const y = res!.channels[0];
  const readings: number[] = [];
  for (let t = 1.0; t < 2.6; t += 0.0125) readings.push(cents(pitchAt(y, t), 220));
  const mean = readings.reduce((s, v) => s + v, 0) / readings.length;
  const swing = (Math.max(...readings) - Math.min(...readings)) / 2;
  assert.ok(Math.abs(mean) < 14, `average ${mean.toFixed(1)} cents from A3 (was +40)`);
  assert.ok(swing > depth * 0.4, `vibrato swing ${swing.toFixed(1)} cents of ${depth}`);
  // hard tune flattens the same vibrato almost completely
  const hard = await autoTune([x], SR, params());
  const flat: number[] = [];
  for (let t = 1.0; t < 2.6; t += 0.0125) flat.push(cents(pitchAt(hard!.channels[0], t), 220));
  assert.ok((Math.max(...flat) - Math.min(...flat)) / 2 < swing * 0.5, "hard tune is flatter than natural");
});

test("with no correction asked for, the take comes back untouched", async () => {
  const x = voice(1, (t) => 200 + 30 * t);
  const res = await autoTune([x], SR, params({ strength: 0 }));
  let worst = 0;
  for (let i = 0; i < x.length; i++) worst = Math.max(worst, Math.abs(res!.channels[0][i] - x[i]));
  assert.ok(worst < 1e-4, `largest difference ${worst}`);
});

test("breaths and consonants pass through; stereo stays in step", async () => {
  // noise burst, then a note, then silence
  const n = Math.round(1.6 * SR);
  const left = new Float32Array(n);
  let seed = 99;
  for (let i = 0; i < Math.round(0.3 * SR); i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    left[i] = ((seed / 0xffffffff) * 2 - 1) * 0.1;
  }
  const note = voice(0.9, () => 300 * 2 ** (30 / 1200));
  left.set(note, Math.round(0.4 * SR));
  const right = left.map((v) => v * 0.5);
  const res = await autoTune([left, right], SR, params());
  const [l, r] = res!.channels;
  let noiseDiff = 0;
  for (let i = 0; i < Math.round(0.28 * SR); i++) noiseDiff = Math.max(noiseDiff, Math.abs(l[i] - left[i]));
  assert.ok(noiseDiff < 1e-4, `the noise burst changed by ${noiseDiff}`);
  let tail = 0;
  for (let i = Math.round(1.4 * SR); i < n; i++) tail = Math.max(tail, Math.abs(l[i]));
  assert.ok(tail < 1e-4, "silence stays silent");
  let skew = 0;
  for (let i = 0; i < n; i++) skew = Math.max(skew, Math.abs(r[i] - l[i] * 0.5));
  assert.ok(skew < 1e-4, `channels drifted by ${skew}`);
  // 300 Hz + 30 cents sits 33 cents under D#4
  assert.ok(Math.abs(cents(pitchAt(l, 0.85, 200, 700), 311.13)) < 8, "the note itself was tuned (to D#4)");
  assert.ok(Math.abs(cents(pitchAt(left, 0.85, 200, 700), 311.13)) > 25, "and it was off before");
});

test("robot puts every note on the key's root; duet adds a third above; octave adds one below", async () => {
  const x = voice(2, (t) => (t < 1 ? 196 : 247)); // G3 then B3
  const robot = await autoTune([x], SR, params({ root: 9, scale: MINOR, style: "robot" }));
  for (const t of [0.5, 1.5]) assert.ok(Math.abs(cents(pitchAt(robot!.channels[0], t), 220)) < 10, `robot at ${t}s`);
  // energy at a frequency, by correlation with a sine/cosine pair
  const energyAt = (y: Float32Array, hz: number, from: number, to: number) => {
    let re = 0;
    let im = 0;
    for (let i = Math.round(from * SR); i < Math.round(to * SR); i++) {
      const ph = (2 * Math.PI * hz * i) / SR;
      re += y[i] * Math.cos(ph);
      im += y[i] * Math.sin(ph);
    }
    return Math.hypot(re, im);
  };
  const plain = await autoTune([x], SR, params({ root: 9, scale: MINOR, style: "classic" }));
  const duet = await autoTune([x], SR, params({ root: 9, scale: MINOR, style: "duet" }));
  // G3 in A minor: two scale steps up is B3 (246.94 Hz)
  const third = 246.94;
  assert.ok(energyAt(duet!.channels[0], third, 0.3, 0.8) > energyAt(plain!.channels[0], third, 0.3, 0.8) * 4, "the harmony is there");
  const octave = await autoTune([x], SR, params({ root: 9, scale: MINOR, style: "octave" }));
  assert.ok(energyAt(octave!.channels[0], 98, 0.3, 0.8) > energyAt(plain!.channels[0], 98, 0.3, 0.8) * 4, "the low voice is there");
  for (const res of [duet, octave]) assert.ok(Math.abs(20 * Math.log10(rms(res!.channels[0]) / rms(x))) < 3, "added voices don't blow the level up");
});

test("tuneRatios: strength scales the move, speed delays it, a hovering voice doesn't flip notes", () => {
  const frames = 250;
  const track = (hz: (k: number) => number): PitchTrack => ({ hop: 0.008, t0: 0, f0: Float32Array.from({ length: frames }, (_, k) => hz(k)) });
  const sharp = 440 * 2 ** (30 / 1200);
  const full = tuneRatios(track(() => sharp), params());
  assert.ok(Math.abs(cents(sharp * full.lead[100], 440)) < 0.01);
  const half = tuneRatios(track(() => sharp), params({ strength: 0.5 }));
  assert.ok(Math.abs(cents(sharp * half.lead[100], 440) - 15) < 0.01);
  // a jump of a semitone: instant with speed 0, gradual with a retune time
  const step = track((k) => (k < 100 ? 440 : 440 * 2 ** (160 / 1200)));
  const slow = tuneRatios(step, params({ speedSec: 0.1 }));
  const after = (k: number) => cents(step.f0[k] * slow.lead[k], 440 * 2 ** (200 / 1200));
  assert.ok(Math.abs(after(101)) > 20, "just after the jump the voice is still on its way");
  assert.ok(Math.abs(after(180)) < 3, "and it gets there");
  // hovering 55/45 between two notes: stays on the first one it took
  const wobble = track((k) => 440 * 2 ** ((45 + 10 * (k % 2)) / 1200));
  const held = tuneRatios(wobble, params());
  assert.ok(new Set([...held.target].filter((t) => t > 0)).size === 1, "one target note");
  // unvoiced frames are left alone
  const gap = tuneRatios(track((k) => (k % 50 < 25 ? sharp : 0)), params());
  assert.equal(gap.lead[30], 1);
  assert.equal(gap.target[30], 0);
});

test("smoothTrack repairs octave slips and drops blips", () => {
  const f0 = new Float32Array(40).fill(200);
  f0[10] = 400;
  f0[20] = 100;
  smoothTrack(f0);
  assert.ok([...f0].every((v) => Math.abs(v - 200) < 1));
  const blip = new Float32Array(40);
  blip[5] = 300;
  blip[6] = 300;
  smoothTrack(blip);
  assert.ok([...blip].every((v) => v === 0));
});

test("the cache key changes with anything that changes the sound", () => {
  const a = tuneCacheKey(params());
  assert.notEqual(a, tuneCacheKey(params({ root: 0 })));
  assert.notEqual(a, tuneCacheKey(params({ scale: MAJOR })));
  assert.notEqual(a, tuneCacheKey(params({ strength: 0.5 })));
  assert.notEqual(a, tuneCacheKey(params({ speedSec: 0.1 })));
  assert.notEqual(a, tuneCacheKey(params({ style: "duet" })));
  assert.equal(a, tuneCacheKey(params()));
});

test("a three-minute take is tuned in seconds, and can be aborted", async () => {
  const x = voice(6, (t) => 180 + 40 * Math.sin(t));
  const t0 = performance.now();
  const res = await autoTune([x], SR, params());
  const ms = performance.now() - t0;
  assert.ok(res);
  // 6 s of audio; a 3-minute take is 30 times that
  assert.ok(ms * 30 < 60_000, `${ms.toFixed(0)} ms for 6 s`);
  const signal = { aborted: false };
  let ticks = 0;
  const stopped = await autoTune([x], SR, params(), { signal, tick: () => { if (++ticks > 3) signal.aborted = true; } });
  assert.equal(stopped, null);
});

// ---------------------------------------------------------------------------
// 1.103.0: detune, notes picked by hand, learning the key

import { LEARN_KEY_MIN_SEC, learnKey, tuneRatios as ratiosOf, tuneCacheKey as cacheKeyOf, type PitchTrack as Track } from "./dawTune.ts";

/** A pitch track that sings the given MIDI notes one after another, each for `sec` seconds. */
function sung(notes: number[], sec = 0.4, hop = 0.008): Track {
  const per = Math.round(sec / hop);
  const f0 = new Float32Array(notes.length * per);
  notes.forEach((m, i) => f0.fill(m > 0 ? 440 * Math.pow(2, (m - 69) / 12) : 0, i * per, (i + 1) * per));
  return { hop, t0: 0, f0 };
}

test("detune: the notes a take is pulled to all sit the same few cents off", () => {
  // A4 sung dead on. Tuned to concert pitch nothing moves; tuned 20 cents flat it is pulled down 20 cents.
  const track = sung([69]);
  const base = { root: 0, scale: null, strength: 1, speedSec: 0, style: "hard" as const };
  const plain = ratiosOf(track, base);
  assert.ok(Math.abs(plain.lead[10] - 1) < 1e-6);
  const flat = ratiosOf(track, { ...base, detuneCents: -20 });
  assert.ok(Math.abs(1200 * Math.log2(flat.lead[10]) - -20) < 0.01, String(1200 * Math.log2(flat.lead[10])));
  assert.ok(Math.abs(flat.target[10] - 68.8) < 1e-4);
  const sharp = ratiosOf(track, { ...base, detuneCents: 35 });
  assert.ok(Math.abs(1200 * Math.log2(sharp.lead[10]) - 35) < 0.01);
  // Robot holds one note; that note is detuned too.
  const robot = ratiosOf(track, { ...base, style: "robot", root: 9, detuneCents: 10 });
  assert.ok(Math.abs(robot.target[10] - 69.1) < 1e-4);
  // Two takes tuned with different detune must not share a cached result; no detune keeps the old key.
  assert.equal(cacheKeyOf(base), "t2:0:chr:1.00:0.000:hard");
  assert.equal(cacheKeyOf({ ...base, detuneCents: 0 }), cacheKeyOf(base));
  assert.notEqual(cacheKeyOf({ ...base, detuneCents: -20 }), cacheKeyOf(base));
  assert.notEqual(cacheKeyOf({ ...base, detuneCents: -20 }), cacheKeyOf({ ...base, detuneCents: 20 }));
});

test("notes picked by hand: the voice lands only on those", () => {
  // Only C and G allowed (as steps above C). A sung E goes to… the nearer of the two: C is 4 away, G is 3 away.
  const only = { root: 0, scale: [0, 7], strength: 1, speedSec: 0, style: "hard" as const };
  const r = ratiosOf(sung([64, 61, 66]), only);
  const per = Math.round(0.4 / 0.008);
  assert.equal(r.target[5], 67);
  assert.equal(r.target[per + 5], 60);
  assert.equal(r.target[2 * per + 5], 67);
});

test("learnKey: the key of a melody, from the time spent on each note", () => {
  const up = (root: number, steps: number[]) => [...steps, 12, ...steps.slice().reverse()].map((s) => 60 + root + s);
  // A C major scale up and down, resting on the key note and the fifth.
  const cMajor = learnKey(sung([60, ...up(0, [0, 2, 4, 5, 7, 9, 11]), 60, 67, 64, 60]));
  assert.deepEqual([cMajor?.root, cMajor?.scale], [0, "major"]);
  // The same shape a fourth up is F major; in minor on A it is A minor.
  const fMajor = learnKey(sung([65, ...up(5, [0, 2, 4, 5, 7, 9, 11]), 65, 72, 69, 65]));
  assert.deepEqual([fMajor?.root, fMajor?.scale], [5, "major"]);
  const aMinor = learnKey(sung([57, ...up(-3, [0, 2, 3, 5, 7, 8, 10]), 57, 64, 60, 57]));
  assert.deepEqual([aMinor?.root, aMinor?.scale], [9, "minor"]);
  assert.ok(aMinor!.confidence > 0 && aMinor!.confidence <= 1);
  // A singer who is a third of a semitone flat throughout is still in A minor.
  const flat = sung([57, ...up(-3, [0, 2, 3, 5, 7, 8, 10]), 57, 64, 60, 57]);
  for (let i = 0; i < flat.f0.length; i++) flat.f0[i] *= Math.pow(2, -0.3 / 12);
  assert.deepEqual([learnKey(flat)?.root, learnKey(flat)?.scale], [9, "minor"]);
  // Several takes count together; silence and too little singing give no answer.
  const parts = learnKey([sung([60, 64, 67, 72], 0.3), sung([65, 69, 72, 60], 0.3), sung([67, 71, 62, 60, 60], 0.3)]);
  assert.deepEqual([parts?.root, parts?.scale], [0, "major"]);
  assert.equal(learnKey(sung([0, 0, 0, 0, 0, 0, 0, 0])), null);
  assert.equal(learnKey(sung([60, 64], 0.5)), null);
  assert.ok(sung([60, 64], 0.5).f0.length * 0.008 < LEARN_KEY_MIN_SEC);
  assert.equal(learnKey([]), null);
});

// ---------------------------------------------------------------------------
// Listening once, tuning as often as the settings change (1.112.0)

import { hearTake, tuneTake } from "./dawTune.ts";

test("a take is listened to once, and tuned from that the same as in one go", async () => {
  const rate = 44100;
  const x = new Float32Array(rate * 2);
  let phase = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / rate;
    phase += (t < 1 ? 200 : 236) / rate;
    for (let h = 1; h < 9; h++) x[i] += (Math.sin(2 * Math.PI * phase * h) / h) * (t % 1 < 0.8 ? 0.15 : 0);
  }
  const heard = await hearTake([x], rate);
  assert.ok(heard && heard.marks && heard.voiced > 0.6);
  for (const style of ["hard", "natural", "octave"] as const) {
    const params: TuneParams = { root: 9, scale: [0, 2, 3, 5, 7, 8, 10], strength: 1, speedSec: style === "natural" ? 0.1 : 0, style };
    const again = await tuneTake([x], rate, heard, params);
    const whole = await autoTune([x], rate, params);
    assert.deepEqual(again!.channels[0], whole!.channels[0], style);
  }
});

test("a take without a voice in it comes back as it is", async () => {
  const quiet = new Float32Array(22050);
  const heard = await hearTake([quiet], 44100);
  assert.deepEqual({ marks: heard!.marks, voiced: heard!.voiced }, { marks: null, voiced: 0 });
  const params: TuneParams = { root: 0, scale: null, strength: 1, speedSec: 0, style: "hard" };
  assert.deepEqual((await tuneTake([quiet], 44100, heard!, params))!.channels[0], quiet);
});

test("tuning lets the page breathe, reports how far it is, and stops when it is called off", async () => {
  const rate = 44100;
  const x = Float32Array.from({ length: rate * 8 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 190 * i) / rate) + 0.1 * Math.sin((2 * Math.PI * 380 * i) / rate));
  const params: TuneParams = { root: 0, scale: null, strength: 1, speedSec: 0, style: "hard" };
  const heard = (await hearTake([x], rate))!;
  let breaths = 0;
  const seen: number[] = [];
  await tuneTake([x], rate, heard, params, { tick: () => void breaths++, onProgress: (f) => seen.push(f) });
  assert.ok(breaths > 4, `${breaths} pauses in eight seconds of sound`);
  assert.ok(seen.every((f, i) => f >= (seen[i - 1] ?? 0) && f <= 1) && seen.at(-1) === 1);
  const signal = { aborted: false };
  assert.equal(await tuneTake([x], rate, heard, params, { signal, tick: () => void (signal.aborted = true) }), null);
  assert.equal(await hearTake([x], rate, { signal: { aborted: true } }), null);
});
