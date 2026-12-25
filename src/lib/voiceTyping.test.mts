import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isVoiceLangPref,
  mergeDictation,
  otherVoiceLang,
  resolveVoiceLang,
  speechRecognitionSupported,
  voiceErrorIsFatal,
  voiceErrorMessage,
  voiceLangShort,
} from "./voiceTyping.ts";

test("resolveVoiceLang: explicit prefs win; auto follows a Hungarian locale only", () => {
  assert.equal(resolveVoiceLang("en", "hu-HU"), "en-US");
  assert.equal(resolveVoiceLang("hu", "en-US"), "hu-HU");
  assert.equal(resolveVoiceLang("auto", "hu-HU"), "hu-HU");
  assert.equal(resolveVoiceLang("auto", "hu"), "hu-HU");
  assert.equal(resolveVoiceLang("auto", "en-US"), "en-US");
  assert.equal(resolveVoiceLang("auto", "de-DE"), "en-US");
  assert.equal(resolveVoiceLang("auto", null), "en-US");
  assert.equal(resolveVoiceLang("auto", undefined), "en-US");
  assert.ok(isVoiceLangPref("auto") && isVoiceLangPref("en") && isVoiceLangPref("hu"));
  assert.ok(!isVoiceLangPref("de"));
});

test("voice lang helpers: short labels and the quick-switch other side", () => {
  assert.equal(voiceLangShort("hu-HU"), "HU");
  assert.equal(voiceLangShort("en-US"), "EN");
  assert.equal(otherVoiceLang("hu-HU"), "en-US");
  assert.equal(otherVoiceLang("en-US"), "hu-HU");
});

test("speechRecognitionSupported: either constructor counts, junk doesn't", () => {
  assert.equal(speechRecognitionSupported({ SpeechRecognition: class {} }), true);
  assert.equal(speechRecognitionSupported({ webkitSpeechRecognition: class {} }), true);
  assert.equal(speechRecognitionSupported({}), false);
  assert.equal(speechRecognitionSupported({ SpeechRecognition: "nope" }), false);
  assert.equal(speechRecognitionSupported(null), false);
  assert.equal(speechRecognitionSupported(undefined), false);
  assert.equal(speechRecognitionSupported("window"), false);
});

test("mergeDictation: empty draft, append, and mid-text caret insertion with clean spacing", () => {
  // Empty draft: words land as-is, caret after them.
  assert.deepEqual(mergeDictation("", 0, "hello world"), { text: "hello world", caret: 11 });
  // Append after existing text: exactly one separating space.
  assert.deepEqual(mergeDictation("hello", 5, "world"), { text: "hello world", caret: 11 });
  assert.deepEqual(mergeDictation("hello ", 6, "world"), { text: "hello world", caret: 11 });
  // Mid-text: spaces on both sides where needed, caret after the insert + trailing separator.
  assert.deepEqual(mergeDictation("hello world", 5, "big"), { text: "hello big world", caret: 9 });
  assert.deepEqual(mergeDictation("helloworld", 5, "big"), { text: "hello big world", caret: 10 });
  // At the very start, before existing text.
  assert.deepEqual(mergeDictation("world", 0, "hello"), { text: "hello world", caret: 6 });
});

test("mergeDictation: whitespace in the result collapses; empty results change nothing", () => {
  assert.deepEqual(mergeDictation("hi", 2, "  there   friend "), { text: "hi there friend", caret: 15 });
  assert.deepEqual(mergeDictation("hi", 2, "   "), { text: "hi", caret: 2 });
  assert.deepEqual(mergeDictation("hi", 2, ""), { text: "hi", caret: 2 });
  // Out-of-range carets are clamped, never crash.
  assert.deepEqual(mergeDictation("hi", 99, "yo"), { text: "hi yo", caret: 5 });
  assert.deepEqual(mergeDictation("hi", -3, "yo"), { text: "yo hi", caret: 3 });
});

test("voiceErrorMessage: real reasons per code, silence for a deliberate stop", () => {
  assert.equal(voiceErrorMessage("aborted"), null);
  assert.match(voiceErrorMessage("not-allowed") ?? "", /blocked/i);
  assert.match(voiceErrorMessage("service-not-allowed") ?? "", /blocked/i);
  assert.match(voiceErrorMessage("audio-capture") ?? "", /No microphone/i);
  assert.match(voiceErrorMessage("no-speech") ?? "", /no speech/i);
  assert.match(voiceErrorMessage("network") ?? "", /network/i);
  assert.match(voiceErrorMessage("language-not-supported") ?? "", /isn't supported/i);
  assert.match(voiceErrorMessage("weird-code") ?? "", /weird-code/);
  assert.ok(voiceErrorIsFatal("not-allowed"));
  assert.ok(voiceErrorIsFatal("audio-capture"));
  assert.ok(!voiceErrorIsFatal("no-speech"));
  assert.ok(!voiceErrorIsFatal("aborted"));
});
