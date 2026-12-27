import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePrimerSeen, primerRecord, shouldShowPushPrimer } from "./pushPrimer.ts";

const base = { permission: "default", primerSeen: false, signedIn: true, notificationsMuted: false };

test("primer shows exactly in the cold-ask case", () => {
  assert.equal(shouldShowPushPrimer(base), true);
});

test("primer never shows once answered, signed out, muted or decided", () => {
  assert.equal(shouldShowPushPrimer({ ...base, primerSeen: true }), false);
  assert.equal(shouldShowPushPrimer({ ...base, signedIn: false }), false);
  assert.equal(shouldShowPushPrimer({ ...base, notificationsMuted: true }), false);
  assert.equal(shouldShowPushPrimer({ ...base, permission: "granted" }), false);
  assert.equal(shouldShowPushPrimer({ ...base, permission: "denied" }), false);
  assert.equal(shouldShowPushPrimer({ ...base, permission: "ios-install" }), false);
});

test("stored record round-trips and junk reads as unseen", () => {
  assert.equal(parsePrimerSeen(primerRecord("later", 123)), true);
  assert.equal(parsePrimerSeen(null), false);
  assert.equal(parsePrimerSeen("not json"), false);
  assert.equal(parsePrimerSeen("{}"), false);
});
