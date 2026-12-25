import { test } from "node:test";
import assert from "node:assert/strict";
import { toggleLockedId, validPinFormat } from "./chatLock.ts";

test("chat lock PIN format: 4–6 digits only", () => {
  assert.equal(validPinFormat("1234"), true);
  assert.equal(validPinFormat("123456"), true);
  assert.equal(validPinFormat("123"), false);
  assert.equal(validPinFormat("1234567"), false);
  assert.equal(validPinFormat("12a4"), false);
  assert.equal(validPinFormat(""), false);
});

test("chat lock: locked-id toggle adds newest first, removes on second toggle", () => {
  assert.deepEqual(toggleLockedId([], "a"), ["a"]);
  assert.deepEqual(toggleLockedId(["a"], "b"), ["b", "a"]);
  assert.deepEqual(toggleLockedId(["b", "a"], "a"), ["b"]);
  assert.deepEqual(toggleLockedId(["b", "a"], "b"), ["a"]);
});
