import { test } from "node:test";
import assert from "node:assert/strict";
import {
  WUMP_PIN_FRESH_MS,
  dismissGatePrompt,
  isPublishGateError,
  resetGatePrompts,
  shouldShowGatePrompt,
  wumpAccess,
  wumpGateAllows,
  type WumpGateInput,
} from "./wumpGate.ts";

const NOW = 1_800_000_000_000;

const base: WumpGateInput = {
  hasDeviceFix: false,
  permission: "granted",
  publishedPinAt: null,
  liveOn: false,
  quietHours: false,
  audienceOk: true,
  now: NOW,
};

test("published once satisfies the gate after a reload (server pin still fresh)", () => {
  // After a reload liveOn is false until the heartbeat restarts, but the pin
  // bump_publish wrote is still inside its 20-minute window.
  const a = wumpAccess({ ...base, publishedPinAt: NOW - 5 * 60_000 });
  assert.equal(a.level, "full");
  assert.equal(a.reason, "published");
  assert.equal(wumpGateAllows("social", a), true);
});

test("live heartbeat counts as full with the live reason", () => {
  const a = wumpAccess({ ...base, publishedPinAt: NOW - 60_000, liveOn: true, hasDeviceFix: true });
  assert.deepEqual(a, { level: "full", reason: "live" });
});

test("an expired pin no longer counts as published (the old loop's trigger)", () => {
  const stale = wumpAccess({ ...base, publishedPinAt: NOW - WUMP_PIN_FRESH_MS - 1 });
  assert.deepEqual(stale, { level: "needs-publish", reason: "pin-expired" });
  // …but with a device fix the user still gets device-only features, not a block.
  const withFix = wumpAccess({ ...base, publishedPinAt: NOW - WUMP_PIN_FRESH_MS - 1, hasDeviceFix: true });
  assert.deepEqual(withFix, { level: "device-only", reason: "pin-expired" });
  // An explicit server expires_at wins over the default window.
  const explicit = wumpAccess({
    ...base,
    publishedPinAt: NOW - 60_000,
    pinExpiresAt: NOW - 1,
  });
  assert.equal(explicit.reason, "pin-expired");
});

test("device-only features pass with a plain geolocation fix and no publish", () => {
  const a = wumpAccess({ ...base, hasDeviceFix: true });
  assert.deepEqual(a, { level: "device-only", reason: "device-fix" });
  assert.equal(wumpGateAllows("device", a), true); // directions, nearby stops, walk time
  assert.equal(wumpGateAllows("social", a), false); // friends visibility still needs publish
});

test("quiet hours are blocked as quiet hours, never masquerading as unpublished", () => {
  const a = wumpAccess({ ...base, quietHours: true, publishedPinAt: NOW - 60_000, liveOn: true, hasDeviceFix: true });
  assert.deepEqual(a, { level: "blocked", reason: "quiet-hours" });
  assert.notEqual(a.reason, "not-published");
});

test("audience/precision mismatch: sharing off (or ghost) never reads as published", () => {
  // Publish wrote a pin, then the user turned sharing off / went ghost: the
  // gate must not resurrect visibility from the lingering pin.
  const off = wumpAccess({ ...base, audienceOk: false, publishedPinAt: NOW - 60_000, liveOn: true, hasDeviceFix: true });
  assert.deepEqual(off, { level: "device-only", reason: "sharing-off" });
  assert.equal(wumpGateAllows("social", off), false);
  assert.equal(wumpGateAllows("device", off), true);
  const offNoFix = wumpAccess({ ...base, audienceOk: false, publishedPinAt: NOW - 60_000 });
  assert.deepEqual(offNoFix, { level: "blocked", reason: "sharing-off" });
});

test("denied permission blocks everything, even with a published pin", () => {
  const a = wumpAccess({ ...base, permission: "denied", publishedPinAt: NOW - 60_000, hasDeviceFix: true });
  assert.deepEqual(a, { level: "blocked", reason: "permission-denied" });
});

test("no fix and no publish asks for publish (or a first fix)", () => {
  assert.deepEqual(wumpAccess({ ...base }), { level: "needs-publish", reason: "not-published" });
  assert.deepEqual(wumpAccess({ ...base, permission: "prompt" }), { level: "needs-publish", reason: "no-fix" });
});

test("publish-gate error detection matches the bump_nearby exception only", () => {
  assert.equal(isPublishGateError("publish your location first"), true);
  assert.equal(isPublishGateError("Publish Your Location First"), true);
  assert.equal(isPublishGateError("network request failed"), false);
  assert.equal(isPublishGateError(null), false);
  assert.equal(isPublishGateError(undefined), false);
});

test("gate prompts show once per session per feature", () => {
  resetGatePrompts();
  assert.equal(shouldShowGatePrompt("directions"), true);
  dismissGatePrompt("directions");
  assert.equal(shouldShowGatePrompt("directions"), false);
  assert.equal(shouldShowGatePrompt("nearby"), true); // per-feature, not global
  dismissGatePrompt("nearby");
  assert.equal(shouldShowGatePrompt("nearby"), false);
  resetGatePrompts();
  assert.equal(shouldShowGatePrompt("directions"), true);
});
