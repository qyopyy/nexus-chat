import test from "node:test";
import assert from "node:assert/strict";
import { ageText, arPhoto, awardBadges, buy, canPlay, carePlan, claim, cleanName, cleanPet, dayKey, ensureQuests, feed, HOUR, levelInfo, moodOf, nap, newPet, nightHoursBetween, petIt, play, questsFor, say, stageOf, tick, touch, train, wash, wear, wellbeing, xpForLevel } from "./petCore.ts";

const T0 = new Date(2026, 2, 10, 12, 0, 0).getTime();
const fresh = () => newPet("cat", "Mochi", { fur: "#d9a066" }, null, T0);

test("levels grow and never go backwards", () => {
  assert.equal(levelInfo(0).level, 1);
  assert.equal(levelInfo(xpForLevel(1)).level, 2);
  assert.equal(levelInfo(xpForLevel(1) + xpForLevel(2) - 1).level, 2);
  let last = 0;
  for (let xp = 0; xp < 5000; xp += 37) {
    const l = levelInfo(xp).level;
    assert.ok(l >= last);
    last = l;
  }
  assert.equal(stageOf(1), "Baby");
  assert.equal(stageOf(12), "Grown-up");
  assert.equal(levelInfo(1e9).level, 99);
});
test("needs fade with time, are capped, and nap restores energy", () => {
  const s = fresh();
  const t = tick(s, T0 + 4 * HOUR);
  assert.ok(t.needs.hunger < s.needs.hunger - 15 && t.needs.hunger > 40);
  const gone = tick(s, T0 + 30 * 24 * HOUR);
  assert.ok(gone.needs.hunger === 0 && gone.needs.happy >= 0);
  const hours72 = tick(s, T0 + 72 * HOUR);
  assert.deepEqual(gone.needs, hours72.needs);
  const tired = { ...s, needs: { ...s.needs, energy: 20 } };
  const r = nap(tired, T0, 2);
  assert.ok(r.ok);
  const after = tick(r.state, T0 + 2 * HOUR);
  assert.ok(after.needs.energy > 45, String(after.needs.energy));
  assert.equal(nap(fresh(), T0).ok, false); // not tired
});
test("mood follows the worst need", () => {
  const s = fresh();
  assert.equal(moodOf({ ...s, needs: { hunger: 10, happy: 90, energy: 90, clean: 90 } }, T0), "hungry");
  assert.equal(moodOf({ ...s, needs: { hunger: 90, happy: 90, energy: 90, clean: 10 } }, T0), "dirty");
  assert.equal(moodOf({ ...s, needs: { hunger: 90, happy: 10, energy: 90, clean: 90 } }, T0), "sad");
  assert.equal(moodOf({ ...s, needs: { hunger: 100, happy: 100, energy: 100, clean: 100 } }, T0), "excited");
  assert.equal(moodOf({ ...s, napUntil: T0 + HOUR }, T0), "sleeping");
  assert.ok(say("hungry", 3).length > 3);
});
test("feeding: costs, limits, xp, quests", () => {
  let s = ensureQuests({ ...fresh(), needs: { hunger: 30, happy: 50, energy: 80, clean: 80 } }, T0);
  const r = feed(s, "kibble", T0);
  assert.ok(r.ok);
  assert.equal(r.state.needs.hunger, 55);
  assert.equal(r.state.xp, 2);
  assert.equal(r.state.counts.fed, 1);
  assert.equal(r.state.streak.count, 1);
  assert.equal(feed({ ...s, coins: 1 }, "feast", T0).ok, false);
  assert.equal(feed({ ...s, needs: { ...s.needs, hunger: 95 } }, "kibble", T0).ok, false);
  const t = feed(r.state, "treat", T0);
  assert.equal(t.state.coins, 10 - 5);
});
test("petting gives xp only every 20 s but always cheers up", () => {
  const s = { ...fresh(), needs: { hunger: 80, happy: 40, energy: 80, clean: 80 } };
  const a = petIt(s, T0);
  const b = petIt(a.state, T0 + 5_000);
  assert.equal(a.state.xp, 2);
  assert.equal(b.state.xp, 2);
  assert.ok(b.state.needs.happy > a.state.needs.happy);
  assert.equal(petIt(a.state, T0 + 25_000).state.xp, 4);
});
test("play: reward scales and is capped; tired pets cannot play", () => {
  const s = fresh();
  const r = play(s, 12, T0);
  assert.equal(r.xp, 16);
  assert.equal(r.coins, 4);
  assert.equal(r.state.counts.bestGame, 12);
  assert.equal(play(s, 9999, T0).xp, 64);
  assert.equal(canPlay({ ...s, needs: { ...s.needs, energy: 10 } }, T0), false);
});
test("wash and photo", () => {
  const s = { ...fresh(), needs: { hunger: 80, happy: 50, energy: 80, clean: 30 } };
  assert.equal(wash(s, T0).state.needs.clean, 100);
  assert.equal(wash(fresh(), T0).ok, false);
  const a1 = arPhoto(s, T0);
  assert.equal(a1.state.counts.ar, 1);
  assert.equal(a1.xp, 8);
  const a2 = arPhoto(a1.state, T0 + 10_000);
  assert.equal(a2.xp, 0); // no farming
  assert.equal(a2.state.counts.ar, 2);
  assert.equal(arPhoto(a2.state, T0 + 70_000).xp, 8);
});
test("streak: next day counts, gap resets, 7th day pays a bonus", () => {
  let s = fresh();
  s = touch(s, T0);
  assert.equal(s.streak.count, 1);
  assert.equal(touch(s, T0 + HOUR).streak.count, 1);
  s = touch(s, T0 + 24 * HOUR);
  assert.equal(s.streak.count, 2);
  assert.equal(touch(s, T0 + 5 * 24 * HOUR).streak.count, 1);
  let w = { ...fresh(), streak: { count: 6, day: dayKey(T0 - 24 * HOUR) }, coins: 0 };
  w = touch(w, T0);
  assert.equal(w.streak.count, 7);
  assert.equal(w.coins, 15);
});
test("quests: three different kinds, stable per day, claim pays once", () => {
  const q = questsFor("2026-03-10", "x");
  assert.equal(q.length, 3);
  assert.equal(new Set(q.map((x) => x.kind)).size, 3);
  assert.deepEqual(q, questsFor("2026-03-10", "x"));
  let s = ensureQuests(fresh(), T0);
  const first = s.quests.items[0];
  assert.equal(claim(s, first.id).ok, false);
  s = { ...s, quests: { ...s.quests, items: s.quests.items.map((x) => (x.id === first.id ? { ...x, progress: x.goal } : x)) } };
  const c = claim(s, first.id);
  assert.ok(c.ok);
  assert.equal(c.state.xp, first.xp);
  assert.equal(claim(c.state, first.id).ok, false);
  assert.notEqual(ensureQuests({ ...s, quests: { day: "2026-03-09", items: s.quests.items } }, T0).quests.day, "2026-03-09");
});
test("shop: buy, slots swap, wear toggles", () => {
  let s = { ...fresh(), coins: 200 };
  let r = buy(s, "crown");
  assert.ok(r.ok);
  assert.equal(r.state.coins, 120);
  r = buy(r.state, "party"); // same slot: replaces the crown on the head
  assert.deepEqual(r.state.worn, ["party"]);
  assert.equal(buy(r.state, "party").ok, false);
  assert.equal(buy({ ...s, coins: 1 }, "bow").ok, false);
  const w = wear(r.state, "crown", true);
  assert.deepEqual(w.worn, ["crown"]);
  assert.deepEqual(wear(w, "crown", false).worn, []);
  assert.deepEqual(wear(fresh(), "bow", true).worn, []); // not owned
});
test("badges are awarded once", () => {
  let s = { ...fresh(), counts: { ...fresh().counts, fed: 1 } };
  const a = awardBadges(s, T0);
  assert.deepEqual(a.fresh.map((b) => b.id), ["first-meal"]);
  assert.equal(awardBadges(a.state, T0).fresh.length, 0);
  assert.ok(awardBadges(fresh(), T0 + 8 * 24 * HOUR).fresh.some((b) => b.id === "week-old"));
});
test("storage is cleaned", () => {
  assert.equal(cleanPet(null), null);
  assert.equal(cleanPet({ v: 2 }), null);
  const p = cleanPet({ v: 1, species: "dog", name: "<b>Rex</b>", xp: -5, coins: "lots", needs: { hunger: 500 }, owned: ["crown", "rocket"], worn: ["crown", "bow"], badges: ["first-meal", "hax"], photo: "javascript:alert(1)", look: { fur: "red" } }, T0);
  assert.ok(p);
  assert.equal(p!.species, "dog");
  assert.equal(p!.name, "bRex/b");
  assert.equal(p!.xp, 0);
  assert.equal(p!.needs.hunger, 100);
  assert.deepEqual(p!.owned, ["crown"]);
  assert.deepEqual(p!.worn, ["crown"]);
  assert.deepEqual(p!.badges, ["first-meal"]);
  assert.equal(p!.photo, null);
  assert.match(p!.look.fur, /^#[0-9a-f]{6}$/i);
  assert.equal(cleanName("   ", "dog"), "Buddy");
  assert.equal(ageText(fresh(), T0), "born today");
  assert.equal(ageText(fresh(), T0 + 20 * 24 * HOUR), "2 weeks old");
  assert.equal(p!.bond, 12);
});
test("night rest is gentler, and tricks need trust", () => {
  const s = fresh();
  const afternoon = tick(s, T0 + 4 * HOUR);
  const nightStart = new Date(2026, 2, 10, 22, 0, 0).getTime();
  const overnight = tick({ ...s, last: nightStart }, nightStart + 4 * HOUR);
  assert.equal(nightHoursBetween(T0, T0 + 4 * HOUR), 0);
  assert.ok(overnight.needs.energy > afternoon.needs.energy, `${overnight.needs.energy} vs ${afternoon.needs.energy}`);
  assert.ok(wellbeing(s.needs) > 70);
  assert.equal(carePlan({ ...s, needs: { hunger: 10, happy: 90, energy: 90, clean: 90 } }, T0).key, "hunger");
  assert.equal(train(s, "spin", T0).ok, false);
  const sat = train({ ...s, bond: 50 }, "sit", T0);
  assert.equal(sat.ok, true);
  assert.equal(sat.state.tricks.sit, 1);
  assert.equal(train(sat.state, "sit", T0).state.tricks.sit, 2);
});
