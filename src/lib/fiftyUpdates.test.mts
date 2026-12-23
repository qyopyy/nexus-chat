import assert from "node:assert/strict";
import test from "node:test";
import { advanceRecurring, nextOccurrence } from "./scheduledMessages.ts";
import { inQuietWindow, type QuietSchedule as SpaceQuietSchedule } from "./quietHours.ts";
import { applyHighlightOrder } from "./gramCirclesCore.ts";

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 23, 10, 0, 0); // a fixed send time

test("nextOccurrence: once never moves", () => {
  assert.equal(nextOccurrence(T0, "once", T0 + 10 * DAY), T0);
});

test("nextOccurrence: daily steps to the first slot after now", () => {
  assert.equal(nextOccurrence(T0, "daily", T0), T0 + DAY);
  assert.equal(nextOccurrence(T0, "daily", T0 + 2.5 * DAY), T0 + 3 * DAY);
  assert.equal(nextOccurrence(T0 + 5 * DAY, "daily", T0), T0 + 5 * DAY);
});

test("nextOccurrence: weekly steps by 7 days", () => {
  assert.equal(nextOccurrence(T0, "weekly", T0 + DAY), T0 + 7 * DAY);
  assert.equal(nextOccurrence(T0, "weekly", T0 + 15 * DAY), T0 + 21 * DAY);
});

test("advanceRecurring clears sentAt and rolls the send time", () => {
  const msg = { id: "m1", conversationId: "c1", body: "hi", sendAt: T0, sentAt: T0, createdAt: T0, repeat: "daily" as const };
  const next = advanceRecurring(msg, T0 + 1000);
  assert.equal(next.sentAt, null);
  assert.equal(next.sendAt, T0 + DAY);
  assert.equal(next.repeat, "daily");
});

const at = (h: number, m = 0) => {
  const d = new Date(2026, 11, 23, h, m);
  return d;
};

test("inQuietWindow: plain daytime window", () => {
  const s: SpaceQuietSchedule = { enabled: true, startMin: 9 * 60, endMin: 17 * 60 };
  assert.equal(inQuietWindow(s, at(8)), false);
  assert.equal(inQuietWindow(s, at(9)), true);
  assert.equal(inQuietWindow(s, at(16, 59)), true);
  assert.equal(inQuietWindow(s, at(17)), false);
});

test("inQuietWindow: overnight window wraps past midnight", () => {
  const s: SpaceQuietSchedule = { enabled: true, startMin: 22 * 60, endMin: 7 * 60 };
  assert.equal(inQuietWindow(s, at(21)), false);
  assert.equal(inQuietWindow(s, at(23)), true);
  assert.equal(inQuietWindow(s, at(3)), true);
  assert.equal(inQuietWindow(s, at(7)), false);
  assert.equal(inQuietWindow(s, at(12)), false);
});

test("inQuietWindow: disabled schedule never mutes", () => {
  const s: SpaceQuietSchedule = { enabled: false, startMin: 0, endMin: 1439 };
  assert.equal(inQuietWindow(s, at(12)), false);
  assert.equal(inQuietWindow(undefined, at(12)), false);
});

test("applyHighlightOrder puts the saved order first and keeps the rest stable", () => {
  const list = [{ id: "a" }, { id: "b" }, { id: "c" }];
  assert.deepEqual(applyHighlightOrder(list, []).map((x) => x.id), ["a", "b", "c"]);
  assert.deepEqual(applyHighlightOrder(list, ["c", "a"]).map((x) => x.id), ["c", "a", "b"]);
  assert.deepEqual(applyHighlightOrder(list, ["gone"]).map((x) => x.id), ["a", "b", "c"]);
});
