import assert from "node:assert/strict";
import test from "node:test";
import { dayKey, isDayKey, recordStreakDay, readStreakDays, streakCopy, streakStats } from "./wumpStreak.ts";

const D = (s: string) => `${s}T12:00:00`;

test("current streak counts back from today and yesterday", () => {
  // today 2026-12-21, active 19, 20, 21
  const stats = streakStats(["2026-12-19", "2026-12-20", "2026-12-21"], "2026-12-21");
  assert.equal(stats.current, 3);
  assert.equal(stats.longest, 3);
  // today not stamped yet — yesterday start still counts
  assert.equal(streakStats(["2026-12-19", "2026-12-20"], "2026-12-21").current, 2);
  // gap yesterday breaks it
  assert.equal(streakStats(["2026-12-19", "2026-12-21"], "2026-12-21").current, 1);
});

test("longest streak finds the biggest run across months and years", () => {
  const stats = streakStats(
    ["2025-12-30", "2025-12-31", "2026-01-01", "2026-01-02", "2026-03-05", "2026-03-06", "2026-03-07", "2026-03-08", "2026-03-09"],
    "2026-03-10",
  );
  assert.equal(stats.longest, 5);
  assert.equal(stats.current, 5);
  assert.equal(stats.days, 9);
});

test("duplicates and garbage do not inflate the streak", () => {
  const stats = streakStats(["2026-12-20", "2026-12-20", "nope", "2026-13-40", "", "2026-12-21"], "2026-12-21");
  assert.equal(stats.current, 2);
  assert.equal(stats.days, 2);
  assert.equal(isDayKey("2026-02-29"), false); // not a leap year
  assert.equal(isDayKey("2026-12-21"), true);
});

test("dayKey is local and stable", () => {
  assert.equal(dayKey(new Date(D("2026-01-05"))), "2026-01-05");
  assert.equal(dayKey(new Date(2026, 11, 21)), "2026-12-21");
});

test("copy scales with the streak", () => {
  assert.match(streakCopy(0), /start a streak/i);
  assert.match(streakCopy(1), /tomorrow/i);
  assert.match(streakCopy(7), /7 days/i);
  assert.match(streakCopy(45), /45-day/);
});

test("recordStreakDay persists, dedupes, and sorts newest first", () => {
  const stored: Record<string, string> = {};
  const store = {
    getItem: (k: string) => stored[k] ?? null,
    setItem: (k: string, v: string) => {
      stored[k] = v;
    },
  };
  (globalThis as { localStorage?: unknown }).localStorage = store;
  try {
    assert.deepEqual(readStreakDays(), []);
    recordStreakDay("2026-12-19");
    recordStreakDay("2026-12-21");
    recordStreakDay("2026-12-19"); // duplicate
    assert.deepEqual(readStreakDays(), ["2026-12-21", "2026-12-19"]);
    assert.equal(readStreakDays().length, 2);
    assert.deepEqual(recordStreakDay("bogus"), ["2026-12-21", "2026-12-19"]);
  } finally {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});
