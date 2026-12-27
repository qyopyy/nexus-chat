import { test } from "node:test";
import assert from "node:assert/strict";
import { VOICE_FX, fxDuration, fxNeedsRender, voiceFxDef } from "./voiceFx.ts";

test("the five effects are defined with sane parameters", () => {
  assert.equal(VOICE_FX.length, 5);
  for (const fx of VOICE_FX) {
    assert.ok(fx.rate > 0.4 && fx.rate < 2, fx.id);
    assert.ok(fx.delayMix >= 0 && fx.delayMix < 1, fx.id);
  }
  assert.equal(voiceFxDef("deep").rate, 0.72);
  assert.equal(voiceFxDef("robot").bandpassHz, 1100);
});

test("unknown effects fall back to Natural", () => {
  assert.equal(voiceFxDef("bogus").id, "none");
  assert.equal(voiceFxDef(null).id, "none");
  assert.equal(fxNeedsRender("none"), false);
  assert.equal(fxNeedsRender("echo"), true);
  assert.equal(fxNeedsRender("bogus"), false);
});

test("duration follows the tape-rate rule", () => {
  assert.equal(fxDuration(10, voiceFxDef("deep")), 13.89);
  assert.equal(fxDuration(10, voiceFxDef("chipmunk")), 6.9);
  assert.equal(fxDuration(10, voiceFxDef("none")), 10);
  assert.equal(fxDuration(0, voiceFxDef("deep")), 0);
});
