import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_QUICK, insertPhrase, loadQuickReplies, nextQuickReplies } from "./quickReplies.ts";

test("quick replies fall back and stay short", () => {
  assert.deepEqual(loadQuickReplies(null), DEFAULT_QUICK);
  assert.deepEqual(loadQuickReplies("nope"), DEFAULT_QUICK);
  assert.deepEqual(loadQuickReplies(JSON.stringify(["  Hi  ", ""])), ["Hi"]);
});

test("saving a phrase moves it to the front and does not duplicate", () => {
  assert.deepEqual(nextQuickReplies(["Sounds good", "Later"], "sounds good"), ["sounds good", "Later"]);
  assert.equal(nextQuickReplies(["a", "b", "c", "d", "e", "f", "g", "h"], "new").length, 8);
});

test("insertPhrase appends without blowing the limit", () => {
  assert.equal(insertPhrase("", "On my way"), "On my way");
  assert.equal(insertPhrase("Hello", "there"), "Hello there");
  assert.equal(insertPhrase("abcdef", "zz", 6), "abcdef");
});
