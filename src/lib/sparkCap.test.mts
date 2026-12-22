import { test } from "node:test";
import assert from "node:assert/strict";
import { downsample, sparkPointsWindow, SPARK_MAX_POINTS, type BatteryReading } from "./deviceReadings.ts";
import { sparkPoints, type Reading } from "./deviceTools.ts";

// 1.49.0 freeze fix: sparkline builders must stay cheap no matter how many
// readings are stored — the Devices sheet re-renders often, and a polyline
// string with one point per reading (up to ~1,500) was rebuilt every time.

test("downsample caps length and keeps first/last", () => {
  const rows = Array.from({ length: 5000 }, (_, i) => i);
  const out = downsample(rows);
  assert.equal(out.length, SPARK_MAX_POINTS);
  assert.equal(out[0], 0);
  assert.equal(out[out.length - 1], 4999);
  const small = [1, 2, 3];
  assert.deepEqual(downsample(small), small);
});

test("sparkPointsWindow never emits more than the cap", () => {
  const now = 1_700_000_000_000;
  const readings: BatteryReading[] = Array.from({ length: 1500 }, (_, i) => ({
    deviceId: "phone-1",
    pct: 50 + (i % 40),
    charging: false,
    at: now - (1500 - i) * 60_000,
    source: "native" as const,
  }));
  const pts = sparkPointsWindow(readings, 168, now);
  assert.ok(pts.length > 0);
  assert.ok(pts.split(" ").length <= SPARK_MAX_POINTS, `expected ≤${SPARK_MAX_POINTS} points, got ${pts.split(" ").length}`);
});

test("sparkPoints (24 h history) never emits more than 240 points", () => {
  const now = 1_700_000_000_000;
  const hist: Reading[] = Array.from({ length: 900 }, (_, i) => ({ t: now - (900 - i) * 60_000, pct: 40 + (i % 50), charging: false }));
  const pts = sparkPoints(hist, now);
  assert.ok(pts.split(" ").length <= 240, `expected ≤240 points, got ${pts.split(" ").length}`);
  // small histories pass through untouched
  const small = sparkPoints(hist.slice(0, 3), now);
  assert.equal(small.split(" ").length, 3);
});
