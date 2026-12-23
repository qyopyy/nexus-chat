import assert from "node:assert/strict";
import test from "node:test";
import { cleanStem, emptyPack, packFileName, packManifest, packStats, validatePack, type SampleEntry } from "./samplePack.ts";

const entry = (over: Partial<SampleEntry> = {}): SampleEntry => ({
  id: "e1",
  name: "Dark Piano Loop.wav",
  kind: "Loop",
  key: "F# min",
  bpm: 140,
  sizeBytes: 2_000_000,
  durationSec: 8,
  ...over,
});

test("cleanStem strips extension and unsafe characters", () => {
  assert.equal(cleanStem("My Cool Sample!.wav"), "My_Cool_Sample");
  assert.equal(cleanStem(""), "sample");
});

test("packFileName is numbered and carries key + BPM", () => {
  const pack = { ...emptyPack(), producer: "Martin" };
  assert.equal(packFileName(pack, entry(), 0), "01_Martin_Dark_Piano_Loop_Loop_F#min_140BPM.wav");
});

test("validatePack flags loops without any BPM", () => {
  const pack = { ...emptyPack(), title: "Pack", bpm: 0 };
  pack.entries = [entry({ bpm: 0 })];
  assert.ok(validatePack(pack).some((i) => i.includes("no BPM")));
});

test("manifest + stats count files and bytes", () => {
  const pack = { ...emptyPack(), title: "Pack", producer: "M" };
  pack.entries = [entry(), entry({ id: "e2", name: "Kick.wav", kind: "Drum", bpm: 0, key: "" })];
  const stats = packStats(pack);
  assert.equal(stats.files, 2);
  assert.equal(stats.bytes, 4_000_000);
  const m = packManifest(pack) as { format: string; files: unknown[] };
  assert.equal(m.format, "nexus-sample-pack/1");
  assert.equal(m.files.length, 2);
});
