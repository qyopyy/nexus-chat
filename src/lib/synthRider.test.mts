import test from "node:test";
import assert from "node:assert/strict";
import { RIDER_BIKES, RIDER_MAPS, buyBike, finishRun, freshSave, mapOpen } from "./synthRider.ts";

const stock = RIDER_BIKES[0];
const comet = RIDER_BIKES[1];
const night = RIDER_MAPS[0];
const sunset = RIDER_MAPS[1];
const rules = { coinMultiplier: 1, featured: "night" };

test("level 1 is open and the next map waits for a clear", () => {
  const save = freshSave();
  assert.equal(mapOpen(save, night), true);
  assert.equal(mapOpen(save, sunset), false);
  assert.equal(mapOpen({ ...save, cleared: ["night"] }, sunset), true);
});

test("buying a bike spends coins and a short run does not unlock the map", () => {
  const wallet = { ...freshSave(), coins: 200 };
  const bought = buyBike(wallet, comet);
  assert.equal(bought?.coins, 0);
  assert.ok(bought?.bikes.includes("comet"));
  assert.equal(buyBike(freshSave(), comet), null);
  const done = finishRun(freshSave(), night, stock, 5, rules);
  assert.equal(done.coins, 5);
  assert.deepEqual(done.cleared, []);
  const cleared = finishRun(freshSave(), night, stock, 20, rules);
  assert.equal(cleared.cleared.includes("night"), true);
  assert.ok(cleared.coins > 20);
});
