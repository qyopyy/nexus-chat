import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EQ_BANDS,
  EQ_PRESETS,
  activeDynamics,
  clampGain,
  effectiveGains,
  effectiveProfile,
  eqPreset,
  headphoneProfile,
  migrateEq5,
  normalizeGains,
  spatialImpulse,
  spatialImpulseSpec,
  suggestHeadphoneProfile,
  NORMALIZE_DYNAMICS,
} from "./audioEq.ts";

test("gains are clamped to ±12 and normalized to 10 bands", () => {
  assert.equal(clampGain(99), 12);
  assert.equal(clampGain(-99), -12);
  assert.equal(clampGain(Number.NaN), 0);
  const g = normalizeGains([1, 2]);
  assert.equal(g.length, EQ_BANDS);
  assert.deepEqual(g.slice(0, 3), [1, 2, 0]);
});

test("every preset has a full 10-band curve; grammy carries mastering dynamics", () => {
  for (const p of EQ_PRESETS) assert.equal(p.gains.length, EQ_BANDS, p.id);
  const grammy = eqPreset("grammy");
  assert.equal(grammy.label, "Grammy Award Master");
  assert.ok(grammy.dynamics);
  assert.ok(grammy.dynamics!.ratio >= 2 && grammy.dynamics!.ratio <= 4);
  assert.ok(grammy.dynamics!.makeupDb > 0);
  assert.equal(eqPreset("nope").id, "flat");
});

test("dynamics: preset glue wins, normalization is the fallback, otherwise bypass", () => {
  assert.equal(activeDynamics("grammy", false)?.threshold, -18);
  assert.deepEqual(activeDynamics("flat", true), NORMALIZE_DYNAMICS);
  assert.equal(activeDynamics("flat", false), null);
});

test("5-band prefs migrate onto the 10-band curve by log-frequency interpolation", () => {
  const flat = migrateEq5([0, 0, 0, 0, 0]);
  assert.deepEqual(flat, new Array(10).fill(0));
  const bass = migrateEq5([6, 3, 0, 0, 0]);
  assert.equal(bass.length, 10);
  assert.equal(bass[0], 6); // below 80 Hz keeps the shelf value
  assert.ok(bass[2] > 3 && bass[2] < 6); // 125 Hz interpolates between the 80 and 250 anchors
  assert.equal(bass[3], 3); // 250 Hz is an anchor
  assert.ok(bass[4] < bass[3]); // falls toward the 1k anchor
  assert.equal(bass[9], 0); // above 12k keeps the top value
});

test("headphone suggestion: AirPods by name, bluetooth generic, wired headset", () => {
  assert.equal(suggestHeadphoneProfile([{ kind: "bluetooth", label: "AirPods Pro" }]), "airpods-pro");
  assert.equal(suggestHeadphoneProfile([{ kind: "bluetooth", label: "WH-1000XM5" }]), "bluetooth");
  assert.equal(suggestHeadphoneProfile([{ kind: "headset", label: "Wired headset" }]), "wired");
  assert.equal(suggestHeadphoneProfile([{ kind: "builtin", label: "iPhone Microphone" }]), null);
  assert.equal(suggestHeadphoneProfile([]), null);
});

test("effective profile: explicit choice wins; auto follows the suggestion", () => {
  assert.equal(effectiveProfile("speaker", "airpods-pro").id, "speaker");
  assert.equal(effectiveProfile("auto", "airpods-pro").id, "airpods-pro");
  assert.equal(effectiveProfile("auto", null).id, "bluetooth");
  assert.equal(headphoneProfile("bogus").id, "bluetooth");
});

test("effective gains add profile offsets and clamp", () => {
  const flat = new Array(10).fill(0);
  const out = effectiveGains(flat, headphoneProfile("speaker"));
  assert.equal(out[0], -4); // sub cut for small speakers
  assert.equal(out[2], 2);
  const hot = effectiveGains(new Array(10).fill(12), headphoneProfile("bluetooth"));
  assert.ok(hot.every((g) => g <= 12));
});

test("spatial impulse decays and matches the spec length", () => {
  const spec = spatialImpulseSpec();
  assert.ok(spec.wet > 0 && spec.wet < 0.5);
  const { left, right } = spatialImpulse(1000, () => 0.75);
  assert.equal(left.length, Math.floor(1000 * spec.durationSec));
  assert.equal(right.length, left.length);
  assert.ok(Math.abs(left[left.length - 1]) < Math.abs(left[0]));
});
