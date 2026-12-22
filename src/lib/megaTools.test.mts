import assert from "node:assert/strict";
import test from "node:test";
import {
  EMPTY_PLAY_STREAK,
  addSpeaking,
  convertUnit,
  dayKeyOf,
  focusMinutesOn,
  focusStreakDays,
  formatConverted,
  formatTalkTime,
  parseHistory,
  parsePlayStreaks,
  playStreakNow,
  pushConvertHistory,
  recordPlayDay,
  topSpeaker,
  type PomodoroSession,
} from "./megaTools.ts";

test("convertUnit handles linear, temperature and bad input", () => {
  assert.equal(convertUnit("length", 1, "km", "m"), 1000);
  assert.equal(Math.round((convertUnit("length", 1, "mi", "km") ?? 0) * 1000) / 1000, 1.609);
  assert.equal(convertUnit("temp", 100, "c", "f"), 212);
  assert.equal(convertUnit("temp", 32, "f", "c"), 0);
  assert.equal(convertUnit("temp", 0, "c", "k"), 273.15);
  assert.equal(convertUnit("nope", 1, "m", "m"), null);
  assert.equal(convertUnit("length", Number.NaN, "m", "km"), null);
  assert.equal(formatConverted(1.609344), "1.609344");
  assert.equal(formatConverted(0), "0");
});

test("conversion history dedupes and caps", () => {
  let h = pushConvertHistory([], { text: "1 km = 1000 m", at: 1 });
  h = pushConvertHistory(h, { text: "2 kg = 4 lb", at: 2 });
  h = pushConvertHistory(h, { text: "1 km = 1000 m", at: 3 });
  assert.deepEqual(h.map((e) => e.at), [3, 2]);
  assert.deepEqual(parseHistory("junk", 5), []);
});

test("pomodoro focus minutes and streak days", () => {
  const day = new Date(2026, 11, 21, 12).getTime();
  const sessions: PomodoroSession[] = [
    { startedAt: day, minutes: 25, kind: "focus", completed: true, at: day },
    { startedAt: day, minutes: 5, kind: "break", completed: true, at: day },
    { startedAt: day, minutes: 50, kind: "focus", completed: false, at: day },
  ];
  const start = new Date(2026, 11, 21).getTime();
  assert.equal(focusMinutesOn(sessions, start), 25);
  const today = Date.now();
  const streakSessions: PomodoroSession[] = [0, 1, 2].map((i) => ({
    startedAt: today - i * 86_400_000, minutes: 25, kind: "focus", completed: true, at: today - i * 86_400_000,
  }));
  assert.equal(focusStreakDays(streakSessions), 3);
  assert.equal(focusStreakDays([]), 0);
});

test("game play streaks grow, reset and lapse", () => {
  let s = recordPlayDay(EMPTY_PLAY_STREAK, "2026-12-19");
  s = recordPlayDay(s, "2026-12-20");
  s = recordPlayDay(s, "2026-12-20");
  assert.equal(s.current, 2);
  s = recordPlayDay(s, "2026-12-25");
  assert.equal(s.current, 1);
  assert.equal(s.longest, 2);
  assert.equal(playStreakNow(s, "2026-12-26"), 1);
  assert.equal(playStreakNow(s, "2026-12-30"), 0);
  assert.equal(dayKeyOf(new Date(2026, 0, 5)), "2026-01-05");
  assert.deepEqual(parsePlayStreaks('{"g":{"lastDay":"2026-12-01","current":3,"longest":4},"bad":{"current":"x"}}'), {
    g: { lastDay: "2026-12-01", current: 3, longest: 4 },
  });
});

test("speaking totals accumulate and rank", () => {
  let t = addSpeaking({}, "u1", 30_000);
  t = addSpeaking(t, "u2", 90_000);
  t = addSpeaking(t, "u1", 45_000);
  assert.deepEqual(topSpeaker(t), { userId: "u2", ms: 90_000 });
  assert.equal(topSpeaker({}), null);
  assert.equal(formatTalkTime(45_000), "45s");
  assert.equal(formatTalkTime(125_000), "2m 5s");
  assert.equal(formatTalkTime(3_700_000), "1h 1m");
});
