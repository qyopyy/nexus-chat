import assert from "node:assert/strict";
import test from "node:test";
import { findBlockedWord, findBlockedWordInFields, termsAccepted, TERMS_VERSION } from "./contentFilter.ts";

const words = ["badword", "evil phrase", "spam"];

test("finds a whole blocked word, case-insensitively", () => {
  assert.equal(findBlockedWord("you are a BADWORD ok", words), "badword");
  assert.equal(findBlockedWord("Badword!", words), "badword");
  assert.equal(findBlockedWord("(badword)", words), "badword");
});

test("mirrors the server: substrings of longer words do not match", () => {
  assert.equal(findBlockedWord("badwords everywhere", words), null);
  assert.equal(findBlockedWord("xbadword", words), null);
  assert.equal(findBlockedWord("spammer", words), null);
  assert.equal(findBlockedWord("a spammer", words), null);
});

test("multi-word entries match as phrases", () => {
  assert.equal(findBlockedWord("an evil phrase indeed", words), "evil phrase");
  assert.equal(findBlockedWord("evil  phrase", words), null);
});

test("clean text, empty text and tiny entries pass", () => {
  assert.equal(findBlockedWord("hello friends", words), null);
  assert.equal(findBlockedWord("", words), null);
  assert.equal(findBlockedWord(null, words), null);
  assert.equal(findBlockedWord(undefined, words), null);
  assert.equal(findBlockedWord("a", ["a"]), null); // <2 chars ignored, like the server list
  assert.equal(findBlockedWord("anything", []), null);
});

test("field scan reports which field hit", () => {
  const hit = findBlockedWordInFields(
    [
      { field: "Display name", text: "Cool Person" },
      { field: "Bio", text: "i love spam bots" },
    ],
    words,
  );
  assert.deepEqual(hit, { field: "Bio", word: "spam" });
  assert.equal(findBlockedWordInFields([{ field: "Bio", text: "clean" }], words), null);
});

test("terms acceptance requires the current version and a timestamp", () => {
  assert.equal(termsAccepted({ terms_acceptance: { version: TERMS_VERSION, at: "2026-12-22T00:00:00Z" } }), true);
  assert.equal(termsAccepted({ terms_acceptance: { version: "2020-01-01", at: "2026-12-22T00:00:00Z" } }), false);
  assert.equal(termsAccepted({ terms_acceptance: { version: TERMS_VERSION } }), false);
  assert.equal(termsAccepted({}), false);
  assert.equal(termsAccepted(null), false);
  assert.equal(termsAccepted(undefined), false);
});
