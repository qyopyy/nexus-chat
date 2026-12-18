import assert from "node:assert/strict";
import test from "node:test";
import { formatWumpDistance, formatWumpSpeed, isWumpUnits } from "./wumpUnits.ts";

test("metric distance keeps metres and kilometres", () => {
  assert.equal(formatWumpDistance(842, "metric"), "842 m · 0.84 km");
  assert.equal(formatWumpDistance(2400, "metric"), "2,400 m · 2.40 km");
});

test("imperial distance uses feet and miles", () => {
  assert.equal(formatWumpDistance(1609, "imperial"), "5,279 ft · 1.00 mi");
});

test("speed follows the same unit choice", () => {
  assert.equal(formatWumpSpeed(10, "metric"), "36 km/h");
  assert.equal(formatWumpSpeed(10, "imperial"), "22 mph");
  assert.equal(formatWumpSpeed(0.2, "metric"), null);
});

test("only metric and imperial are valid units", () => {
  assert.equal(isWumpUnits("metric"), true);
  assert.equal(isWumpUnits("imperial"), true);
  assert.equal(isWumpUnits("yards"), false);
});
