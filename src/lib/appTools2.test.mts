import assert from "node:assert/strict";
import test from "node:test";
import {
  MIX_PRESETS, dbFromRms, estimateDbSpl, formatStopwatch, intervalPhaseAt, intervalTotalSec,
  lapExtremes, lapFromTotals, loudnessLabel, mixGain, parseMix, peakDecay,
} from "./appTools2.ts";

test("stopwatch: formatting, laps, extremes", () => {
  assert.equal(formatStopwatch(0), "00:00.00");
  assert.equal(formatStopwatch(61234), "01:01.23");
  assert.equal(formatStopwatch(3600000), "60:00.00");
  const laps = lapFromTotals([1000, 2500, 2900]);
  assert.deepEqual(laps.map((l) => l.splitMs), [1000, 1500, 400]);
  const ex = lapExtremes(laps);
  assert.equal(ex.fastest?.n, 3);
  assert.equal(ex.slowest?.n, 2);
});

test("sound meter: dB math, labels, peak decay", () => {
  assert.equal(dbFromRms(0), -80);
  assert.equal(dbFromRms(1), 0);
  assert.ok(dbFromRms(0.5) > -7 && dbFromRms(0.5) < -5);
  assert.equal(estimateDbSpl(-95), 0);
  assert.match(loudnessLabel(45), /conversation/i);
  assert.match(loudnessLabel(120), /risk/i);
  assert.equal(peakDecay(50, 60, 100), 60);
  assert.ok(peakDecay(50, 20, 1000) < 50);
  assert.equal(peakDecay(50, 20, 100000), 20);
});

test("focus sounds: mix gain clamps and presets parse", () => {
  assert.equal(mixGain({ rain: 0.5 }), 0.5);
  assert.ok(mixGain({ rain: 1, brown: 1, pink: 1 }) <= 0.6);
  for (const p of MIX_PRESETS) {
    const parsed = parseMix(JSON.stringify(p.mix));
    assert.deepEqual(parsed, p.mix);
  }
  assert.deepEqual(parseMix("junk"), {});
  assert.deepEqual(parseMix(JSON.stringify({ rain: 2, nope: 1 })), { rain: 1 });
});

test("interval timer: totals and phase walk", () => {
  const cfg = { workSec: 40, restSec: 20, rounds: 3, warmupSec: 10 };
  assert.equal(intervalTotalSec(cfg), 10 + 120 + 40);
  assert.deepEqual(intervalPhaseAt(cfg, 0), { kind: "warmup", round: 0, secLeft: 10, totalSec: 170 });
  assert.equal(intervalPhaseAt(cfg, 10).kind, "work");
  assert.equal(intervalPhaseAt(cfg, 10).round, 1);
  assert.equal(intervalPhaseAt(cfg, 55).kind, "rest");
  assert.equal(intervalPhaseAt(cfg, 75).round, 2);
  assert.equal(intervalPhaseAt(cfg, 170).kind, "done");
  assert.equal(intervalPhaseAt(cfg, 9999).kind, "done");
});
