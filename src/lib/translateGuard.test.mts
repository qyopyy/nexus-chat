import assert from "node:assert/strict";
import test from "node:test";
import {
  TRANSLATE_COOLDOWNS_MS,
  TRANSLATE_FAIL_THRESHOLD,
  cooldownFor,
  emptyGuardState,
  guardFailure,
  guardRetry,
  guardSuccess,
  parseGuardState,
  translateDown,
  translateDownMessage,
} from "./translateGuard.ts";

const T0 = 1_800_000_000_000;

test("breaker stays closed below the failure threshold", () => {
  let s = emptyGuardState();
  for (let i = 0; i < TRANSLATE_FAIL_THRESHOLD - 1; i++) s = guardFailure(s, T0);
  assert.equal(translateDown(s, T0), false);
  assert.equal(s.downUntil, 0);
});

test("breaker opens at the threshold with the first cooldown", () => {
  let s = emptyGuardState();
  for (let i = 0; i < TRANSLATE_FAIL_THRESHOLD; i++) s = guardFailure(s, T0);
  assert.equal(translateDown(s, T0), true);
  assert.equal(s.downUntil, T0 + TRANSLATE_COOLDOWNS_MS[0]);
  assert.equal(translateDown(s, T0 + TRANSLATE_COOLDOWNS_MS[0] + 1), false);
});

test("cooldown grows per failed round and caps at the last step", () => {
  assert.equal(cooldownFor(TRANSLATE_FAIL_THRESHOLD), TRANSLATE_COOLDOWNS_MS[0]);
  assert.equal(cooldownFor(TRANSLATE_FAIL_THRESHOLD + 1), TRANSLATE_COOLDOWNS_MS[1]);
  assert.equal(cooldownFor(TRANSLATE_FAIL_THRESHOLD + 99), TRANSLATE_COOLDOWNS_MS[TRANSLATE_COOLDOWNS_MS.length - 1]);
});

test("a failure after the cooldown expires reopens with the next step", () => {
  let s = emptyGuardState();
  for (let i = 0; i < TRANSLATE_FAIL_THRESHOLD; i++) s = guardFailure(s, T0);
  const later = s.downUntil + 1000;
  s = guardFailure(s, later);
  assert.equal(s.downUntil, later + TRANSLATE_COOLDOWNS_MS[1]);
});

test("success and manual retry both clear the slate", () => {
  let s = emptyGuardState();
  for (let i = 0; i < TRANSLATE_FAIL_THRESHOLD + 2; i++) s = guardFailure(s, T0);
  assert.deepEqual(guardSuccess(s), { failures: 0, downUntil: 0 });
  assert.deepEqual(guardRetry(s), { failures: 0, downUntil: 0 });
});

test("stored state parses defensively", () => {
  assert.deepEqual(parseGuardState(null), { failures: 0, downUntil: 0 });
  assert.deepEqual(parseGuardState("junk"), { failures: 0, downUntil: 0 });
  assert.deepEqual(parseGuardState({ failures: -3, downUntil: -1 }), { failures: 0, downUntil: 0 });
  assert.deepEqual(parseGuardState({ failures: 3.9, downUntil: 123 }), { failures: 3, downUntil: 123 });
});

test("down message names the wait and the retry, only while down", () => {
  assert.equal(translateDownMessage(emptyGuardState(), T0), null);
  let s = emptyGuardState();
  for (let i = 0; i < TRANSLATE_FAIL_THRESHOLD; i++) s = guardFailure(s, T0);
  const msg = translateDownMessage(s, T0);
  assert.ok(msg && msg.includes("Retry"));
  assert.ok(msg && msg.includes("5 min"));
});
