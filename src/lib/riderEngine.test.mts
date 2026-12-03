import test from "node:test";
import assert from "node:assert/strict";
import { RIDER_ENGINES, buyEngine, engineById, landingOk } from "./riderEngine.ts";

test("six engines and a wider grip forgives a steeper landing", () => {
  assert.equal(RIDER_ENGINES.length, 6);
  assert.equal(engineById("nope").id, "pulse");
  assert.equal(landingOk(0.4, 0, 0.9), true);
  assert.equal(landingOk(1.2, 0, 0.9), false);
  assert.equal(landingOk(1.2, 0, 1.25), true);
});

test("buying an engine spends coins and a second buy does nothing", () => {
  const bought = buyEngine({ coins: 400, engines: ["pulse"], engine: "pulse" }, RIDER_ENGINES[1]);
  assert.equal(bought?.coins, 0);
  assert.ok(bought?.engines.includes("torque"));
  assert.equal(buyEngine({ coins: 10, engines: ["pulse"], engine: "pulse" }, RIDER_ENGINES[1]), null);
});
