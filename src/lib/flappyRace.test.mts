import assert from "node:assert/strict";
import test from "node:test";
import { gustGravity, passScore, pipeShift, raceLabel, racePhysics, raceRules } from "./flappyRace.ts";

test("host race rules clamp the target and pick night, wide, and float physics", () => {
  const rules = raceRules({ night: 1, wide: true, floaty: false, target: 99 });
  assert.deepEqual(rules, { night: true, wide: true, floaty: false, gust: false, sway: false, target: 30 });
  assert.equal(racePhysics(rules).opening, 156);
  assert.equal(racePhysics(raceRules({ floaty: true })).gravity, 560);
  assert.equal(racePhysics(raceRules({})).speed, 170);
  assert.equal(raceLabel(raceRules({ night: true, target: 10 })), "Night · To 10");
  assert.equal(raceLabel(raceRules({})), "Until you crash");
});

test("gusts, sway, and a centered pass stay the same for every racer", () => {
  const rules = raceRules({ gust: true, sway: true, floaty: true });
  assert.equal(gustGravity(rules, 0), 560 + 160);
  assert.equal(gustGravity(rules, 3), 560 - 140);
  assert.equal(pipeShift(rules, 40, 7), pipeShift(rules, 40, 7));
  assert.equal(pipeShift(raceRules({}), 40, 7), 0);
  assert.equal(passScore(140, 80, 120), 2);
  assert.equal(passScore(20, 80, 120), 1);
  assert.equal(raceLabel(rules), "Float · Gusts · Sway · Until you crash");
});
