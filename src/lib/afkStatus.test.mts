import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_AFK, DEFAULT_AFK_MESSAGE, decideAfk, parseAfk, sanitizeAfk } from "./afkStatus.ts";

const MIN = 60_000;

test("sanitize clamps minutes and defaults the message", () => {
  assert.equal(sanitizeAfk({ minutes: 1 }).minutes, 3);
  assert.equal(sanitizeAfk({ minutes: 999 }).minutes, 60);
  assert.equal(sanitizeAfk({ minutes: 15 }).minutes, 15);
  assert.equal(sanitizeAfk({ message: "  " }).message, DEFAULT_AFK_MESSAGE);
  assert.equal(sanitizeAfk({ message: "brb" }).message, "brb");
  assert.deepEqual(sanitizeAfk(null), DEFAULT_AFK);
  assert.deepEqual(parseAfk("{bad"), DEFAULT_AFK);
  assert.deepEqual(parseAfk(null), DEFAULT_AFK);
});

test("enter after the idle threshold, not before", () => {
  const s = sanitizeAfk({ enabled: true, minutes: 10 });
  assert.equal(decideAfk(s, 0, 9 * MIN, false), null);
  assert.equal(decideAfk(s, 0, 10 * MIN, false), "enter");
  assert.equal(decideAfk(s, 0, 60 * MIN, true), "enter"); // hidden still accrues idle
});

test("disabled never enters", () => {
  const s = sanitizeAfk({ enabled: false, minutes: 3 });
  assert.equal(decideAfk(s, 0, 999 * MIN, false), null);
});

test("exit on fresh activity while AFK, not while still idle", () => {
  const s = sanitizeAfk({ enabled: true, minutes: 10, afk: true });
  // last activity long ago (pre-AFK) → still away
  assert.equal(decideAfk(s, 0, 60 * MIN, false), null);
  // activity 1 minute ago → back
  assert.equal(decideAfk(s, 59 * MIN, 60 * MIN, false), "exit");
  // hidden tab doesn't count as returning
  assert.equal(decideAfk(s, 59 * MIN, 60 * MIN, true), null);
});

test("turning the feature off while AFK exits (restores status)", () => {
  const s = sanitizeAfk({ enabled: false, minutes: 10, afk: true });
  assert.equal(decideAfk(s, 0, 60 * MIN, false), "exit");
});
