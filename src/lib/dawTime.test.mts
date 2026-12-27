// The waves that keep Half Speed and Chop in time with the song.
// Run with: node --test src/lib/dawTime.test.mts
import assert from "node:assert/strict";
import test from "node:test";
import { CHOP_PATTERNS, chopPatternOf, chopSmoothSec, halfWindowSec } from "./daw.ts";
import {
  CYCLE_SAMPLES,
  HALF_FADE_SEC,
  HALF_FLY_SEC,
  LEVEL_HARMONICS,
  RAMP_HARMONICS,
  chopLevelAt,
  chopSeries,
  cycleSeries,
  drawCycle,
  halfEdges,
  halfLagAt,
  halfLevelAt,
  halfSeries,
  phaseOfStep,
  seriesAt,
  turnSeries,
} from "./dawTime.ts";

test("a cycle becomes a series that gives the cycle back", () => {
  // a wave made of three known harmonics: the series must find exactly those
  const cycle = drawCycle((u) => 0.25 + 0.5 * Math.cos(2 * Math.PI * u) - 0.2 * Math.sin(2 * Math.PI * 3 * u) + 0.1 * Math.cos(2 * Math.PI * 7 * u), 1024);
  const s = cycleSeries(cycle, 16);
  assert.ok(Math.abs(s.mean - 0.25) < 1e-6);
  assert.ok(Math.abs(s.real[1] - 0.5) < 1e-6);
  assert.ok(Math.abs(s.imag[3] + 0.2) < 1e-6);
  assert.ok(Math.abs(s.real[7] - 0.1) < 1e-6);
  for (let k = 1; k <= 16; k++) {
    if (k !== 1 && k !== 7) assert.ok(Math.abs(s.real[k]) < 1e-6, `real ${k}`);
    if (k !== 3) assert.ok(Math.abs(s.imag[k]) < 1e-6, `imag ${k}`);
  }
  for (const u of [0, 0.123, 0.5, 0.987]) assert.ok(Math.abs(seriesAt(s, u) - cycle[Math.round(u * 1024) % 1024]) < 2e-3);
  // never more harmonics than a quarter of the samples can carry
  assert.equal(cycleSeries(cycle, 5000).real.length, 257);
  assert.throws(() => cycleSeries(new Float32Array(1000), 8));
});

test("a series can be begun anywhere in its cycle", () => {
  const s = cycleSeries(drawCycle((u) => (u < 0.3 ? 1 : 0.2) + 0.1 * Math.sin(2 * Math.PI * u), 2048), 200);
  for (const phase of [0, 0.25, 0.37, 0.999, 1.5, -0.25]) {
    const t = turnSeries(s, phase);
    assert.equal(t.mean, s.mean);
    for (const v of [0, 0.1, 0.45, 0.8]) assert.ok(Math.abs(seriesAt(t, v) - seriesAt(s, phase + v)) < 1e-5, `phase ${phase} at ${v}`);
  }
  // begun at the start it is the same wave
  const same = turnSeries(s, 0);
  for (let k = 1; k < s.real.length; k++) assert.ok(Math.abs(same.real[k] - s.real[k]) < 1e-7 && Math.abs(same.imag[k] - s.imag[k]) < 1e-7);
});

test("Half Speed's lag is a straight line all the way to its return, and ends each stretch at nothing", () => {
  for (const fly of [0.006, 0.012, 0.05]) {
    for (let i = 0; i <= 1000; i++) {
      const u = (i / 1000) * (1 - fly);
      assert.ok(Math.abs(halfLagAt(u, fly) - u) < 1e-12, `at ${u}`);
    }
    // it comes back to nothing, meets the line where it leaves it, and repeats every stretch
    assert.ok(Math.abs(halfLagAt(1 - 1e-9, fly)) < 1e-6);
    assert.ok(Math.abs(halfLagAt(1 - fly + 1e-9, fly) - (1 - fly)) < 1e-6);
    assert.ok(Math.abs(halfLagAt(2.25, fly) - 0.25) < 1e-12);
    assert.ok(Math.abs(halfLagAt(-0.75, fly) - 0.25) < 1e-12);
  }
});

test("Half Speed's slowed sound is silent while the lag returns, and fades either side of it", () => {
  const fly = 0.01;
  const fade = 0.02;
  assert.equal(halfLevelAt(0, fly, fade), 0);
  assert.equal(halfLevelAt(0.5, fly, fade), 1);
  assert.equal(halfLevelAt(fade, fly, fade), 1);
  assert.equal(halfLevelAt(1 - fly, fly, fade), 0);
  assert.equal(halfLevelAt(1 - fly / 2, fly, fade), 0);
  assert.ok(Math.abs(halfLevelAt(fade / 2, fly, fade) - 0.5) < 1e-9);
  assert.ok(Math.abs(halfLevelAt(1 - fly - fade / 2, fly, fade) - 0.5) < 1e-9);
  let last = 0;
  for (let i = 0; i <= 100; i++) {
    const v = halfLevelAt((i / 100) * fade, fly, fade);
    assert.ok(v >= last - 1e-12 && v >= 0 && v <= 1);
    last = v;
  }
});

test("the return and the fades are a few thousandths of a second on a short stretch and grow with a long one", () => {
  const short = halfEdges(0.5);
  assert.ok(Math.abs(short.fly * 0.5 - HALF_FLY_SEC) < 1e-12 && Math.abs(short.fade * 0.5 - HALF_FADE_SEC) < 1e-12);
  const long = halfEdges(8);
  assert.equal(long.fly, 0.006);
  assert.equal(long.fade, 0.004);
  for (const w of [0.3, 0.5, 1, 2, 4, 8, 12]) {
    const e = halfEdges(w);
    assert.ok(e.fly * w >= HALF_FLY_SEC - 1e-12 && e.fade * w >= HALF_FADE_SEC - 1e-12);
    // never more than a twentieth of the stretch is given up to them
    assert.ok(e.fly + 2 * e.fade < 0.07, `${w} s: ${e.fly + 2 * e.fade}`);
  }
});

test("the wave the engine plays follows the straight line to within a ten-millionth of a second wherever the slowed sound is heard", () => {
  assert.ok(RAMP_HARMONICS * 4 <= CYCLE_SAMPLES && LEVEL_HARMONICS * 4 <= CYCLE_SAMPLES);
  for (const [len, bpm, bpb] of [["half", 240, 4], ["bar", 140, 4], ["two", 140, 4], ["two", 60, 4], ["two", 40, 7]] as const) {
    const win = halfWindowSec(len, bpm, bpb);
    const s = halfSeries(win);
    assert.equal(s.lag.real.length, RAMP_HARMONICS + 1);
    let worst = 0;
    let leak = 0;
    // close to both ends of a stretch, where an error would be
    for (let i = 0; i < 900; i++) {
      const u = i < 450 ? (i / 450) * 0.03 : 0.95 + ((i - 450) / 450) * 0.05;
      const level = seriesAt(s.level, u);
      assert.ok(Math.abs(level - halfLevelAt(u, s.fly, s.fade)) < 1e-3, `level at ${u}`);
      if (u >= 1 - s.fly) leak = Math.max(leak, Math.abs(level));
      else worst = Math.max(worst, Math.abs(seriesAt(s.lag, u) - u) * (win / 2) * Math.abs(level));
    }
    assert.ok(worst < 1e-7, `${len} at ${bpm}: ${(worst * 1e6).toFixed(4)} µs`);
    assert.ok(leak < 1e-3, `${len} at ${bpm}: leak ${leak}`);
    // the same stretch asked for again is the same object: nothing is worked out twice
    assert.equal(halfSeries(win).lag, s.lag);
  }
});

test("Chop's row is the pattern: full in a full slot, down in a gap, half-way on the line between them", () => {
  const eighths = chopPatternOf("eighths");
  const edge = 0.01;
  assert.equal(chopLevelAt(eighths, 0.25, edge), 1);
  assert.equal(chopLevelAt(eighths, 0.75, edge), 0);
  assert.ok(Math.abs(chopLevelAt(eighths, 0.5, edge) - 0.5) < 1e-9);
  assert.ok(Math.abs(chopLevelAt(eighths, 0, edge) - 0.5) < 1e-9);
  assert.ok(Math.abs(chopLevelAt(eighths, 1.25, edge) - 1) < 1e-12);
  // an edge takes the share of the row it is given, centred on the line
  assert.equal(chopLevelAt(eighths, 0.5 - edge / 2 - 1e-6, edge), 1);
  assert.equal(chopLevelAt(eighths, 0.5 + edge / 2 + 1e-6, edge), 0);
  // two full slots side by side have no dip between them
  const tres = chopPatternOf("tresillo");
  for (let i = 0; i <= 20; i++) assert.equal(chopLevelAt(tres, (0.02 + (i / 20) * 0.2) % 1, 0.01), 1);
  for (const p of CHOP_PATTERNS) {
    for (let i = 0; i < 400; i++) {
      const v = chopLevelAt(p, i / 400, 0.01);
      assert.ok(v >= 0 && v <= 1, `${p.id} at ${i / 400}: ${v}`);
    }
    // no step anywhere: neighbouring points are close (the steepest edge is 1 over the edge's share of the row)
    let jump = 0;
    for (let i = 1; i <= 20000; i++) jump = Math.max(jump, Math.abs(chopLevelAt(p, i / 20000, 0.01) - chopLevelAt(p, (i - 1) / 20000, 0.01)));
    assert.ok(jump < 0.02, `${p.id}: ${jump}`);
  }
  // the pump: down on the beat, back to full by the next
  const pump = chopPatternOf("pump");
  assert.ok(chopLevelAt(pump, 0.03, 0.01) < 0.1);
  assert.ok(chopLevelAt(pump, 0.5, 0.01) > 0.7);
  assert.ok(chopLevelAt(pump, 0.999, 0.01) > 0.99);
  let last = -1;
  for (let i = 2; i <= 99; i++) {
    const v = chopLevelAt(pump, i / 100, 0.01);
    assert.ok(v > last);
    last = v;
  }
});

test("the wave the engine plays for a rhythm is that rhythm, at any tempo and any softness", () => {
  for (const p of CHOP_PATTERNS) {
    for (const bpm of [40, 120, 240]) {
      for (const smooth of [0, 0.5, 1]) {
        const row = p.beats * (60 / bpm);
        const edgeSec = chopSmoothSec(smooth);
        const s = chopSeries(p, row, edgeSec);
        const edge = Math.min(0.25, Math.max(edgeSec / row, 0.0015));
        let worst = 0;
        for (let i = 0; i < 300; i++) worst = Math.max(worst, Math.abs(seriesAt(s, i / 300) - chopLevelAt(p, i / 300, edge)));
        // within a little over half a percent of full level at the worst (the slowest tempo, the hardest edge)
        assert.ok(worst < 6e-3, `${p.id} at ${bpm}, smooth ${smooth}: ${worst}`);
        assert.ok(s.mean > 0.2 && s.mean < 0.95, `${p.id} mean ${s.mean}`);
      }
    }
  }
});

test("where in a stretch a song position falls", () => {
  assert.equal(phaseOfStep(0, 16), 0);
  assert.equal(phaseOfStep(16, 16), 0);
  assert.equal(phaseOfStep(4, 16), 0.25);
  assert.equal(phaseOfStep(36, 16), 0.25);
  assert.equal(phaseOfStep(-4, 16), 0.75);
  // on the line to within rounding is the start of a stretch, not the end of the one before
  assert.equal(phaseOfStep(15.9999999999, 16), 0);
  assert.equal(phaseOfStep(32.0000000001, 16), 0);
  // a stretch of no length has no phase
  assert.equal(phaseOfStep(5, 0), 0);
  // odd bars: seven beats of four steps
  assert.ok(Math.abs(phaseOfStep(35, 28) - 0.25) < 1e-12);
});
