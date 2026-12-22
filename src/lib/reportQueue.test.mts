import assert from "node:assert/strict";
import test from "node:test";
import { formatAge, oldestOpenAgeMs, openCountsByTarget, queueHealth, repeatOffenders, REPORT_SLA_MS } from "./reportQueue.ts";

const NOW = new Date("2026-12-22T12:00:00Z").getTime();
const hoursAgo = (h: number) => new Date(NOW - h * 3600_000).toISOString();
const rep = (id: number, target: string | null, status: string, at: string) => ({ id, target_user: target, status, created_at: at });

test("oldest open age ignores resolved/dismissed reports", () => {
  const rows = [rep(1, "u1", "resolved", hoursAgo(72)), rep(2, "u2", "open", hoursAgo(5)), rep(3, "u3", "open", hoursAgo(2))];
  assert.equal(oldestOpenAgeMs(rows, NOW), 5 * 3600_000);
  assert.equal(oldestOpenAgeMs([], NOW), null);
  assert.equal(oldestOpenAgeMs([rep(1, "u1", "dismissed", hoursAgo(9))], NOW), null);
});

test("queue health flags a breach of the 24h target", () => {
  const ok = queueHealth([rep(1, "u1", "open", hoursAgo(3))], NOW);
  assert.equal(ok.openCount, 1);
  assert.equal(ok.breached, false);
  assert.equal(ok.msToBreach, REPORT_SLA_MS - 3 * 3600_000);

  const bad = queueHealth([rep(1, "u1", "open", hoursAgo(30))], NOW);
  assert.equal(bad.breached, true);
  assert.ok((bad.msToBreach ?? 0) < 0);

  const clear = queueHealth([], NOW);
  assert.equal(clear.openCount, 0);
  assert.equal(clear.breached, false);
  assert.equal(clear.oldestAgeMs, null);
});

test("repeat offenders need 3+ unresolved reports", () => {
  const rows = [
    rep(1, "bad", "open", hoursAgo(1)),
    rep(2, "bad", "open", hoursAgo(2)),
    rep(3, "bad", "open", hoursAgo(3)),
    rep(4, "bad", "resolved", hoursAgo(4)),
    rep(5, "ok", "open", hoursAgo(1)),
    rep(6, "ok", "open", hoursAgo(2)),
    rep(7, null, "open", hoursAgo(1)),
  ];
  assert.deepEqual(repeatOffenders(rows), [{ userId: "bad", count: 3 }]);
  assert.deepEqual(openCountsByTarget(rows), [
    { userId: "bad", count: 3 },
    { userId: "ok", count: 2 },
  ]);
});

test("formatAge renders compact ages", () => {
  assert.equal(formatAge(null), "—");
  assert.equal(formatAge(30_000), "just now");
  assert.equal(formatAge(12 * 60_000), "12m");
  assert.equal(formatAge(3 * 3600_000 + 5 * 60_000), "3h 05m");
  assert.equal(formatAge(50 * 3600_000), "2d 2h");
});
