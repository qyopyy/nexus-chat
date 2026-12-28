import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyFreeze,
  applyTrioPixels,
  brushPaint,
  bumpFriendStreak,
  bumpSendCount,
  challengeForDay,
  challengeStreak,
  cleanChallengeLog,
  cleanFreezeState,
  cleanQuickReplies,
  cleanSnapTrioPrefs,
  filterSnapFiles,
  friendStreakLive,
  levelState,
  monthAlbums,
  rankFriends,
  rotatedSize,
  slideshowIndex,
  snapDuplicateGroups,
  snapWrapped,
  sortSnapFiles,
  syncFreezes,
  toggleIdIn,
  trioLookByKey,
} from "./snapTrio.ts";
import { EMPTY_STREAK } from "./snapSocial.ts";

const file = (over: Record<string, unknown> = {}) => ({ id: "f1", name: "snap-1.jpg", bytes: 100, created_at: "2026-12-20T10:00:00Z", mime: "image/jpeg", ...over });

test("midnight looks resolve and pixel effects paint", () => {
  assert.equal(trioLookByKey("filmnoir")?.label, "Film noir");
  assert.equal(trioLookByKey("nope"), null);
  const px = new Uint8ClampedArray([100, 150, 200, 255, 100, 150, 200, 255]);
  applyTrioPixels(px, "duotone", 2);
  assert.ok(px[2] > px[0] && px[1] < 150); // mapped onto the purple ramp: blue dominant, green pulled down
  const g = new Uint8ClampedArray(8 * 4);
  for (let i = 0; i < g.length; i += 4) { g[i] = i / 4 * 10; g[i + 3] = 255; }
  const before = [...g];
  applyTrioPixels(g, "glitch", 8);
  assert.notDeepEqual([...g], before); // red channel shifted somewhere
  applyTrioPixels(g, "unknown", 8); // no-op, no throw
});

test("level state deadzone and directions", () => {
  assert.equal(levelState(0), "level");
  assert.equal(levelState(1.9), "level");
  assert.equal(levelState(5), "right");
  assert.equal(levelState(-5), "left");
});

test("trio prefs clean clamps the timer", () => {
  assert.deepEqual(cleanSnapTrioPrefs({ handsFree: true, timerSec: 999 }), { handsFree: true, level: false, timerSec: 60 });
  assert.deepEqual(cleanSnapTrioPrefs(null), { handsFree: false, level: false, timerSec: 0 });
});

test("friend streaks bump per user and report risk", () => {
  let map = bumpFriendStreak({}, "u1", "2026-12-23");
  map = bumpFriendStreak(map, "u1", "2026-12-24");
  map = bumpFriendStreak(map, "u2", "2026-12-24");
  assert.equal(map["u1"].count, 2);
  assert.equal(map["u2"].count, 1);
  assert.equal(friendStreakLive(map, "u1", "2026-12-24").doneToday, true);
  assert.equal(friendStreakLive(map, "u1", "2026-12-25").atRisk, true);
  assert.equal(friendStreakLive(map, "u1", "2026-12-26").count, 0);
});

test("best friends ranking by sends", () => {
  let counts = bumpSendCount({}, "a");
  counts = bumpSendCount(counts, "a");
  counts = bumpSendCount(counts, "b");
  assert.deepEqual(rankFriends(counts), [{ userId: "a", sends: 2 }, { userId: "b", sends: 1 }]);
  assert.deepEqual(rankFriends({}), []);
});

test("quick replies fall back to defaults", () => {
  assert.ok(cleanQuickReplies(null).length >= 3);
  assert.deepEqual(cleanQuickReplies([" hey ", ""]), ["hey"]);
  assert.deepEqual(cleanQuickReplies([]), cleanQuickReplies(null));
});

test("streak freeze: earns at milestones, spends on a one-day gap", () => {
  let fz = cleanFreezeState(null);
  fz = syncFreezes({ ...EMPTY_STREAK, count: 7, best: 7, last: "2026-12-20", total: 7 }, fz);
  assert.equal(fz.freezes, 1);
  fz = syncFreezes({ ...EMPTY_STREAK, count: 30, best: 30, last: "2026-12-20", total: 30 }, fz);
  assert.equal(fz.freezes, 2); // capped
  const streak = { count: 5, best: 9, last: "2026-12-22", total: 20 };
  const spent = applyFreeze(streak, { freezes: 1, earnedAt: 1 }, "2026-12-24");
  assert.equal(spent.used, true);
  assert.equal(spent.streak.last, "2026-12-23");
  assert.equal(spent.freeze.freezes, 0);
  const dead = applyFreeze(streak, { freezes: 1, earnedAt: 1 }, "2026-12-26");
  assert.equal(dead.used, false); // gap too large — freeze can't resurrect
  const alive = applyFreeze(streak, { freezes: 1, earnedAt: 1 }, "2026-12-23");
  assert.equal(alive.used, false);
});

test("daily challenge is deterministic and streaks count back", () => {
  const a = challengeForDay("2026-12-24");
  assert.deepEqual(challengeForDay("2026-12-24"), a);
  assert.ok(a.prompt.length > 3);
  const log = cleanChallengeLog({ "2026-12-22": true, "2026-12-23": true, "2026-12-24": true, bad: true });
  assert.equal(challengeStreak(log, "2026-12-24"), 3);
  assert.equal(challengeStreak(log, "2026-12-25"), 3); // today still open
  assert.equal(challengeStreak(log, "2026-12-26"), 0);
});

test("memories: filter, sort, albums, duplicates, slideshow wrap", () => {
  const files = [
    file({ id: "a", name: "Beach.jpg", bytes: 300, created_at: "2026-11-02T10:00:00Z" }),
    file({ id: "b", name: "beach.jpg", bytes: 300, created_at: "2026-12-02T10:00:00Z" }),
    file({ id: "c", name: "Cat.jpg", bytes: 50, created_at: "2026-12-03T10:00:00Z" }),
  ];
  assert.equal(filterSnapFiles(files, "beach").length, 2);
  assert.equal(filterSnapFiles(files, "").length, 3);
  assert.equal(sortSnapFiles(files, "big")[0].id, "a");
  assert.equal(sortSnapFiles(files, "old")[0].id, "a");
  assert.equal(sortSnapFiles(files, "name")[0].name, "Beach.jpg");
  const albums = monthAlbums(files);
  assert.equal(albums[0].key, "2026-12"); assert.equal(albums[0].count, 2);
  const dups = snapDuplicateGroups(files);
  assert.equal(dups.length, 1); assert.equal(dups[0].wasted, 300);
  assert.equal(slideshowIndex(2, 1, 3), 0);
  assert.equal(slideshowIndex(0, -1, 3), 2);
  assert.deepEqual(toggleIdIn(["a"], "a"), []);
  assert.deepEqual(toggleIdIn([], "a"), ["a"]);
});

test("editor brush paint + rotated size", () => {
  assert.equal(brushPaint("neon", "#f0f").shadowBlur, 18);
  assert.equal(brushPaint("marker", "#000").alpha, 0.45);
  assert.equal(brushPaint("normal", "#000").alpha, 1);
  assert.deepEqual(rotatedSize(100, 200, 90), { w: 200, h: 100 });
  assert.deepEqual(rotatedSize(100, 200, 180), { w: 100, h: 200 });
});

test("snap wrapped aggregates", () => {
  const w = snapWrapped([
    file({ created_at: "2026-06-15T10:00:00Z" }),
    file({ created_at: "2026-06-20T10:00:00Z", mime: "video/mp4", name: "v.mp4" }),
    file({ created_at: "2025-01-01T10:00:00Z" }),
  ], new Date("2026-12-24T12:00:00Z"));
  assert.equal(w.total, 3); assert.equal(w.photos, 2); assert.equal(w.videos, 1); assert.equal(w.thisYear, 2);
  assert.equal(w.busiestMonth, "June 2026");
  assert.equal(snapWrapped([], new Date()).total, 0);
});
