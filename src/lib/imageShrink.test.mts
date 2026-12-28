import assert from "node:assert/strict";
import test from "node:test";
import { SHRINK_MAX_EDGE, shrinkDecision, shrinkTarget } from "./imageShrink.ts";

test("GIFs, vectors and non-images are never shrunk", () => {
  assert.equal(shrinkDecision({ type: "image/gif", size: 9_000_000, width: 4000, height: 3000 }).shrink, false);
  assert.equal(shrinkDecision({ type: "image/svg+xml", size: 9_000_000 }).shrink, false);
  assert.equal(shrinkDecision({ type: "video/mp4", size: 9_000_000 }).shrink, false);
  assert.equal(shrinkDecision({ type: "application/pdf", size: 9_000_000 }).shrink, false);
});

test("oversized phone photos shrink, small images do not", () => {
  assert.equal(shrinkDecision({ type: "image/jpeg", size: 4_000_000, width: 4032, height: 3024 }).shrink, true);
  assert.equal(shrinkDecision({ type: "image/heic", size: 3_000_000, width: 4032, height: 3024 }).shrink, true);
  assert.equal(shrinkDecision({ type: "image/png", size: 200_000, width: 800, height: 600 }).shrink, false);
  // Big file with modest pixels (dense PNG screenshot): still worth re-encoding.
  assert.equal(shrinkDecision({ type: "image/png", size: 3_000_000, width: 1200, height: 900 }).shrink, true);
});

test("unknown dimensions fall back to file size", () => {
  assert.equal(shrinkDecision({ type: "image/jpeg", size: 2_000_000 }).shrink, true);
  assert.equal(shrinkDecision({ type: "image/jpeg", size: 100_000 }).shrink, false);
});

test("shrinkTarget fits the max edge and never upscales", () => {
  assert.deepEqual(shrinkTarget(4032, 3024), { width: SHRINK_MAX_EDGE, height: Math.round(3024 * (SHRINK_MAX_EDGE / 4032)) });
  assert.deepEqual(shrinkTarget(800, 600), { width: 800, height: 600 });
  assert.deepEqual(shrinkTarget(1000, 4000), { width: Math.round(1000 * (SHRINK_MAX_EDGE / 4000)), height: SHRINK_MAX_EDGE });
});
