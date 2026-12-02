import test from "node:test";
import assert from "node:assert/strict";
import { blocked, levelOf, makeCity, nearTile } from "./city.ts";

test("the city has a house, a garage, and solid water", () => {
  const city = makeCity();
  assert.equal(city.includes("house"), true);
  assert.equal(city.includes("garage"), true);
  assert.equal(blocked(city, 0.2, 0.2), true);
  assert.equal(blocked(city, 16.5, 18.5), false);
  assert.equal(nearTile(city, 20.2, 17.2, "house"), true);
  assert.equal(levelOf(0), 1);
  assert.equal(levelOf(80), 2);
});
