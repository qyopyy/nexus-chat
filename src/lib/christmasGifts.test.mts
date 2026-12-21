import assert from "node:assert/strict";
import test from "node:test";
import {
  ALL_GIFTS,
  GIFT_LAST_DAY,
  canClaimDay,
  doorState,
  giftForDay,
  isGiftSerial,
  makeSerial,
  mergeGiftState,
  recordLocalClaim,
  rollAdminRarity,
  seasonToday,
  type LocalGiftState,
} from "./christmasGifts.ts";

test("every December door has a token and premium never exceeds a week", () => {
  assert.equal(ALL_GIFTS.length, GIFT_LAST_DAY);
  for (const g of ALL_GIFTS) {
    assert.ok(g.emoji.length > 0, `day ${g.day} has an emoji`);
    assert.ok(g.tokenName.length > 0);
    assert.ok(g.premiumDays >= 0 && g.premiumDays <= 7, `day ${g.day} premium ${g.premiumDays} within 0–7`);
  }
});

test("the big days are fixed: Dec 25 = 7 premium days + mythic, Dec 24 legendary, Dec 31 = 7 days", () => {
  const d25 = giftForDay(25, "anyone");
  assert.equal(d25.premiumDays, 7);
  assert.equal(d25.rarity, "mythic");
  assert.equal(giftForDay(24, "anyone").rarity, "legendary");
  assert.equal(giftForDay(31, "anyone").premiumDays, 7);
});

test("giftForDay is deterministic per user and varies between users", () => {
  assert.deepEqual(giftForDay(10, "user-a"), giftForDay(10, "user-a"));
  const seen = new Set(Array.from({ length: 12 }, (_, i) => giftForDay(10, `user-${i}`).emoji));
  assert.ok(seen.size > 1, "different users get different seeded tokens");
});

test("rarity escalates: early doors never roll epic+, late doors never roll common", () => {
  for (let i = 0; i < 20; i++) {
    const early = giftForDay(3, `u${i}`);
    assert.ok(early.rarity === "common" || early.rarity === "rare");
    const late = giftForDay(27, `u${i}`);
    assert.ok(late.rarity === "epic" || late.rarity === "legendary" || late.rarity === "mythic");
  }
});

test("serials are well-formed and unique per user/day/index", () => {
  const serials = new Set<string>();
  for (let day = 1; day <= 31; day++) {
    for (const u of ["alice", "bob"]) {
      const s = makeSerial(`${u}:calendar:${day}:0`);
      assert.ok(isGiftSerial(s), s);
      serials.add(s);
    }
  }
  assert.equal(serials.size, 62);
  assert.equal(makeSerial("alice:calendar:5:0"), makeSerial("alice:calendar:5:0"));
});

test("claim rules: only past/today unclaimed doors, catch-up allowed", () => {
  const claimed = new Set([1, 2]);
  assert.equal(canClaimDay(3, 5, claimed), true); // missed day still claimable
  assert.equal(canClaimDay(5, 5, claimed), true); // today
  assert.equal(canClaimDay(6, 5, claimed), false); // future locked
  assert.equal(canClaimDay(1, 5, claimed), false); // already claimed
  assert.equal(doorState(5, 5, claimed), "today");
  assert.equal(doorState(4, 5, claimed), "missed");
  assert.equal(doorState(9, 5, claimed), "locked");
  assert.equal(doorState(2, 5, claimed), "claimed");
});

test("seasonToday maps the calendar", () => {
  assert.equal(seasonToday(new Date(2026, 10, 30)), 0);
  assert.equal(seasonToday(new Date(2026, 11, 1)), 1);
  assert.equal(seasonToday(new Date(2026, 11, 25)), 25);
  assert.equal(seasonToday(new Date(2027, 0, 2)), 32);
});

test("recordLocalClaim mints a token once per day and merges server-first", () => {
  const empty: LocalGiftState = { claims: [], tokens: [] };
  const reward = giftForDay(5, "alice");
  const once = recordLocalClaim(empty, reward, "alice");
  assert.equal(once.claims.length, 1);
  assert.equal(once.tokens.length, 1);
  assert.ok(isGiftSerial(once.tokens[0]!.serial));
  const twice = recordLocalClaim(once, reward, "alice");
  assert.equal(twice.claims.length, 1, "second claim of the same day is a no-op");
  const merged = mergeGiftState(once, { claims: [{ day: 6, premiumDays: 0, claimedAt: "x" }], tokens: [] });
  assert.equal(merged.claims.length, 2);
});

test("admin rarity roll never goes below the picked floor", () => {
  for (let i = 0; i < 50; i++) {
    const r = rollAdminRarity("epic", () => i / 50);
    assert.ok(r === "epic" || r === "legendary" || r === "mythic");
  }
  assert.equal(rollAdminRarity("mythic", () => 0.99), "mythic");
});
