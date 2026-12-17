import assert from "node:assert/strict";
import test from "node:test";
import { WALKER_EMPTY, applyWalk, buyOutfit, rankForXp } from "./wumpWalker.ts";

test("walking pace earns xp and a slow step does not", () => {
  const start = { ...WALKER_EMPTY, last: { lat: 47.497, lng: 19.04, at: 0 } };
  const walk = applyWalk(start, { lat: 47.49725, lng: 19.04, at: 20_000 });
  assert.ok(walk.xp > 0);
  assert.equal(walk.state.xp, walk.xp);
  const drive = applyWalk(start, { lat: 47.51, lng: 19.04, at: 20_000 });
  assert.equal(drive.xp, 0);
});

test("a big xp total reaches a Nexus rank and pays the bonus once", () => {
  assert.equal(rankForXp(0).name, "Scout");
  const almost = { ...WALKER_EMPTY, xp: 490, last: { lat: 47.497, lng: 19.04, at: 0 } };
  const step = applyWalk(almost, { lat: 47.4982, lng: 19.04, at: 80_000 });
  assert.equal(step.rankUp?.name, "Walker");
  assert.ok(step.coins >= 40);
  const again = applyWalk(step.state, { lat: 47.4984, lng: 19.04, at: 100_000 });
  assert.equal(again.rankUp, null);
});

test("coins buy an outfit once", () => {
  const rich = { ...WALKER_EMPTY, coins: 40 };
  const bought = buyOutfit(rich, "cyan");
  assert.equal(bought.ok, true);
  assert.equal(bought.state.coins, 0);
  assert.equal(buyOutfit(bought.state, "cyan").state.coins, 0);
  assert.equal(buyOutfit(WALKER_EMPTY, "gold").ok, false);
});
