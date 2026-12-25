import { test } from "node:test";
import assert from "node:assert/strict";
import { lockSessionValid, toggleLockedId, validPinFormat } from "./chatLock.ts";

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

test("auto-relock: session expiry honours the configured delay (1.95.0)", () => {
  const t0 = 1_700_000_000_000;
  // 0 minutes = session-only, never expires mid-session.
  assert.equal(lockSessionValid(null, 0, t0 + 999_999_999), true);
  assert.equal(lockSessionValid(t0, 0, t0 + 999_999_999), true);
  // With a delay set: valid inside the window, expired after it.
  assert.equal(lockSessionValid(t0, 5, t0 + 4 * 60_000), true);
  assert.equal(lockSessionValid(t0, 5, t0 + 5 * 60_000), false);
  assert.equal(lockSessionValid(t0, 1, t0 + 61_000), false);
  // A missing stamp counts as expired when a limit is set.
  assert.equal(lockSessionValid(null, 5, t0), false);
});
