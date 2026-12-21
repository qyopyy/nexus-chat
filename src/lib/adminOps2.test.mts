import assert from "node:assert/strict";
import test from "node:test";
import { incidentTimeline, queueSla, staffActivity, stickiness } from "./adminOps2.ts";
import type { ActivityDay, Report } from "./adminTools.ts";
import type { AdminAction } from "./types.ts";

const NOW = new Date("2026-12-21T12:00:00Z").getTime();

const report = (id: number, reason: Report["reason"], created: string, status: Report["status"] = "open"): Report => ({
  id, reporter_id: "r1", target_user: "target-user-1", message_id: null, conversation_id: null,
  excerpt: "bad message", reason, details: null, status,
  resolved_by: null, resolved_at: null, resolution: null, created_at: created,
});
const action = (id: number, actor: string | null, name: string, created: string, target: string | null = "u1"): AdminAction => ({
  id, actor_id: actor, target_id: target, action: name, detail: {}, created_at: created,
});
const day = (d: string, signups: number, messages: number, active: number): ActivityDay => ({
  day: d, signups, messages, active_users: active,
});

// ── queueSla ─────────────────────────────────────────────────────────────────
test("queue SLA mixes reasons, counts breaches and estimates clear time", () => {
  const reports = [
    report(1, "spam", "2026-12-21T11:00:00Z"), // 1h
    report(2, "spam", "2026-12-20T06:00:00Z"), // 30h -> breach24
    report(3, "scam", "2026-12-17T12:00:00Z"), // 96h -> breach72
    report(4, "hate", "2026-12-21T10:00:00Z", "resolved"), // ignored
  ];
  const audit = [
    action(1, "a1", "ban", "2026-12-21T10:00:00Z"),
    action(2, "a1", "mute", "2026-12-21T09:00:00Z"),
    action(3, "a2", "ban", "2026-12-19T09:00:00Z"), // outside 24h
  ];
  const q = queueSla(reports, audit, NOW);
  assert.equal(q.open, 3);
  assert.equal(q.byReason[0].reason, "spam");
  assert.equal(q.byReason[0].count, 2);
  assert.equal(q.byReason[0].sharePct, 66.7);
  assert.equal(q.byReason[0].oldestHours, 30);
  assert.equal(q.breach24, 2);
  assert.equal(q.breach72, 1);
  assert.equal(q.withinSlaPct, 33.3);
  assert.equal(q.medianAgeHours, 30);
  assert.equal(q.oldestHours, 96);
  assert.equal(q.actions24h, 2);
  assert.equal(q.estClearHours, 36); // 3 reports at 2 actions/24h
  assert.match(q.verdict, /72 hours/);
});

test("queue SLA handles a clear queue and a zero action rate", () => {
  const clear = queueSla([], [], NOW);
  assert.equal(clear.open, 0);
  assert.equal(clear.estClearHours, 0);
  assert.equal(clear.withinSlaPct, 100);
  assert.equal(clear.topReason, null);

  const stalled = queueSla([report(1, "spam", "2026-12-21T11:00:00Z")], [], NOW);
  assert.equal(stalled.actions24h, 0);
  assert.equal(stalled.estClearHours, null);
  assert.match(stalled.verdict, /no pace/i);
});

// ── staffActivity ────────────────────────────────────────────────────────────
test("staff board ranks actors and warns on concentration", () => {
  const audit = [
    action(1, "a1", "ban", "2026-12-21T11:00:00Z", "u1"),
    action(2, "a1", "ban", "2026-12-21T10:00:00Z", "u2"),
    action(3, "a1", "mute", "2026-12-18T10:00:00Z", "u1"),
    action(4, "a1", "ban", "2026-12-10T10:00:00Z", "u3"),
    action(5, "a2", "warn", "2026-12-21T09:00:00Z", "u1"),
  ];
  const s = staffActivity(audit, NOW);
  assert.equal(s.totalActions, 5);
  assert.equal(s.actorCount, 2);
  assert.equal(s.actors[0].actorId, "a1");
  assert.equal(s.actors[0].total, 4);
  assert.equal(s.actors[0].last24h, 2);
  assert.equal(s.actors[0].last7d, 3);
  assert.equal(s.actors[0].sharePct, 80);
  assert.equal(s.actors[0].distinctTargets, 3);
  assert.deepEqual(s.actors[0].topAction, { name: "ban", count: 3 });
  assert.equal(s.actors[0].hoursSinceActive, 1);
  assert.equal(s.active24h, 2);
  assert.equal(s.actions24h, 3);
  assert.equal(s.concentrationWarning, true);
  assert.match(s.verdict, /80%/);
});

test("staff board handles empty audit and unknown actors", () => {
  const empty = staffActivity([], NOW);
  assert.equal(empty.actors.length, 0);
  assert.equal(empty.concentrationWarning, false);
  assert.match(empty.verdict, /No admin actions/);

  const s = staffActivity([action(1, null, "purge", "2026-12-21T11:00:00Z", null)], NOW);
  assert.equal(s.actors[0].actorId, null);
  assert.equal(s.actors[0].distinctTargets, 0);
});

// ── stickiness ───────────────────────────────────────────────────────────────
test("stickiness reports honest bounds, depth trend and quiet days", () => {
  const days = [
    ...Array.from({ length: 7 }, (_, i) => day(`2026-12-${String(i + 1).padStart(2, "0")}`, 1, 100, 10)),
    day("2026-12-08", 2, 300, 20),
    day("2026-12-09", 2, 300, 20),
    day("2026-12-10", 2, 300, 20),
    day("2026-12-11", 2, 300, 20),
    day("2026-12-12", 2, 300, 20),
    day("2026-12-13", 2, 300, 20),
    day("2026-12-14", 2, 60, 4), // quiet day
  ];
  const s = stickiness(days, { users: 248 });
  assert.equal(s.avgActivePerDay, 17.7); // (20*6 + 4) / 7
  assert.equal(s.peakActive, 20);
  assert.equal(s.weeklyActiveSum, 124);
  assert.equal(s.stickinessLowPct, 14.3); // avg / sum of daily actives
  assert.equal(s.stickinessHighPct, 88.5); // avg / busiest day
  assert.equal(s.signups7, 14);
  assert.equal(s.newcomersPer100Actives, 11.3);
  assert.equal(s.messageDepth, 15); // 1860 msgs / 124 actives
  assert.equal(s.messageDepthTrendPct, 50); // vs 10/day-week before
  assert.deepEqual(s.quietDays, ["2026-12-14"]);
  assert.equal(s.dailyActiveSharePct, 7.1);
  assert.ok(s.verdicts.length >= 4);
});

test("stickiness degrades gracefully with no data", () => {
  const s = stickiness([], null);
  assert.equal(s.avgActivePerDay, 0);
  assert.equal(s.stickinessLowPct, null);
  assert.equal(s.stickinessHighPct, null);
  assert.equal(s.messageDepth, null);
  assert.equal(s.messageDepthTrendPct, null);
  assert.equal(s.dailyActiveSharePct, null);
  assert.match(s.verdicts[0], /Not enough activity data/);

  const zeros = stickiness([day("2026-12-20", 0, 0, 0)], { users: 0 });
  assert.equal(zeros.newcomersPer100Actives, null);
  assert.match(zeros.verdicts[0], /Not enough/);
});

// ── incidentTimeline ─────────────────────────────────────────────────────────
test("incident timeline merges, sorts, groups and exports text", () => {
  const reports = [
    report(7, "scam", "2026-12-21T10:30:00Z"),
    report(8, "spam", "2026-12-20T09:00:00Z"),
    report(9, "hate", "2026-12-21T11:00:00Z", "dismissed"), // excluded
  ];
  const audit = [
    action(1, "actor-abcdef-123", "ban", "2026-12-21T11:15:00Z", "target-xyz-999"),
    action(2, "a2", "mute", "2026-12-20T12:00:00Z"),
  ];
  const t = incidentTimeline(reports, audit);
  assert.equal(t.events.length, 4);
  assert.equal(t.events[0].key, "action-1"); // newest first
  assert.equal(t.events[1].key, "report-7");
  assert.equal(t.reportCount, 2);
  assert.equal(t.actionCount, 2);
  assert.equal(t.truncated, false);
  assert.deepEqual(t.groups.map((g) => g.day), ["2026-12-21", "2026-12-20"]);
  assert.equal(t.groups[0].events.length, 2);
  assert.match(t.events[0].detail, /actor-ab… → target-x…/);
  assert.match(t.text, /2026-12-21\n- 11:15 UTC 🛠 ban/);
  assert.match(t.text, /🚩 Report #7 · scam/);
});

test("incident timeline caps at the limit and handles empty input", () => {
  const audit = Array.from({ length: 40 }, (_, i) =>
    action(i + 1, "a1", "ban", `2026-12-21T${String(i % 24).padStart(2, "0")}:00:00Z`));
  const t = incidentTimeline([], audit);
  assert.equal(t.events.length, 30);
  assert.equal(t.truncated, true);

  const empty = incidentTimeline([], []);
  assert.equal(empty.events.length, 0);
  assert.equal(empty.groups.length, 0);
  assert.match(empty.text, /no open reports/i);
});
