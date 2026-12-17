import assert from "node:assert/strict";
import test from "node:test";
import { distanceLabel, hangoutGroup, hangoutTitle, knownBatteryPct, selfPinCaption, walkMinutes } from "./wumpEdge.ts";

test("known battery hides missing and zero", () => {
  assert.equal(knownBatteryPct(null), null);
  assert.equal(knownBatteryPct(undefined), null);
  assert.equal(knownBatteryPct(0), null);
  assert.equal(knownBatteryPct(Number.NaN), null);
  assert.equal(knownBatteryPct(101), null);
  assert.equal(knownBatteryPct(42.2), 42);
  assert.equal(knownBatteryPct(1), 1);
});

test("self pin uses one caption", () => {
  assert.equal(selfPinCaption("Mátyás utca"), "Mátyás utca");
  assert.equal(selfPinCaption("  "), "You");
  assert.equal(selfPinCaption(null), "You");
  assert.equal(selfPinCaption("A very long street name that should not wrap into two pills"), "A very long street name tha…");
});

test("hangout groups people who are actually close", () => {
  const me = { lat: 47.497, lng: 19.04 };
  const near = { id: "a", name: "Ada", lat: 47.4974, lng: 19.0404 };
  const far = { id: "b", name: "Bo", lat: 47.6, lng: 19.2 };
  const together = hangoutGroup(me, [near, far], 150);
  assert.deepEqual(together.map((p) => p.id), ["a"]);
  assert.equal(hangoutTitle(together), "Ada is nearby");
  const pair = hangoutGroup(null, [
    { id: "a", name: "Ada", lat: 47.5, lng: 19.04 },
    { id: "b", name: "Bo", lat: 47.5004, lng: 19.0403 },
    { id: "c", name: "Cy", lat: 48.2, lng: 20 },
  ], 150);
  assert.deepEqual(pair.map((p) => p.id), ["a", "b"]);
  assert.equal(hangoutTitle(pair), "Hanging out · Ada, Bo");
});

test("nearby distance shows metres and kilometres", () => {
  assert.equal(distanceLabel(842), "842 m · 0.84 km");
  assert.equal(distanceLabel(2400), "2,400 m · 2.40 km");
  assert.equal(distanceLabel(null), null);
});

test("walk estimate stays empty without a distance", () => {
  assert.equal(walkMinutes(null), null);
  assert.equal(walkMinutes(800), 10);
});
