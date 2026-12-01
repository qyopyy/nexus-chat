import assert from "node:assert/strict";
import test from "node:test";
import { raceLabel, racePhysics, raceRules } from "./flappyRace.ts";

test("host race rules clamp the target and pick night, wide, and float physics", () => {
  const rules = raceRules({ night: 1, wide: true, floaty: false, target: 99 });
  assert.deepEqual(rules, { night: true, wide: true, floaty: false, target: 30 });
  assert.equal(racePhysics(rules).opening, 156);
  assert.equal(racePhysics(raceRules({ floaty: true })).gravity, 560);
  assert.equal(racePhysics(raceRules({})).speed, 170);
  assert.equal(raceLabel(raceRules({ night: true, target: 10 })), "Night · To 10");
  assert.equal(raceLabel(raceRules({})), "Until you crash");
});
