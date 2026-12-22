import { test } from "node:test";
import assert from "node:assert/strict";
import { EQ_BANDS } from "./audioEq.ts";
import {
  VOCAL_PRESETS,
  canUseVocalPreset,
  detectMicProfile,
  effectiveMicProfile,
  resolveActivePreset,
  resolveVocalChain,
  describeVocalGraph,
  vocalPreset,
} from "./vocalPresets.ts";

test("mic detection: SM7B wins over generic USB/Shure, labels classify", () => {
  assert.equal(detectMicProfile("Shure SM7B USB Microphone"), "sm7b");
  assert.equal(detectMicProfile("Shure MV7 (SM7B mode)"), "sm7b");
  assert.equal(detectMicProfile("Shure SM58"), "sm58");
  assert.equal(detectMicProfile("Blue Yeti Stereo Microphone"), "blue-yeti");
  assert.equal(detectMicProfile("AirPods Pro"), "airpods");
  assert.equal(detectMicProfile("iPhone Microphone"), "iphone");
  assert.equal(detectMicProfile("Rode NT-USB"), "usb-condenser");
  assert.equal(detectMicProfile("HyperX QuadCast headset"), "headset");
  assert.equal(detectMicProfile(""), null);
  assert.equal(detectMicProfile(null), null);
  assert.equal(detectMicProfile("Built-in Microphone"), null);
});

test("manual mic profile beats auto detection; auto follows detection", () => {
  assert.equal(effectiveMicProfile("sm7b", null), "sm7b");
  assert.equal(effectiveMicProfile("sm7b", "airpods"), "sm7b");
  assert.equal(effectiveMicProfile("auto", "airpods"), "airpods");
  assert.equal(effectiveMicProfile("auto", null), null);
});

test("every preset is a full 10-band curve; grammy is the only locked one", () => {
  for (const p of VOCAL_PRESETS) assert.equal(p.gains.length, EQ_BANDS, p.id);
  const locked = VOCAL_PRESETS.filter((p) => p.requiresMic);
  assert.deepEqual(locked.map((p) => p.id), ["grammy-vocal"]);
  const grammy = vocalPreset("grammy-vocal");
  assert.equal(grammy.label, "Grammy Award Master");
  assert.equal(grammy.requiresMic, "sm7b");
  assert.ok(grammy.dynamics && grammy.gateDb !== undefined && grammy.deessDb !== undefined, "grammy carries EQ + comp + gate + de-ess");
});

test("SM7B gating: grammy locked without an SM7B, open with one", () => {
  const grammy = vocalPreset("grammy-vocal");
  assert.equal(canUseVocalPreset(grammy, "sm7b").ok, true);
  assert.equal(canUseVocalPreset(grammy, "sm58").ok, false);
  assert.equal(canUseVocalPreset(grammy, "airpods").ok, false);
  assert.equal(canUseVocalPreset(grammy, null).ok, false);
  assert.match(canUseVocalPreset(grammy, null).reason ?? "", /Shure SM7B only/);
  // non-locked presets never gate, whatever the mic
  for (const p of VOCAL_PRESETS) {
    if (!p.requiresMic) assert.equal(canUseVocalPreset(p, null).ok, true, p.id);
  }
  // a locked request resolves to Natural in the chain — never silently applied
  assert.equal(resolveActivePreset("grammy-vocal", "airpods").id, "natural");
  assert.equal(resolveActivePreset("grammy-vocal", "sm7b").id, "grammy-vocal");
  assert.equal(resolveActivePreset("sm58-live", null).id, "sm58-live");
});

test("the mic-specific presets Martin asked for all exist", () => {
  const ids = VOCAL_PRESETS.map((p) => p.id);
  for (const id of ["grammy-vocal", "sm58-live", "yeti-warm", "airpods-clear", "iphone-memo", "usb-bright", "headset-game"]) {
    assert.ok(ids.includes(id), id);
  }
});

test("chain resolution: preset dynamics win, preset EQ applies, routing order holds", () => {
  const spec = resolveVocalChain("podcast-warm", "grammy-vocal", "sm7b");
  assert.equal(spec.active, true);
  assert.equal(spec.preset.id, "grammy-vocal");
  assert.equal(spec.dynamics?.threshold, -19, "grammy dynamics beat the model's");
  assert.equal(spec.gateDb, -44);
  assert.equal(spec.deessDb, -3);
  const graph = describeVocalGraph(spec);
  assert.equal(graph[0], "source");
  assert.equal(graph[graph.length - 1], "destination");
  assert.ok(graph.indexOf("preset-eq") < graph.indexOf("gate"));
  assert.ok(graph.indexOf("gate") < graph.indexOf("dynamics"));

  const plain = resolveVocalChain("off", "natural", null);
  assert.equal(plain.active, false);
  assert.deepEqual(describeVocalGraph(plain), ["source", "destination"]);

  const arena = resolveVocalChain("arena-reverb", "natural", null);
  const g2 = describeVocalGraph(arena);
  assert.ok(g2.indexOf("echo") < g2.indexOf("reverb"));
  assert.equal(arena.dynamics?.threshold, -22, "model dynamics used when the preset has none");
});
