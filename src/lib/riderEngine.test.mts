import test from "node:test";
import assert from "node:assert/strict";
import { RIDER_ENGINES, buyEngine, engineById, flipRate, landingOk, leavesWire } from "./riderEngine.ts";

test("six engines and a wider grip forgives a steeper landing", () => {
  assert.equal(RIDER_ENGINES.length, 6);
  assert.equal(engineById("nope").id, "pulse");
  assert.equal(landingOk(0.4, 0, 0.9), true);
  assert.equal(landingOk(1.2, 0, 0.9), false);
  assert.equal(landingOk(1.2, 0, 1.25), true);
});

test("hold speeds a drop into a backflip, and a climb stays on the wire", () => {
  assert.equal(leavesWire(12, 500), true);
  assert.equal(leavesWire(-12, 800), false);
  assert.equal(leavesWire(12, 200), false);
  assert.ok(flipRate(true, 4, 0, 0.5) < 0);
  const eased = flipRate(false, 4, -4, 0.2);
  assert.ok(eased > -4 && eased < 0);
});

test("buying an engine spends coins and a second buy does nothing", () => {
  const bought = buyEngine({ coins: 400, engines: ["pulse"], engine: "pulse" }, RIDER_ENGINES[1]);
  assert.equal(bought?.coins, 0);
  assert.ok(bought?.engines.includes("torque"));
  assert.equal(buyEngine({ coins: 10, engines: ["pulse"], engine: "pulse" }, RIDER_ENGINES[1]), null);
});
