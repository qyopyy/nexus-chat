import assert from "node:assert/strict";
import test from "node:test";
import { CHALLENGE_ROTATION, challengeFor, challengeStreak, dayKeyOf, markPlayed, playedToday } from "./dailyChallenge.ts";

test("challenge rotates daily and is stable within a day", () => {
  const a = challengeFor(new Date(2026, 11, 22, 8, 0));
  assert.equal(a.gameId, challengeFor(new Date(2026, 11, 22, 23, 59)).gameId);
  assert.equal(a.dayKey, "2026-12-22");
  assert.ok((CHALLENGE_ROTATION as readonly string[]).includes(a.gameId));
  const seq = new Set(Array.from({ length: 14 }, (_, i) => challengeFor(new Date(2026, 0, 1 + i)).gameId));
  assert.equal(seq.size, 14);
});

test("streak counts consecutive days and tolerates a not-yet-played today", () => {
  let days: string[] = [];
  days = markPlayed(days, new Date(2026, 11, 20));
  days = markPlayed(days, new Date(2026, 11, 21));
  assert.equal(challengeStreak(days, new Date(2026, 11, 21)), 2);
  assert.equal(challengeStreak(days, new Date(2026, 11, 22)), 2); // today pending, streak still alive
  assert.equal(challengeStreak(days, new Date(2026, 11, 23)), 0); // a full day missed
  days = markPlayed(days, new Date(2026, 11, 22));
  days = markPlayed(days, new Date(2026, 11, 22));
  assert.equal(days.length, 3);
  assert.ok(playedToday(days, new Date(2026, 11, 22)));
  assert.equal(dayKeyOf(new Date(2026, 0, 5)), "2026-01-05");
});
