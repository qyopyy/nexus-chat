import assert from "node:assert/strict";
import test from "node:test";
import {
  budapestDayRange,
  budapestToday,
  checkStatsAuth,
  isValidStatsDate,
  shapeDailyStats,
} from "./dailyStats.ts";

test("stats auth: unconfigured token is 503, never public", () => {
  assert.deepEqual(checkStatsAuth("Bearer anything", undefined), {
    ok: false,
    status: 503,
    error: "stats token not configured",
  });
  assert.equal(checkStatsAuth(null, "").ok, false);
  assert.equal(checkStatsAuth(null, "   ").ok, false);
});

test("stats auth: wrong or missing token is 401, correct token passes", () => {
  assert.deepEqual(checkStatsAuth(null, "s3cret-token"), {
    ok: false,
    status: 401,
    error: "unauthorized",
  });
  assert.equal(checkStatsAuth("Bearer wrong", "s3cret-token").ok, false);
  assert.equal(checkStatsAuth("s3cret-token", "s3cret-token").ok, false);
  assert.equal(checkStatsAuth("Bearer s3cret-token", "s3cret-token").ok, true);
  assert.equal(checkStatsAuth("bearer s3cret-token", "s3cret-token").ok, true);
});

test("budapest day boundaries: winter CET is UTC+1", () => {
  const { startUtc, endUtc } = budapestDayRange("2026-12-20");
  assert.equal(startUtc, "2026-12-19T23:00:00.000Z");
  assert.equal(endUtc, "2026-12-20T23:00:00.000Z");
});

test("budapest day boundaries: summer CEST is UTC+2", () => {
  const { startUtc, endUtc } = budapestDayRange("2026-07-15");
  assert.equal(startUtc, "2026-07-14T22:00:00.000Z");
  assert.equal(endUtc, "2026-07-15T22:00:00.000Z");
});

test("budapest day boundaries: DST switch days are 23h / 25h", () => {
  const spring = budapestDayRange("2026-03-29"); // clocks forward
  assert.equal(
    (Date.parse(spring.endUtc) - Date.parse(spring.startUtc)) / 3600000,
    23,
  );
  const autumn = budapestDayRange("2026-10-25"); // clocks back
  assert.equal(
    (Date.parse(autumn.endUtc) - Date.parse(autumn.startUtc)) / 3600000,
    25,
  );
});

test("budapest today + date validation", () => {
  assert.equal(budapestToday(new Date("2026-12-20T23:30:00Z")), "2026-12-21");
  assert.equal(budapestToday(new Date("2026-12-20T10:00:00Z")), "2026-12-20");
  assert.equal(isValidStatsDate("2026-12-20"), true);
  assert.equal(isValidStatsDate("2026-02-30"), false);
  assert.equal(isValidStatsDate("20-12-2026"), false);
  assert.equal(isValidStatsDate(""), false);
});

test("shaping: active users union authors, devices and signups without double counting", () => {
  const stats = shapeDailyStats({
    date: "2026-12-20",
    windowUtc: { start: "2026-12-19T23:00:00.000Z", end: "2026-12-20T23:00:00.000Z" },
    messageAuthorIds: ["a", "b", "a"],
    deviceUserIds: ["b", "c"],
    newSignupIds: ["c", "d"],
    messagesSent: 42,
    totalUsers: 100,
    totalMessages: 9000,
    takedownRows: [
      { id: "1", status: "sent", created_at: "2026-12-20T10:00:00.000Z", updated_at: "2026-12-20T10:00:00.000Z" },
      { id: "2", status: "draft", created_at: "2026-12-20T11:00:00.000Z", updated_at: "2026-12-20T12:00:00.000Z" },
      { id: "3", status: "resolved", created_at: "2026-12-18T10:00:00.000Z", updated_at: "2026-12-20T09:00:00.000Z" },
      { id: "3", status: "resolved", created_at: "2026-12-18T10:00:00.000Z", updated_at: "2026-12-20T09:00:00.000Z" },
    ],
  });
  assert.equal(stats.activeUsers, 4);
  assert.deepEqual(stats.activeBreakdown, { messageAuthors: 2, devicesSeen: 2, newSignups: 2 });
  assert.equal(stats.newSignups, 2);
  assert.equal(stats.messagesSent, 42);
  assert.deepEqual(stats.takedowns, {
    created: 2,
    updated: 1,
    byStatus: { sent: 1, draft: 1, resolved: 1 },
  });
});

test("shaping: missing device/takedown data degrades to null, not a crash", () => {
  const stats = shapeDailyStats({
    date: "2026-12-20",
    windowUtc: { start: "2026-12-19T23:00:00.000Z", end: "2026-12-20T23:00:00.000Z" },
    messageAuthorIds: ["a"],
    deviceUserIds: null,
    newSignupIds: [],
    messagesSent: 1,
    totalUsers: null,
    totalMessages: null,
    takedownRows: null,
    notes: ["takedown stats unavailable"],
  });
  assert.equal(stats.activeUsers, 1);
  assert.equal(stats.activeBreakdown.devicesSeen, null);
  assert.equal(stats.takedowns, null);
  assert.deepEqual(stats.notes, ["takedown stats unavailable"]);
});
