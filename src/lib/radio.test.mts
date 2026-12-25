import { test } from "node:test";
import assert from "node:assert/strict";
import { isRadioAudioFile, validateRadioFile, radioSleepDeadline, radioSleepRemaining } from "./radioCore.ts";

/**
 * Radio upload validation (1.93.0). The upload path itself needs a live
 * Supabase session, but the gate every file passes through is pure:
 * these pin the accept rules (phones send audio in disguise — M4A as
 * video/mp4, WAV with no type) and the size/empty rules, plus the
 * sleep-timer deadline math.
 */

const GB = 1024 * 1024 * 1024;

test("radio accepts normal audio files", () => {
  assert.equal(isRadioAudioFile({ name: "song.mp3", type: "audio/mpeg" }), true);
  assert.equal(isRadioAudioFile({ name: "take.wav", type: "audio/wav" }), true);
  assert.equal(isRadioAudioFile({ name: "demo.m4a", type: "audio/mp4" }), true);
  assert.equal(isRadioAudioFile({ name: "mix.flac", type: "audio/flac" }), true);
});

test("radio accepts phone-disguised audio (video/mp4, empty type, octet-stream)", () => {
  assert.equal(isRadioAudioFile({ name: "voice.m4a", type: "video/mp4" }), true);
  assert.equal(isRadioAudioFile({ name: "song.mp3", type: "" }), true);
  assert.equal(isRadioAudioFile({ name: "song.wav", type: "application/octet-stream" }), true);
  assert.equal(isRadioAudioFile({ name: "recording", type: "" }), true); // extensionless from a recorder
});

test("radio rejects non-audio", () => {
  assert.equal(isRadioAudioFile({ name: "photo.jpg", type: "image/jpeg" }), false);
  assert.equal(isRadioAudioFile({ name: "clip.mov", type: "video/quicktime" }), true); // accepted: often an audio take on iOS
  assert.equal(isRadioAudioFile({ name: "notes.txt", type: "text/plain" }), false);
  assert.equal(isRadioAudioFile({ name: "archive.zip", type: "application/zip" }), false);
});

test("validateRadioFile: size and emptiness rules with honest reasons", () => {
  assert.deepEqual(validateRadioFile({ name: "song.mp3", type: "audio/mpeg", size: 5_000_000 }), { ok: true });
  const empty = validateRadioFile({ name: "song.mp3", type: "audio/mpeg", size: 0 });
  assert.equal(empty.ok, false);
  const big = validateRadioFile({ name: "set.wav", type: "audio/wav", size: GB + 1 });
  assert.equal(big.ok, false);
  if (!big.ok) assert.match(big.reason, /1 GB/);
  const wrong = validateRadioFile({ name: "doc.pdf", type: "application/pdf", size: 1000 });
  assert.equal(wrong.ok, false);
});

test("radio sleep timer: deadline + remaining math", () => {
  const now = 1_700_000_000_000;
  assert.equal(radioSleepDeadline(now, 30), now + 30 * 60_000);
  assert.equal(radioSleepDeadline(now, 0), null);
  assert.equal(radioSleepDeadline(now, -5), null);
  assert.equal(radioSleepRemaining(now + 90_000, now), 90);
  assert.equal(radioSleepRemaining(now - 5_000, now), 0);
  assert.equal(radioSleepRemaining(null, now), 0);
});
