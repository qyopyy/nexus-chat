import test from "node:test";
import assert from "node:assert/strict";
import { RIDER_ENGINES, buyEngine, claimMotor, engineById, flipRate, landingOk, leavesWire } from "./riderEngine.ts";

test("fifty new motors sit after the original six", () => {
  assert.equal(RIDER_ENGINES.length, 56);
  assert.equal(new Set(RIDER_ENGINES.map((engine) => engine.id)).size, 56);
  assert.equal(RIDER_ENGINES.filter((engine) => engine.gate === "pass").length, 10);
  assert.equal(RIDER_ENGINES.filter((engine) => engine.gate === "premium").length, 10);
  const passMotor = RIDER_ENGINES.find((engine) => engine.gate === "pass");
  const premiumMotor = RIDER_ENGINES.find((engine) => engine.gate === "premium");
  assert.ok(passMotor && premiumMotor);
  const owned = { engines: ["pulse"], engine: "pulse" };
  assert.equal(buyEngine({ coins: 999999, ...owned }, passMotor), null);
  assert.equal(claimMotor(owned, passMotor, false, false), null);
  assert.ok(claimMotor(owned, passMotor, true, false)?.engines.includes(passMotor.id));
  assert.equal(claimMotor(owned, premiumMotor, true, false), null);
  assert.ok(claimMotor(owned, premiumMotor, false, true)?.engines.includes(premiumMotor.id));
});

test("a wider grip forgives a steeper landing", () => {
  assert.ok(RIDER_ENGINES.length >= 6);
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
