import assert from "node:assert/strict";
import test from "node:test";
import { dormantMembers, dormantSummary } from "./dormantWatch.ts";

const NOW = Date.parse("2026-12-22T12:00:00Z");
const DAY = 86400000;
const old = new Date(NOW - 200 * DAY).toISOString();
const young = new Date(NOW - 5 * DAY).toISOString();

test("dormant watch classifies quiet, dormant and ghost members", () => {
  const members = [
    { id: "a", username: "active", created_at: old },
    { id: "b", username: "quietone", created_at: old },
    { id: "c", username: "sleeper", created_at: old },
    { id: "d", username: "ghosty", created_at: old },
    { id: "e", username: "newbie", created_at: young },
  ];
  const last = new Map<string, number>([
    ["a", NOW - 1 * DAY],
    ["b", NOW - 9 * DAY],
    ["c", NOW - 20 * DAY],
  ]);
  const rows = dormantMembers(members, last, NOW);
  assert.deepEqual(rows.map((r) => r.username), ["ghosty", "sleeper", "quietone"]);
  assert.equal(rows[0]!.level, "ghost");
  assert.equal(rows[0]!.lastActiveDaysAgo, null);
  assert.deepEqual(dormantSummary(rows), { quiet: 1, dormant: 1, ghost: 1 });
});

test("active and brand-new accounts never appear", () => {
  const members = [{ id: "a", username: "active", created_at: old }];
  assert.equal(dormantMembers(members, new Map([["a", NOW]]), NOW).length, 0);
});
