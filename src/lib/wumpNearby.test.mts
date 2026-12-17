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

test("only chargers and fuel can widen the radius", () => {
  assert.equal(nearbyRadius("coffee", 8000), 1200);
  assert.equal(nearbyRadius("charging", 5000), 5000);
  assert.equal(nearbyRadius("fuel", 99), 1200);
  assert.equal(nearbyRadius("fuel", 20000), 8000);
});

test("viewbox stays around the point", () => {
  const box = nearbyViewBox(47.5, 19.04, 1200).split(",").map(Number);
  assert.ok(box[0] < 19.04 && box[2] > 19.04);
  assert.ok(box[3] < 47.5 && box[1] > 47.5);
  assert.ok(box[1] - box[3] < 0.05);
});
