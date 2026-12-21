import assert from "node:assert/strict";
import test from "node:test";
import {
  ADVENT_FINALE,
  CARD_THEMES,
  SNOWBALL_DURATION_MS,
  adventDoorState,
  cardFilename,
  createSnowballGame,
  drawSecretSanta,
  parseAdventOpenedDays,
  parseWishlist,
  santaSummaryText,
  snowballScore,
  sortWishlist,
  throwSnowball,
  wishlistShareText,
  wishlistStats,
  wrapCardText,
  type SantaPerson,
  type WishItem,
} from "./nightlyChristmas.ts";

const six: SantaPerson[] = ["a", "b", "c", "d", "e", "f"].map((id) => ({ id, name: id.toUpperCase() }));

test("secret santa draw is a derangement for 6 people", () => {
  const draw = drawSecretSanta(six, 42);
  assert.ok(draw);
  assert.equal(draw.length, 6);
  const receivers = new Set(draw.map((p) => p.receiverId));
  assert.equal(receivers.size, 6);
  for (const p of draw) assert.notEqual(p.giverId, p.receiverId);
});

test("secret santa respects exclusions", () => {
  const people: SantaPerson[] = [
    { id: "a", name: "A", excludeIds: ["b", "c"] },
    { id: "b", name: "B", excludeIds: ["a"] },
    { id: "c", name: "C" },
    { id: "d", name: "D" },
  ];
  for (const seed of [1, 7, 99]) {
    const draw = drawSecretSanta(people, seed);
    assert.ok(draw, `seed ${seed} should be possible`);
    const byGiver = new Map(draw.map((p) => [p.giverId, p.receiverId]));
    assert.notEqual(byGiver.get("a"), "b");
    assert.notEqual(byGiver.get("a"), "c");
    assert.notEqual(byGiver.get("b"), "a");
  }
});

test("secret santa returns null when impossible (2 people excluding each other)", () => {
  const people: SantaPerson[] = [
    { id: "a", name: "A", excludeIds: ["b"] },
    { id: "b", name: "B", excludeIds: ["a"] },
  ];
  assert.equal(drawSecretSanta(people, 1), null);
  assert.equal(drawSecretSanta([{ id: "solo", name: "Solo" }], 1), null);
});

test("secret santa same seed gives the same draw", () => {
  assert.deepEqual(drawSecretSanta(six, 1234), drawSecretSanta(six, 1234));
});

test("santa summary mentions event, budget and draw date", () => {
  const text = santaSummaryText("Office Party", "€20", "Dec 22");
  assert.match(text, /Office Party/);
  assert.match(text, /€20/);
  assert.match(text, /Dec 22/);
});

test("card themes and filename", () => {
  assert.ok(CARD_THEMES.length >= 5);
  assert.equal(new Set(CARD_THEMES.map((t) => t.id)).size, CARD_THEMES.length);
  assert.equal(cardFilename("winter-night"), "nexus-card-winter-night.png");
  assert.match(cardFilename("Classic Red!"), /^nexus-card-classic-red\.png$/);
});

test("wrapCardText wraps on word boundaries", () => {
  assert.deepEqual(wrapCardText("Merry Christmas and a Happy New Year", 10), [
    "Merry",
    "Christmas",
    "and a",
    "Happy New",
    "Year",
  ]);
  for (const line of wrapCardText("one two three four five six", 7)) assert.ok(line.length <= 7);
  assert.deepEqual(wrapCardText("   ", 10), []);
  assert.deepEqual(wrapCardText("supercalifragilistic", 5), ["super", "calif", "ragil", "istic"]);
});

test("advent finale covers Dec 22-25", () => {
  assert.deepEqual(ADVENT_FINALE.map((d) => d.day), [22, 23, 24, 25]);
  for (const d of ADVENT_FINALE) assert.ok(d.title && d.message && d.emoji);
});

test("advent door states", () => {
  assert.equal(adventDoorState(22, 22, []), "today");
  assert.equal(adventDoorState(25, 22, []), "upcoming");
  assert.equal(adventDoorState(22, 24, []), "missed-openable");
  assert.equal(adventDoorState(22, 24, [22]), "opened");
  assert.equal(adventDoorState(25, 25, [22, 23, 24]), "today");
});

test("advent opened-days parsing is defensive", () => {
  assert.deepEqual(parseAdventOpenedDays(null), []);
  assert.deepEqual(parseAdventOpenedDays("{nope"), []);
  assert.deepEqual(parseAdventOpenedDays('[24,22,22,"x"]'), [22, 24]);
});

const wishes: WishItem[] = [
  { id: "1", title: "Vinyl record", priority: 1, claimed: false },
  { id: "2", title: "Studio headphones", priority: 3, claimed: false },
  { id: "3", title: "Concert ticket", priority: 2, claimed: true },
  { id: "4", title: "MIDI keyboard", priority: 3, claimed: true },
  { id: "5", title: "Warm socks", priority: 2, claimed: false },
];

test("wishlist sort: unclaimed first, priority desc", () => {
  const sorted = sortWishlist(wishes);
  assert.deepEqual(sorted.map((i) => i.id), ["2", "5", "1", "4", "3"]);
  // original array untouched
  assert.deepEqual(wishes.map((i) => i.id), ["1", "2", "3", "4", "5"]);
});

test("wishlist share text contains titles and owner", () => {
  const text = wishlistShareText(wishes, "Martin");
  assert.match(text, /Martin/);
  for (const w of wishes) assert.ok(text.includes(w.title), w.title);
  assert.match(wishlistShareText([], "Martin"), /no wishes yet/);
});

test("wishlist stats", () => {
  assert.deepEqual(wishlistStats(wishes), { total: 5, claimed: 2, topPriority: 2 });
  assert.deepEqual(wishlistStats([]), { total: 0, claimed: 0, topPriority: 0 });
});

test("wishlist parsing is defensive", () => {
  assert.deepEqual(parseWishlist(null), []);
  assert.deepEqual(parseWishlist('[{"id":"x","title":"Book","priority":2}]'), [
    { id: "x", title: "Book", priority: 2, claimed: false },
  ]);
  assert.deepEqual(parseWishlist('[{"id":1,"title":"Bad","priority":9}]'), []);
});

test("snowball game setup is deterministic", () => {
  const a = createSnowballGame(7);
  const b = createSnowballGame(7);
  assert.deepEqual(a, b);
  assert.equal(a.targets.length, 5);
  assert.equal(a.endsAtMs - a.startedAtMs, SNOWBALL_DURATION_MS);
  assert.equal(SNOWBALL_DURATION_MS, 45_000);
  assert.equal(snowballScore(a), 0);
  for (const t of a.targets) {
    assert.ok(t.x >= 0 && t.x <= 100 && t.y >= 0 && t.y <= 100);
  }
});

test("snowball hit scoring: base + speed bonus, combo grows", () => {
  const s0 = createSnowballGame(3);
  const first = throwSnowball(s0, 0, 0);
  assert.equal(first.hit, true);
  // At t=0 the full 50-point speed bonus applies, combo 1: (100+50)*1.
  assert.equal(first.gained, 150);
  assert.equal(first.state.combo, 1);

  const second = throwSnowball(first.state, 1, 1000);
  assert.equal(second.hit, true);
  assert.equal(second.state.combo, 2);
  // Combo multiplier 2 on the second consecutive hit.
  assert.equal(second.gained % 2, 0);
  assert.ok(second.gained > first.gained);
  assert.equal(snowballScore(second.state), first.gained + second.gained);
  assert.equal(second.state.hits, 2);
  // Original state is not mutated.
  assert.equal(s0.score, 0);
  assert.equal(s0.combo, 0);
});

test("snowball miss resets combo and scores nothing", () => {
  const s0 = createSnowballGame(3);
  const hit = throwSnowball(s0, 0, 0);
  const miss = throwSnowball(hit.state, 99, 1000);
  assert.equal(miss.hit, false);
  assert.equal(miss.gained, 0);
  assert.equal(miss.state.combo, 0);
  assert.equal(miss.state.misses, 1);
  assert.equal(snowballScore(miss.state), hit.gained);

  // A throw after the 45s game ends is also a miss.
  const late = throwSnowball(hit.state, 0, SNOWBALL_DURATION_MS + 1);
  assert.equal(late.hit, false);
  assert.equal(late.gained, 0);
});
