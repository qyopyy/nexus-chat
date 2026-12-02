import test from "node:test";
import assert from "node:assert/strict";
import { AFK_MS, CHARACTERS, PASS_FREE_LEVELS, PASS_PRICE, WEAPONS, afkDue, applyGrant, buyPremium, claimPassLevel, claimQuest, cleanAdmin, craftPlanks, creatorCodeOk, dailyDeals, dayKey, emptyAccount, inRadius, mineBlock, noteMatch, passLevelOf, playBlock, purchase, skinUnlocked, strike, tunedAbility, upgradeWeapon } from "./rules.ts";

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
  assert.equal(creatorCodeOk("qyopy"), true);
  assert.equal(creatorCodeOk("no"), false);
  const ember = CHARACTERS.find((c) => c.id === "ember")!;
  assert.equal(purchase(emptyAccount(), "character", "ember"), null);
  const rich = purchase({ ...emptyAccount(), money: ember.cost }, "character", "ember");
  assert.equal(rich?.character, "ember");
  assert.equal(rich?.money, 0);
  const granted = applyGrant(emptyAccount(), { level: 40, money: 100, unlockAll: true });
  assert.equal(granted.level, 40);
  assert.equal(granted.unlockedWeapons.length, 50);
  assert.equal(granted.unlockedCharacters.length, 50);
  assert.equal(CHARACTERS.length, 50);
  assert.equal(new Set(CHARACTERS.map((c) => c.id)).size, 50);
  assert.equal(WEAPONS.length, 50);
  assert.equal(new Set(WEAPONS.map((c) => c.id)).size, 50);
  assert.equal(dailyDeals(10).length, 3);
  assert.equal(dailyDeals(10)[0].cost < 180 + 90 || dailyDeals(10)[0].cost > 0, true);
  assert.equal(afkDue(0, AFK_MS - 1), false);
  assert.equal(afkDue(0, AFK_MS), true);
  assert.equal(playBlock({ ...emptyAccount(), timeoutUntil: new Date(Date.now() + 60_000).toISOString() }), "You are timed out of matchmaking.");
  assert.equal(playBlock({ ...emptyAccount(), banned: true, bannedUntil: null }), "This account is banned from Riftforge.");
  assert.equal(cleanAdmin({ damage: 99, startOre: -4 }).damage, 4);
  assert.equal(cleanAdmin({ damage: 99, startOre: -4 }).startOre, 0);
});

test("quests pay money and elixir, and premium opens 30 more pass ranks", () => {
  assert.equal(dayKey(Date.UTC(2026, 11, 2, 12)), "2026-12-02");
  let account = noteMatch(emptyAccount(), { win: true, hard: true });
  assert.equal(claimQuest(emptyAccount(), "d-play"), null);
  const daily = claimQuest(account, "d-play");
  assert.equal(daily?.money, 290);
  assert.equal(claimQuest(daily!, "d-play"), null);
  assert.equal(claimQuest(account, "m-win"), null);
  const main = claimQuest(account, "m-first");
  assert.equal(main?.money, 350);
  assert.equal(claimQuest(main!, "m-win")?.elixir, 40);
  assert.equal(passLevelOf(emptyAccount()), 1);
  assert.equal(passLevelOf({ ...emptyAccount(), passXp: 100 }), 2);
  assert.equal(passLevelOf({ ...emptyAccount(), passXp: 8000 }), PASS_FREE_LEVELS);
  assert.equal(passLevelOf({ ...emptyAccount(), passXp: 8000, passPremium: true }), 80);
  assert.equal(buyPremium(emptyAccount()), null);
  const premium = buyPremium({ ...emptyAccount(), money: PASS_PRICE });
  assert.equal(premium?.passPremium, true);
  assert.equal(premium?.money, 0);
  assert.equal(premium?.unlockedCharacters.length, 3);
  assert.equal(premium?.unlockedWeapons.length, 3);
  const opened = { ...emptyAccount(), passXp: 8000, passPremium: true };
  assert.equal(claimPassLevel(opened, 51), null);
  let cursor = opened;
  for (let level = 1; level <= PASS_FREE_LEVELS; level += 1) {
    const next = claimPassLevel(cursor, level);
    assert.ok(next);
    cursor = next!;
  }
  assert.ok(claimPassLevel(cursor, 51));
  const upgraded = upgradeWeapon({ ...emptyAccount(), elixir: 80 });
  assert.equal(upgraded?.weaponRanks.arc, 1);
  assert.equal(upgraded?.elixir, 0);
  assert.equal(CHARACTERS.length, 50);
  assert.equal(WEAPONS.length, 50);
});
