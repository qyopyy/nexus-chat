import assert from "node:assert/strict";
import test from "node:test";
import { auditSummary, growthPulse, memberRisk, reportPriority, triageQueue, usageWatch } from "./adminOps.ts";
import type { Report } from "./adminTools.ts";
import type { AdminAction, AdminUserRow } from "./types.ts";

const day = (d: string, signups: number, messages: number, active: number) => ({ day: d, signups, messages, active_users: active });

test("growth pulse compares last 7 days with the week before", () => {
  const days = [
    ...Array.from({ length: 7 }, (_, i) => day(`2026-12-${String(i + 1).padStart(2, "0")}`, 1, 100, 10)),
    ...Array.from({ length: 7 }, (_, i) => day(`2026-12-${String(i + 8).padStart(2, "0")}`, 2, 150, 15)),
  ];
  const p = growthPulse(days);
  assert.equal(p.signupTrendPct, 100);
  assert.equal(p.messageTrendPct, 50);
  assert.equal(p.messagesPerActive, 10);
  assert.equal(p.anomaly, null);
});

test("triage puts old repeat-target scam reports first", () => {
  const now = new Date("2026-12-20T12:00:00Z").getTime();
  const mk = (id: number, reason: Report["reason"], created: string, target: string): Report => ({
    id, reporter_id: "r1", target_user: target, message_id: null, conversation_id: null, excerpt: "x",
    reason, details: "d".repeat(50), status: "open", resolved_by: null, resolved_at: null, resolution: null, created_at: created,
  });
  const reports = [mk(1, "spam", "2026-12-20T11:00:00Z", "u1"), mk(2, "scam", "2026-12-18T12:00:00Z", "u2"), mk(3, "scam", "2026-12-19T12:00:00Z", "u2")];
  const q = triageQueue(reports, now);
  assert.equal(q.rows[0].report.id, 2);
  assert.equal(q.rows[0].bucket, "urgent");
  assert.equal(q.repeatTargets, 1);
  assert.ok(reportPriority(reports[1], reports, now).score > reportPriority(reports[0], reports, now).score);
});

test("audit summary filters and ranks actions and actors", () => {
  const now = new Date("2026-12-20T12:00:00Z").getTime();
  const actions: AdminAction[] = [
    { id: 1, actor_id: "a1", target_id: "u1", action: "ban", detail: {}, created_at: "2026-12-20T10:00:00Z" },
    { id: 2, actor_id: "a1", target_id: "u2", action: "ban", detail: {}, created_at: "2026-12-18T10:00:00Z" },
    { id: 3, actor_id: "a2", target_id: "u1", action: "mute", detail: {}, created_at: "2026-12-20T11:00:00Z" },
  ];
  const s = auditSummary(actions, "ban", now);
  assert.equal(s.total, 2);
  assert.equal(s.last24h, 1);
  assert.deepEqual(s.topActions[0], { name: "ban", count: 2 });
  assert.equal(auditSummary(actions, "", now).distinctTargets, 2);
});

test("member risk flags banned new high-velocity accounts", () => {
  const now = new Date("2026-12-20T12:00:00Z").getTime();
  const user: AdminUserRow = {
    id: "u1", username: "x", display_name: "X", avatar_color: "#000", avatar_url: null, site_role: "member",
    banned_until: "infinity", ban_reason: "spam", muted_until: null, created_at: "2026-12-20T00:00:00Z", email: null, message_count: 500,
  };
  const r = memberRisk(user, now);
  assert.equal(r.level, "high");
  assert.ok(r.signals.some((s) => s.includes("banned")));
  const calm = memberRisk({ ...user, banned_until: null, created_at: "2025-01-01T00:00:00Z", message_count: 100 }, now);
  assert.equal(calm.level, "low");
});

test("usage watch derives ratios and degrades with missing stats", () => {
  const w = usageWatch({ users: 1000, messages_24h: 5000, new_users_7d: 300, open_reports: 30, banned: 10 });
  assert.equal(w.messagesPerUser24h, 5);
  assert.equal(w.projectedMessages30d, 150000);
  assert.equal(w.reportsPer1000, 30);
  assert.ok(w.flags.length >= 2);
  const empty = usageWatch(null);
  assert.equal(empty.users, null);
  assert.equal(empty.missing.length, 5);
});
