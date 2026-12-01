import test from "node:test";
import assert from "node:assert/strict";
import { applePlaceUrl, fixAge, fixLine, isBudKind } from "./locateDesk.ts";

test("a fix keeps six decimals and the accuracy", () => {
  assert.equal(fixLine(47.4979123, 19.0402364, 8.2), "47.497912, 19.040236 · ±8 m");
  assert.equal(fixLine(47.5, 19, null), "47.500000, 19.000000");
  assert.equal(fixLine(91, 0, 1), null);
});

test("Apple Maps gets the same coordinates", () => {
  const url = applePlaceUrl(47.5, 19.04, "AirPods");
  assert.equal(url.startsWith("https://maps.apple.com/?ll=47.500000,19.040000&q="), true);
  assert.equal(decodeURIComponent(url.split("q=")[1]), "AirPods");
});

test("age and bud kinds", () => {
  const now = Date.parse("2026-12-01T12:00:30Z");
  assert.equal(fixAge("2026-12-01T12:00:20Z", now), "Just now");
  assert.equal(fixAge("2026-12-01T11:00:00Z", now), "1 h ago");
  assert.equal(fixAge(null, now), "No fix yet");
  assert.equal(isBudKind("airpods"), true);
  assert.equal(isBudKind("phone"), false);
});
