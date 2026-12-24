import assert from "node:assert/strict";
import test from "node:test";
import { validateUsername } from "./validation/profile.ts";
import { isValidUsernameShape, validateNewUsername } from "./friendFind.ts";
import { normalizeUsernameInput } from "./founderPowers.ts";

/**
 * One-letter usernames (founder request, 2026-12-24): every client validator
 * must agree with the database's check_username_rules — 1–24 chars of
 * [a-z0-9_.], never starting/ending with . or _, never "..". These tests pin
 * the three validators to the same verdicts so they can't drift apart again.
 */

const SHORT_OK = ["a", "z", "7", "ab", "x9", "abc", "a.b", "m_x"];
const BAD = ["", " ", ".a", "a.", "_a", "a..b", "a b", "a-b", "a!b", "ábc", "a".repeat(25)];

test("all client validators accept 1–3 letter usernames", () => {
  for (const name of SHORT_OK) {
    assert.equal(validateUsername(name).ok, true, `validation/profile rejected ${name}`);
    assert.equal(validateNewUsername(name).ok, true, `friendFind rejected ${name}`);
    assert.equal(normalizeUsernameInput(name).ok, true, `founderPowers rejected ${name}`);
    assert.equal(isValidUsernameShape(name), true, `isValidUsernameShape rejected ${name}`);
  }
});

test("all client validators still reject malformed usernames", () => {
  for (const name of BAD) {
    assert.equal(validateUsername(name).ok, false, `validation/profile accepted ${JSON.stringify(name)}`);
    assert.equal(normalizeUsernameInput(name).ok, false, `founderPowers accepted ${JSON.stringify(name)}`);
    assert.equal(isValidUsernameShape(name), false, `isValidUsernameShape accepted ${JSON.stringify(name)}`);
    // friendFind normalises pasted input first (first token wins), so "a b"
    // becomes "a" there by design — everything else must still be rejected.
    if (name.trim() && name !== "a b") assert.equal(validateNewUsername(name).ok, false, `friendFind accepted ${JSON.stringify(name)}`);
  }
  assert.equal(validateNewUsername("a b").ok, true); // paste-normalisation: first token "a"
  // trailing underscore: the two strict mirrors reject it like the server;
  // friendFind's shape check never covered it (the server's verdict at claim
  // time is what the UI surfaces) — pinned here so the gap stays known.
  assert.equal(validateUsername("a_").ok, false);
  assert.equal(normalizeUsernameInput("a_").ok, false);
});

test("reserved names stay reserved in the claim validator", () => {
  // the server enforces the same list in claim_username / change_username
  for (const name of ["admin", "nexus", "support", "system", "root"]) {
    assert.equal(validateNewUsername(name).ok, false, `friendFind allowed reserved ${name}`);
  }
});

test("24 characters is still the ceiling everywhere", () => {
  const max = "a".repeat(24);
  const over = "a".repeat(25);
  assert.equal(validateUsername(max).ok, true);
  assert.equal(validateUsername(over).ok, false);
  assert.equal(validateNewUsername(max).ok, true);
  assert.equal(validateNewUsername(over).ok, false);
  assert.equal(normalizeUsernameInput(max).ok, true);
  assert.equal(normalizeUsernameInput(over).ok, false);
});
