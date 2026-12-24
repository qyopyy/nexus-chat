import assert from "node:assert/strict";
import test from "node:test";
import { categoryOf, nearbyRadius, nearbyViewBox } from "./wumpNearby.ts";

test("category words are nearby searches, place names are not", () => {
  assert.equal(categoryOf("Coffee"), "coffee");
  assert.equal(categoryOf("kávé"), "coffee");
  assert.equal(categoryOf("coffee near me"), "coffee");
  assert.equal(categoryOf("étterem"), "food");
  assert.equal(categoryOf("wi-fi"), "wifi");
  assert.equal(categoryOf("Ráckeve"), null);
  assert.equal(categoryOf("Food Forest"), null);
  assert.equal(categoryOf(""), null);
});

test("any category can widen the radius now; chargers and fuel keep their floor", () => {
  assert.equal(nearbyRadius("coffee", 8000), 8000);
  assert.equal(nearbyRadius("coffee", 15000), 15000);
  assert.equal(nearbyRadius("coffee", 99999), 15000);
  assert.equal(nearbyRadius("coffee", 100), 400);
  assert.equal(nearbyRadius("charging", 5000), 5000);
  assert.equal(nearbyRadius("fuel", 99), 1200);
  assert.equal(nearbyRadius("fuel", 20000), 15000);
  // No request (or a junk one) always means the 1.2 km starting radius.
  assert.equal(nearbyRadius("coffee", null), 1200);
  assert.equal(nearbyRadius("coffee", 0), 1200);
  assert.equal(nearbyRadius("coffee", Number.NaN), 1200);
});

test("viewbox stays around the point", () => {
  const box = nearbyViewBox(47.5, 19.04, 1200).split(",").map(Number);
  assert.ok(box[0] < 19.04 && box[2] > 19.04);
  assert.ok(box[3] < 47.5 && box[1] > 47.5);
  assert.ok(box[1] - box[3] < 0.05);
});
