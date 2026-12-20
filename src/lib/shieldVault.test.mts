import assert from "node:assert/strict";
import test from "node:test";
import { SHIELD_OBJECT_MAX, isVaultManifestPath, parseVaultManifest, planVaultUpload, vaultManifest, vaultObjectPaths } from "./shieldVault.ts";

test("originals that fit in one object stay a single vault file", () => {
  const plan = planVaultUpload("user/work/original.wav", 48_974_848);
  assert.equal(plan.manifest, false);
  assert.equal(plan.filePath, "user/work/original.wav");
  assert.deepEqual(plan.parts, [{ path: "user/work/original.wav", start: 0, end: 48_974_848 }]);
});

test("a 61.7 MB Shield original is split under the storage object cap", () => {
  const size = 61_677_974;
  const plan = planVaultUpload("user/work/original.wav", size);
  assert.equal(plan.manifest, true);
  assert.equal(plan.filePath, "user/work/original.wav.parts.json");
  assert.equal(plan.parts.length, 2);
  assert.ok(plan.parts.every((p) => p.end - p.start <= SHIELD_OBJECT_MAX));
  assert.equal(plan.parts[0].start, 0);
  assert.equal(plan.parts.at(-1)?.end, size);
  assert.equal(
    plan.parts.reduce((n, p) => n + (p.end - p.start), 0),
    size,
  );
});

test("manifest paths expand to every stored part", () => {
  const man = vaultManifest(61_677_974, "audio/wav", ["user/work/original.wav.part000", "user/work/original.wav.part001"]);
  assert.equal(isVaultManifestPath("user/work/original.wav.parts.json"), true);
  assert.deepEqual(parseVaultManifest(man), man);
  assert.deepEqual(vaultObjectPaths("user/work/original.wav.parts.json", man), [...man.parts, "user/work/original.wav.parts.json"]);
  assert.deepEqual(vaultObjectPaths("user/work/original.wav"), ["user/work/original.wav"]);
});
