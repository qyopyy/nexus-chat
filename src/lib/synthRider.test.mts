import test from "node:test";
import assert from "node:assert/strict";
import { PASS_PRICE, RIDER_BIKES, RIDER_MAPS, buyBike, buyPass, finishRun, freshSave, hasPass, mapOpen } from "./synthRider.ts";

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

test("the garage has fifty extra bikes and a pass that unlocks the last maps", () => {
  assert.equal(RIDER_BIKES.length, 54);
  assert.equal(new Set(RIDER_BIKES.map((b) => b.id)).size, 54);
  assert.equal(RIDER_BIKES.filter((b) => b.pass).length, 10);
  const storm = RIDER_MAPS.find((m) => m.id === "storm");
  assert.ok(storm);
  const cleared = RIDER_MAPS.filter((m) => m.level < storm.level).map((m) => m.id);
  const ready = { ...freshSave(), cleared, coins: PASS_PRICE };
  assert.equal(mapOpen(ready, storm), false);
  const passBike = RIDER_BIKES.find((b) => b.pass);
  assert.ok(passBike);
  assert.equal(buyBike(ready, passBike), null);
  const bought = buyPass(ready);
  assert.equal(bought?.coins, 0);
  assert.equal(hasPass(bought!), true);
  assert.equal(mapOpen(bought!, storm), true);
  assert.ok(buyBike(bought!, passBike));
  const plain = finishRun(freshSave(), night, stock, 10, rules);
  const boosted = finishRun({ ...freshSave(), pass: true }, night, stock, 10, rules);
  assert.ok(boosted.coins > plain.coins);
});
