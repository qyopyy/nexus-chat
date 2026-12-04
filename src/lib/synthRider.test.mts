import test from "node:test";
import assert from "node:assert/strict";
import { PASS_PRICE, PREMIUM_PASS_PRICE, RIDER_BIKES, RIDER_MAPS, applyRiderGrant, buyBike, buyPass, buyPremiumPass, claimQuest, drinkElixir, finishRun, freshSave, hasPass, hasPremium, mapOpen, questDone } from "./synthRider.ts";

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

test("the garage includes the expanded bike catalog and a pass that unlocks the last maps", () => {
  assert.equal(RIDER_BIKES.length, 58);
  assert.equal(new Set(RIDER_BIKES.map((b) => b.id)).size, 58);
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

test("side quests, elixirs, and a staff grant add coins once", () => {
  const two = { ...freshSave(), runs: 2 };
  assert.equal(questDone(two, "starter"), true);
  const claimed = claimQuest(two, "starter");
  assert.equal(claimed?.coins, 80);
  assert.equal(claimQuest(claimed!, "starter"), null);
  const drunk = drinkElixir({ ...freshSave(), elixirs: 1 });
  assert.equal(drunk?.elixirs, 0);
  assert.equal(drunk?.xpBoost, 3);
  const doubled = finishRun(drunk!, night, stock, 10, rules);
  assert.equal(doubled.passXp, 20);
  assert.equal(doubled.xpBoost, 2);
  const premium = buyPremiumPass({ ...freshSave(), coins: PREMIUM_PASS_PRICE });
  assert.equal(hasPremium(premium!), true);
  assert.equal(hasPass(premium!), true);
  const granted = applyRiderGrant(freshSave(), {
    pass: true, verified: true, premium: true, grantCoins: 25, grantElixirs: 4, xpBoost: 1, motors: ["motor-1"], skins: ["comet"],
  });
  assert.equal(granted.coins, 25);
  assert.equal(granted.elixirs, 4);
  assert.ok(granted.engines.includes("motor-1"));
  assert.ok(granted.bikes.includes("comet"));
  const again = applyRiderGrant(granted, {
    pass: true, verified: true, premium: true, grantCoins: 25, grantElixirs: 4, xpBoost: 1, motors: ["motor-1"], skins: ["comet"],
  });
  assert.equal(again.coins, 25);
});

test("new free tracks branch from Chrome and premium grants include pass tracks", () => {
  const branch = RIDER_MAPS[10];
  assert.ok(mapOpen({ ...freshSave(), cleared: ["chrome"] }, branch));
  assert.equal(mapOpen(freshSave(), branch), false);
  assert.ok(mapOpen({ ...freshSave(), grantPremium: true, cleared: ["chrome"] }, RIDER_MAPS[8]));
  for (const map of RIDER_MAPS.slice(11)) {
    assert.ok(mapOpen({ ...freshSave(), cleared: [RIDER_MAPS[map.level-2].id] }, map));
  }
});

test("boost bundles stack, affect both XP totals, and survive a zero-score run", async () => {
  const { buyBoost, profileLevel } = await import("./synthRider.ts");
  assert.equal(buyBoost(freshSave()), null);
  const bought = buyBoost({ ...freshSave(), coins: 101, xpBoost: 1, profileXp: 140 })!;
  assert.equal(bought.coins, 1);
  assert.equal(finishRun(bought,night,stock,0,rules).xpBoost, 4);
  const result = finishRun(bought,night,stock,5,rules);
  assert.equal(result.xpBoost, 3);
  assert.equal(profileLevel(result.profileXp), 2);
  assert.equal(result.passXp, 10);
});

test("older profiles carry their earned XP into the new level and paint system", async () => {
  const { loadRider, profileLevel } = await import("./synthRider.ts");
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  try {
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
      getItem: () => JSON.stringify({ passXp: 325, coins: 75, bikes: ["comet"], bike: "comet", paint: "lava" }),
    } });
    const saved = loadRider("legacy");
    assert.equal(profileLevel(saved.profileXp), 3);
    assert.equal(saved.paint, "factory");
    assert.equal(saved.bike, "comet");
    assert.equal(saved.coins, 75);
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
