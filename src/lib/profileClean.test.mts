import assert from "node:assert/strict";
import test from "node:test";
import { aliasSummary, clampCardPosition, collapseList, createOnceGuard, dedupeBadges, shouldPersistDraft, effectiveFxSounds, profileCompleteness } from "./profileClean.ts";

test("FX sounds default on for everyone, explicit off sticks", () => {
  assert.equal(effectiveFxSounds(null), true);
  assert.equal(effectiveFxSounds(undefined), true);
  assert.equal(effectiveFxSounds(true), true);
  assert.equal(effectiveFxSounds(false), false);
});

test("badges dedupe and drop the role-label repeat", () => {
  const badges = [
    { id: "1", name: "Founder" },
    { id: "2", name: "Premium" },
    { id: "3", name: "premium" },
    { id: "4", name: "OG" },
  ];
  assert.deepEqual(dedupeBadges(badges, "Founder").map((b) => b.id), ["2", "4"]);
  assert.deepEqual(dedupeBadges(badges).map((b) => b.id), ["1", "2", "4"]);
});

test("collapseList hides overflow until expanded", () => {
  assert.deepEqual(collapseList([1, 2, 3, 4, 5, 6], 5, false), { visible: [1, 2, 3, 4, 5], hidden: 1 });
  assert.deepEqual(collapseList([1, 2, 3], 5, false), { visible: [1, 2, 3], hidden: 0 });
  assert.equal(collapseList([1, 2, 3, 4, 5, 6], 5, true).hidden, 0);
});

test("profile completeness names done and missing steps", () => {
  const empty = profileCompleteness({});
  assert.equal(empty.percent, 0);
  assert.equal(empty.missing.length, 8);
  const full = profileCompleteness({
    avatarUrl: "a", bannerUrl: "b", bio: "hi", customStatus: "x",
    links: [{}], profileSong: "s", decoration: "wreath", nameStyle: {},
  });
  assert.equal(full.percent, 100);
  assert.deepEqual(full.missing, []);
  const half = profileCompleteness({ avatarUrl: "a", bio: "  ", decoration: "none", links: [] });
  assert.equal(half.percent, 13);
  assert.ok(half.missing.includes("About me"));
});

test("profile popout stays inside the viewport", () => {
  const pos = clampCardPosition(1900, 1000, 340, 720, 1920, 1080);
  assert.ok(pos.left + 340 <= 1920 - 8);
  assert.ok(pos.top + Math.min(720, pos.maxHeight) <= 1080 - 8);
  const small = clampCardPosition(0, 0, 340, 720, 800, 500);
  assert.equal(small.left, 12);
  assert.equal(small.top, 8);
  assert.equal(small.maxHeight, 484);
});

test("alias summary compacts long alias lists", () => {
  assert.equal(aliasSummary([]), "");
  assert.equal(aliasSummary(["admin", "owner"]), "@admin @owner");
  assert.equal(aliasSummary(["admin", "owner", "founder", "999"]), "@admin @owner +2 more");
});

test("welcome once-guard: first claim wins, repeats in same page load lose", () => {
  const g = createOnceGuard();
  assert.equal(g.claimed(), false);
  assert.equal(g.claim(), true);
  assert.equal(g.claim(), false);
  assert.equal(g.claim(), false);
  assert.equal(g.claimed(), true);
  // a fresh guard = a fresh page load / manual refresh: may play once again
  assert.equal(createOnceGuard().claim(), true);
});

test("draft persists only for the chat it was loaded from", () => {
  assert.equal(shouldPersistDraft("chat-a", "chat-a"), true);
  assert.equal(shouldPersistDraft("chat-a", "chat-b"), false);
  assert.equal(shouldPersistDraft(null, "chat-a"), false);
});
