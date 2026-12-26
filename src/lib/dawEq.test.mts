import { test } from "node:test";
import assert from "node:assert/strict";
import { EQ_BANDS, biquadCoeffs, echoLevels, eqResponseDb, filterResponseDb, graphFreqs, hzToX, lowCutKnob, magnitudeDb, xToHz } from "./dawEq.ts";
import { defaultFx, lowCutHz } from "./daw.ts";

const near = (a: number, b: number, tol: number, what = "") => assert.ok(Math.abs(a - b) <= tol, `${what} expected ${b} ± ${tol}, got ${a}`);
const SR = 48000;

test("biquads: each kind does what its name says, at the ends and at its own frequency", () => {
  const low = biquadCoeffs("lowshelf", 110, SR, 0.707, 9);
  near(magnitudeDb(low, 20, SR), 9, 0.3, "low shelf far below");
  near(magnitudeDb(low, 110, SR), 4.5, 0.1, "low shelf at its frequency: half the gain");
  near(magnitudeDb(low, 5000, SR), 0, 0.05, "low shelf far above");
  const high = biquadCoeffs("highshelf", 7500, SR, 0.707, -6);
  near(magnitudeDb(high, 20000, SR), -6, 0.2, "high shelf far above");
  near(magnitudeDb(high, 7500, SR), -3, 0.1, "high shelf at its frequency");
  near(magnitudeDb(high, 200, SR), 0, 0.05, "high shelf far below");
  const peak = biquadCoeffs("peaking", 1400, SR, 0.9, 12);
  near(magnitudeDb(peak, 1400, SR), 12, 0.01, "peak at its frequency");
  near(magnitudeDb(peak, 60, SR), 0, 0.2, "peak far below");
  near(magnitudeDb(peak, 19000, SR), 0, 0.3, "peak far above");
  // Low-pass and high-pass read Q in decibels: 0.707 is a 0.7 dB bump at the corner, not the usual −3 dB.
  const hp = biquadCoeffs("highpass", 100, SR, 0.707);
  near(magnitudeDb(hp, 100, SR), 0.707, 0.02, "high-pass at its corner");
  near(magnitudeDb(hp, 50, SR), -10.93, 0.05, "high-pass one octave down");
  near(magnitudeDb(hp, 25, SR) - magnitudeDb(hp, 12.5, SR), 12, 0.3, "…and 12 dB for every octave further down");
  near(magnitudeDb(hp, 5000, SR), 0, 0.01, "high-pass far above");
  const lp = biquadCoeffs("lowpass", 2000, SR, 6);
  near(magnitudeDb(lp, 2000, SR), 6, 0.05, "low-pass with resonance at its corner");
  near(magnitudeDb(lp, 100, SR), 0, 0.05, "low-pass far below");
  assert.ok(magnitudeDb(lp, 16000, SR) < -30, "low-pass far above");
});

test("eqResponseDb: flat by default and when switched off, and each band moves its own part", () => {
  const freqs = graphFreqs(64);
  const flat = eqResponseDb(defaultFx(), freqs);
  assert.ok(flat.every((db) => Math.abs(db) < 0.05), "the default rack is flat from 20 Hz up");
  const fx = { ...defaultFx(), lowCut: 0.5, eqLow: 0.5, eqMid: -0.5, eqHigh: 1 };
  const at = (hz: number, f = fx) => eqResponseDb(f, [hz])[0];
  assert.equal(lowCutHz(0.5), 100);
  assert.ok(at(30) < -12 && at(30) > -18, "the low cut takes the bottom away, less what the low shelf gives back");
  near(at(1400), -6, 0.4, "mid");
  near(at(19000), 12, 0.6, "high");
  assert.ok(at(200) > 1 && at(200) < 6.5, "the low shelf lifts what the low cut leaves");
  assert.deepEqual(eqResponseDb({ ...fx, eqOn: false }, freqs), freqs.map(() => 0));
  // One band at a time.
  near(at(1400, { ...defaultFx(), eqMid: 1 }), 12, 0.01);
  near(at(60, { ...defaultFx(), eqMid: 1 }), 0, 0.3);
  near(at(40, { ...defaultFx(), eqLow: -1 }), -12, 0.9);
});

test("filterResponseDb: open by default, closing takes the top away, resonance adds a bump", () => {
  const open = filterResponseDb(defaultFx(), [100, 1000, 10000, 16000]);
  assert.deepEqual(open, [0, 0, 0, 0]);
  // open but resonant, it is a filter again
  assert.ok(filterResponseDb({ ...defaultFx(), reso: 0.5 }, [17500])[0] > 5);
  const closed = { ...defaultFx(), cutoff: 0.5, reso: 0.5 };
  const [a, b, c] = filterResponseDb(closed, [200, 1470, 12000]);
  near(a, 0, 0.2);
  near(b, 6.7, 0.3, "the corner, with 6.7 dB of resonance");
  assert.ok(c < -30);
  assert.deepEqual(filterResponseDb({ ...closed, filterOn: false }, [200, 1470, 12000]), [0, 0, 0]);
});

test("the graph's frequency axis: 20 Hz to 20 kHz, even to the ear, there and back", () => {
  const f = graphFreqs(4);
  near(f[0], 20, 1e-9);
  near(f[1], 200, 1e-6);
  near(f[2], 2000, 1e-5);
  near(f[3], 20000, 1e-4);
  near(hzToX(20), 0, 1e-9);
  near(hzToX(632.5), 0.5, 1e-3);
  near(hzToX(20000), 1, 1e-9);
  for (const hz of [25, 110, 1400, 7500, 18000]) near(xToHz(hzToX(hz)), hz, hz * 1e-9);
  assert.equal(hzToX(5), 0);
  assert.equal(hzToX(99999), 1);
  assert.ok(hzToX(EQ_BANDS.low.hz) < hzToX(EQ_BANDS.mid.hz) && hzToX(EQ_BANDS.mid.hz) < hzToX(EQ_BANDS.high.hz));
});

test("lowCutKnob is the low-cut knob's own scale, backwards", () => {
  assert.equal(lowCutKnob(10), 0);
  assert.equal(lowCutKnob(20), 0);
  for (const v of [0.2, 0.44, 0.62, 1]) near(lowCutKnob(lowCutHz(v)), v, 0.01, String(v));
  assert.equal(lowCutKnob(5000), 1);
});

test("echoLevels: each repeat is the feedback's share of the one before, until it has faded", () => {
  assert.deepEqual(echoLevels(0, 0.5), []);
  const e = echoLevels(0.5, 0.5);
  near(e[0], 0.45, 1e-9);
  near(e[1], 0.225, 1e-9);
  near(e[2], 0.1125, 1e-9);
  assert.ok(e.length >= 5 && e.length <= 8 && e.every((v, i) => i === 0 || v < e[i - 1]));
  assert.equal(echoLevels(1, 0).length, 1);
  assert.equal(echoLevels(1, 0.9, 6).length, 6);
});
