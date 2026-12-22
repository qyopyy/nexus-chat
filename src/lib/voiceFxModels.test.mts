import { test } from "node:test";
import assert from "node:assert/strict";
import {
  VOICE_FX_MODELS,
  cleanDeviceFxMap,
  describeModelGraph,
  fxModelForDevice,
  isFxModelId,
  specIsActive,
  voiceFxModel,
} from "./voiceFxModels.ts";

test("catalog has the ten Martin-requested models plus Natural off, default off", () => {
  const ids = VOICE_FX_MODELS.map((m) => m.id);
  assert.deepEqual(ids, [
    "off",
    "studio-clean",
    "radio-broadcast",
    "deep-bass",
    "bright-pop",
    "lofi-phone",
    "echo-room",
    "robot",
    "chipmunk-lite",
    "arena-reverb",
    "podcast-warm",
  ]);
  assert.equal(voiceFxModel(undefined).id, "off");
  assert.equal(voiceFxModel("nope").id, "off");
  assert.equal(specIsActive(voiceFxModel("off").spec), false);
  for (const m of VOICE_FX_MODELS.slice(1)) assert.equal(specIsActive(m.spec), true, m.id);
});

test("graph routing: band-limit first, pitch before time effects, reverb last", () => {
  const arena = describeModelGraph(voiceFxModel("arena-reverb").spec);
  assert.equal(arena[0], "source");
  assert.equal(arena[arena.length - 1], "destination");
  assert.ok(arena.indexOf("highpass") < arena.indexOf("reverb"));
  assert.ok(arena.indexOf("echo") < arena.indexOf("reverb"), "echo feeds before the reverb tail ends the graph");

  const deep = describeModelGraph(voiceFxModel("deep-bass").spec);
  assert.ok(deep.includes("pitch"), "deep voice shifts pitch");
  assert.ok(!deep.includes("reverb"));

  const lofi = describeModelGraph(voiceFxModel("lofi-phone").spec);
  assert.ok(lofi.indexOf("highpass") < lofi.indexOf("lowpass"));
  assert.ok(lofi.indexOf("lowpass") < lofi.indexOf("dynamics"), "band-limit before dynamics");

  assert.deepEqual(describeModelGraph(voiceFxModel("off").spec), ["source", "destination"]);
});

test("pitch models carry sane ratios; robot flags the worklet robot mode", () => {
  assert.equal(voiceFxModel("chipmunk-lite").spec.pitchRatio, 1.25);
  assert.ok(voiceFxModel("deep-bass").spec.pitchRatio < 1);
  assert.equal(voiceFxModel("robot").spec.robot, true);
  for (const m of VOICE_FX_MODELS) {
    assert.ok(m.spec.pitchRatio >= 0.5 && m.spec.pitchRatio <= 2, m.id);
    for (const b of m.spec.bands) assert.ok(Math.abs(b.gain) <= 12, `${m.id} band gain in range`);
  }
});

test("per-device memory: cleaned map, unknown ids dropped, lookup by device", () => {
  const map = cleanDeviceFxMap({ dev1: "podcast-warm", dev2: "bogus", dev3: 42, dev4: "off" });
  assert.deepEqual(map, { dev1: "podcast-warm", dev4: "off" });
  assert.equal(fxModelForDevice("dev1", map), "podcast-warm");
  assert.equal(fxModelForDevice("missing", map), null);
  assert.equal(fxModelForDevice(null, map), null);
  assert.equal(isFxModelId("arena-reverb"), true);
  assert.equal(isFxModelId("custom"), false);
});
