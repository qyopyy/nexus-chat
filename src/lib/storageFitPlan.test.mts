import assert from "node:assert/strict";
import test from "node:test";
import { AUDIO_FIT_BITRATES, IMAGE_FIT_STEPS, VIDEO_FIT_STEPS, fitKind, fittedName, needsStorageFit } from "./storageFitPlan.ts";
import { LIVE_STORAGE_OBJECT_MAX } from "./storageLimit.ts";

test("files over the live 50 MB cap need compression", () => {
  assert.equal(needsStorageFit(LIVE_STORAGE_OBJECT_MAX), false);
  assert.equal(needsStorageFit(59_019_082), true);
  assert.equal(needsStorageFit(48_974_848), false);
});

test("fit kind follows the file type and name", () => {
  assert.equal(fitKind("beat.wav", "audio/wav"), "audio");
  assert.equal(fitKind("clip.mov", ""), "video");
  assert.equal(fitKind("cover.png", "image/png"), "image");
  assert.equal(fitKind("anim.gif", "image/gif"), "other");
  assert.equal(fitKind("notes.pdf", "application/pdf"), "other");
});

test("compression ladders step down and rename the fitted file", () => {
  assert.ok(AUDIO_FIT_BITRATES[0] > AUDIO_FIT_BITRATES.at(-1)!);
  assert.ok(VIDEO_FIT_STEPS[0].maxEdge > VIDEO_FIT_STEPS.at(-1)!.maxEdge);
  assert.ok(IMAGE_FIT_STEPS[0].quality > IMAGE_FIT_STEPS.at(-1)!.quality);
  assert.equal(fittedName("Mall leak.wav", "m4a"), "Mall leak.m4a");
});
