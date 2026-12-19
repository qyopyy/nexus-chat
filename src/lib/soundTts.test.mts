import assert from "node:assert/strict";
import test from "node:test";
import { TTS_PRESETS, cleanTts } from "./soundTts.ts";

test("TTS lines collapse space and stay within the pad limit", () => {
  assert.equal(cleanTts("  Hello   there  "), "Hello there");
  assert.equal(cleanTts("x".repeat(400)).length, 280);
  assert.equal(cleanTts("   "), "");
});

test("the sound pad ships more than a handful of spoken lines", () => {
  assert.ok(TTS_PRESETS.length >= 10);
  assert.equal(new Set(TTS_PRESETS.map((row) => row.id)).size, TTS_PRESETS.length);
  assert.ok(TTS_PRESETS.every((row) => row.text.length > 0 && row.text.length <= 280));
});
