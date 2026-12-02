import test from "node:test";
import assert from "node:assert/strict";
import { cleanAdmin, craftPlanks, inRadius, mineBlock, skinUnlocked, strike, tunedAbility } from "./rules.ts";

test("abilities scale with the admin tune and shields soak damage", () => {
  const bolt = tunedAbility("q", cleanAdmin({ damage: 2, cooldown: 0.5 }));
  assert.equal(bolt.damage, 52);
  assert.equal(bolt.cd, 1.6);
  const hit = strike(100, 30, bolt.damage, false);
  assert.equal(hit.shield, 0);
  assert.equal(hit.hp, 78);
  assert.equal(strike(10, 0, 50, true).hp, 10);
  assert.equal(inRadius(0, 0, 3, 4, 5), true);
  assert.equal(inRadius(0, 0, 3, 4, 4), false);
});

test("mining and crafting spend the right materials", () => {
  assert.deepEqual(mineBlock("ore", 2), { left: "air", ore: 1, wood: 0 });
  assert.equal(mineBlock("stone", 1).left, "stone");
  assert.deepEqual(craftPlanks(3), { wood: 1, planks: 2 });
  assert.equal(craftPlanks(1), null);
});

test("skins stay locked unless earned or an admin opens them", () => {
  assert.equal(skinUnlocked("ember", [], cleanAdmin(null)), false);
  assert.equal(skinUnlocked("ember", ["ember"], cleanAdmin(null)), true);
  assert.equal(skinUnlocked("void", [], cleanAdmin({ allSkins: true })), true);
  assert.equal(cleanAdmin({ damage: 99, startOre: -4 }).damage, 4);
  assert.equal(cleanAdmin({ damage: 99, startOre: -4 }).startOre, 0);
});
