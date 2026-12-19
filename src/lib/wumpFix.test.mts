import assert from "node:assert/strict";
import test from "node:test";
import {
  acceptFix,
  accuracyLabel,
  fixQuality,
  resetWumpFix,
  splitTrail,
  takeWumpFix,
  trailShouldBreak,
} from "./wumpFix.ts";

const here = { lat: 47.4979, lng: 19.0402, accuracy: 12, heading: 90, speed: 1.2 };

test("GPS quality follows the reported accuracy radius", () => {
  assert.equal(fixQuality(8), "good");
  assert.equal(fixQuality(40), "fair");
  assert.equal(fixQuality(180), "weak");
  assert.equal(fixQuality(null), "unknown");
  assert.equal(accuracyLabel(12.4), "±12 m");
});

test("a teleport jump is rejected while a recent precise fix is held", () => {
  const first = acceptFix(null, { ...here, at: 1_000 });
  assert.equal(first.ok, true);
  const jump = acceptFix(first.fix, {
    lat: 47.52,
    lng: 19.08,
    accuracy: 18,
    heading: null,
    speed: null,
    at: 2_000,
  });
  assert.equal(jump.ok, false);
  assert.equal(jump.reason, "jump");
  assert.equal(jump.fix.lat, first.fix.lat);
});

test("a coarse Wi-Fi sample cannot replace a recent GPS fix", () => {
  const first = acceptFix(null, { ...here, at: 1_000 });
  const coarse = acceptFix(first.fix, {
    lat: 47.4984,
    lng: 19.041,
    accuracy: 850,
    heading: null,
    speed: 0,
    at: 3_000,
  });
  assert.equal(coarse.ok, false);
  assert.equal(coarse.reason, "downgrade");
});

test("walking a few metres is accepted and lightly smoothed", () => {
  const first = acceptFix(null, { ...here, at: 1_000 });
  const step = acceptFix(first.fix, {
    lat: 47.49795,
    lng: 19.04028,
    accuracy: 10,
    heading: 92,
    speed: 1.3,
    at: 4_000,
  });
  assert.equal(step.ok, true);
  assert.ok(Math.abs(step.fix.lat - 47.49795) < 0.0002);
});

test("shared Live filter keeps the last good sample", () => {
  resetWumpFix();
  const kept = takeWumpFix({ ...here, at: 10_000 });
  assert.ok(kept);
  const dropped = takeWumpFix({
    lat: 48.1,
    lng: 19.5,
    accuracy: 20,
    heading: null,
    speed: null,
    at: 11_000,
  });
  assert.equal(dropped, null);
  resetWumpFix();
});

test("trails split instead of drawing a straight jump line", () => {
  assert.equal(trailShouldBreak({ lat: 47.4979, lng: 19.0402 }, { lat: 47.51, lng: 19.06 }), true);
  const segments = splitTrail([
    [47.4979, 19.0402],
    [47.4980, 19.0403],
    [47.52, 19.08],
    [47.5201, 19.0801],
  ]);
  assert.equal(segments.length, 2);
  assert.equal(segments[0].length, 2);
  assert.equal(segments[1].length, 2);
});
