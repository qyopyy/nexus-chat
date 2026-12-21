import { test } from "node:test";
import assert from "node:assert/strict";
import { ACETATE_WAV_MAX_BYTES, acetateUploadGate, isWavFile, wavNeedsParts, wavPartsPlan } from "./acetateUpload.ts";

const MB = 1024 * 1024;

test("wav detection by name and mime", () => {
  assert.ok(isWavFile("master.WAV"));
  assert.ok(isWavFile("x.bin", "audio/x-wav"));
  assert.ok(!isWavFile("song.mp3", "audio/mpeg"));
});

test("gate: WAV up to 100 MB passes, over fails with the limit in the message", () => {
  assert.equal(acetateUploadGate({ name: "a.wav", size: ACETATE_WAV_MAX_BYTES }), null);
  const msg = acetateUploadGate({ name: "a.wav", size: ACETATE_WAV_MAX_BYTES + 1 });
  assert.match(msg!, /100 MB/);
  assert.equal(acetateUploadGate({ name: "a.mp3", size: 200 * MB }), null); // other formats keep the fit path
  assert.match(acetateUploadGate({ name: "a.wav", size: 0 })!, /empty/);
});

test("parts plan: only WAVs over the 50 MB object cap split", () => {
  assert.equal(wavNeedsParts({ name: "a.wav", size: 49 * MB }), false);
  assert.equal(wavNeedsParts({ name: "a.wav", size: 60 * MB }), true);
  assert.equal(wavNeedsParts({ name: "a.flac", size: 60 * MB }), false);
  const plan = wavPartsPlan("u/audio/x.wav", 60 * MB);
  assert.equal(plan.manifest, true);
  assert.equal(plan.filePath, "u/audio/x.wav.parts.json");
  assert.ok(plan.parts.length >= 2);
  assert.equal(plan.parts[0].start, 0);
  assert.equal(plan.parts[plan.parts.length - 1].end, 60 * MB);
});
