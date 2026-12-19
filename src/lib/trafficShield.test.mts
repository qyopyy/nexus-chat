import assert from "node:assert/strict";
import test from "node:test";
import { shieldIsOn } from "./trafficShield.ts";

test("a shield with no timer stays on until an admin stops it", () => {
  assert.equal(shieldIsOn(true, null, 1_000), true);
  assert.equal(shieldIsOn(false, null, 1_000), false);
});

test("a timed shield turns off after its end", () => {
  assert.equal(shieldIsOn(true, "2026-12-18T21:00:00.000Z", Date.parse("2026-12-18T20:00:00.000Z")), true);
  assert.equal(shieldIsOn(true, "2026-12-18T21:00:00.000Z", Date.parse("2026-12-18T21:00:00.000Z")), false);
});
