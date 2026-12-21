import assert from "node:assert/strict";
import test from "node:test";
import { EMPTY_STREAK, dayDiff, dayKey, parseStreak, recordDay, streakNow } from "./activityStreak.ts";

test("dayKey formats the local calendar day", () => {
  assert.equal(dayKey(new Date(2026, 11, 5, 23, 59)), "2026-12-05");
  assert.equal(dayDiff("2026-12-20", "2026-12-21"), 1);
  assert.equal(dayDiff("2026-12-31", "2027-01-01"), 1);
});

test("consecutive days grow the streak, same day is a no-op", () => {
  let s = recordDay(EMPTY_STREAK, "2026-12-19");
  assert.equal(s.current, 1);
  s = recordDay(s, "2026-12-19");
  assert.equal(s.current, 1);
  s = recordDay(s, "2026-12-20");
  s = recordDay(s, "2026-12-21");
  assert.equal(s.current, 3);
  assert.equal(s.longest, 3);
});

test("a gap resets the current streak but keeps the longest", () => {
  let s = recordDay(EMPTY_STREAK, "2026-12-01");
  s = recordDay(s, "2026-12-02");
  s = recordDay(s, "2026-12-10");
  assert.equal(s.current, 1);
  assert.equal(s.longest, 2);
  assert.equal(streakNow(s, "2026-12-11"), 1);
  assert.equal(streakNow(s, "2026-12-15"), 0);
});

test("parseStreak rejects malformed storage", () => {
  assert.deepEqual(parseStreak(null), EMPTY_STREAK);
  assert.deepEqual(parseStreak("{nope"), EMPTY_STREAK);
  assert.deepEqual(parseStreak('{"current":"x","longest":1}'), EMPTY_STREAK);
  assert.deepEqual(parseStreak('{"lastDay":"2026-12-01","current":4,"longest":9}'), { lastDay: "2026-12-01", current: 4, longest: 9 });
});
