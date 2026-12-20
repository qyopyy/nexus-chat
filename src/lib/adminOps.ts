/** Admin Ops — pure analysis helpers for the admin panel. No data access here:
 *  callers pass rows already fetched through the existing staff-gated APIs. */
import type { ActivityDay, Report } from "./adminTools";
import type { AdminAction, AdminUserRow } from "./types";

// ── 1. Health & growth pulse ─────────────────────────────────────────────────
export function growthPulse(days: ActivityDay[]) {
  const sorted = [...days].sort((a, b) => a.day.localeCompare(b.day));
  const sum = (rows: ActivityDay[], k: keyof ActivityDay) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
  const last7 = sorted.slice(-7);
  const prev7 = sorted.slice(-14, -7);
  const pct = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : now > 0 ? 100 : 0);
  const totals = {
    signups: sum(sorted, "signups"),
    messages: sum(sorted, "messages"),
    active: sum(sorted, "active_users"),
  };
  const avgMessages = sorted.length ? totals.messages / sorted.length : 0;
  const lastDay = sorted[sorted.length - 1];
  const anomaly =
    lastDay && avgMessages > 0 && (lastDay.messages > avgMessages * 2 || lastDay.messages < avgMessages * 0.3)
      ? lastDay.messages > avgMessages * 2
        ? "spike"
        : "dip"
      : null;
  const bestDay = sorted.length ? [...sorted].sort((a, b) => b.messages - a.messages)[0] : null;
  return {
    days: sorted.length,
    totals,
    signupTrendPct: pct(sum(last7, "signups"), sum(prev7, "signups")),
    messageTrendPct: pct(sum(last7, "messages"), sum(prev7, "messages")),
    activeTrendPct: pct(sum(last7, "active_users"), sum(prev7, "active_users")),
    messagesPerActive: totals.active > 0 ? Math.round((totals.messages / totals.active) * 10) / 10 : 0,
    avgMessagesPerDay: Math.round(avgMessages),
    anomaly,
    bestDay: bestDay ? { day: bestDay.day, messages: bestDay.messages } : null,
  };
}

// ── 2. Moderation queue triage ───────────────────────────────────────────────
const REASON_WEIGHT: Record<string, number> = {
  scam: 40, hate: 38, nsfw: 36, harassment: 32, impersonation: 28, spam: 18, other: 12,
};
export function reportPriority(report: Report, all: Report[], now = Date.now()) {
  const ageHours = Math.max(0, (now - new Date(report.created_at).getTime()) / 3_600_000);
  const repeatTarget = report.target_user ? all.filter((r) => r.target_user === report.target_user).length : 1;
  const score =
    (REASON_WEIGHT[report.reason] ?? 12) +
    Math.min(30, ageHours) + // older open reports climb the queue
    Math.min(24, (repeatTarget - 1) * 8) +
    (report.details && report.details.length > 40 ? 4 : 0) +
    (report.excerpt ? 2 : 0);
  const bucket = score >= 70 ? "urgent" : score >= 45 ? "high" : "normal";
  return { score: Math.round(score), bucket: bucket as "urgent" | "high" | "normal", ageHours: Math.round(ageHours * 10) / 10, repeatTarget };
}
export function triageQueue(reports: Report[], now = Date.now()) {
  const open = reports.filter((r) => r.status === "open");
  const rows = open
    .map((r) => ({ report: r, ...reportPriority(r, open, now) }))
    .sort((a, b) => b.score - a.score || a.report.created_at.localeCompare(b.report.created_at));
  return {
    rows,
    urgent: rows.filter((r) => r.bucket === "urgent").length,
    high: rows.filter((r) => r.bucket === "high").length,
    oldestHours: rows.length ? Math.max(...rows.map((r) => r.ageHours)) : 0,
    repeatTargets: new Set(rows.filter((r) => r.repeatTarget > 1).map((r) => r.report.target_user)).size,
  };
}

// ── 3. Audit explorer ────────────────────────────────────────────────────────
export function auditSummary(actions: AdminAction[], query = "", now = Date.now()) {
  const q = query.trim().toLowerCase();
  const filtered = q
    ? actions.filter((a) => `${a.action} ${a.actor_id ?? ""} ${a.target_id ?? ""} ${JSON.stringify(a.detail ?? {})}`.toLowerCase().includes(q))
    : actions;
  const byAction = new Map<string, number>();
  const byActor = new Map<string, number>();
  for (const a of filtered) {
    byAction.set(a.action, (byAction.get(a.action) ?? 0) + 1);
    if (a.actor_id) byActor.set(a.actor_id, (byActor.get(a.actor_id) ?? 0) + 1);
  }
  const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, count]) => ({ name, count }));
  return {
    filtered,
    total: filtered.length,
    last24h: filtered.filter((a) => now - new Date(a.created_at).getTime() < 86_400_000).length,
    topActions: top(byAction),
    topActors: top(byActor),
    distinctTargets: new Set(filtered.map((a) => a.target_id).filter(Boolean)).size,
  };
}

// ── 4. Member risk lookup ────────────────────────────────────────────────────
export function memberRisk(user: AdminUserRow, now = Date.now()) {
  const ageDays = Math.max(0, (now - new Date(user.created_at).getTime()) / 86_400_000);
  const banned = !!user.banned_until && (user.banned_until === "infinity" || new Date(user.banned_until).getTime() > now);
  const muted = !!user.muted_until && (user.muted_until === "infinity" || new Date(user.muted_until).getTime() > now);
  const velocity = ageDays > 0 ? user.message_count / ageDays : user.message_count;
  const signals: string[] = [];
  let score = 0;
  if (banned) { score += 45; signals.push("Currently banned"); }
  if (muted) { score += 25; signals.push("Currently muted"); }
  if (ageDays < 1) { score += 20; signals.push("Account under a day old"); }
  else if (ageDays < 7) { score += 10; signals.push("Account under a week old"); }
  if (velocity > 200) { score += 20; signals.push(`Very high message velocity (${Math.round(velocity)}/day)`); }
  else if (velocity > 80) { score += 10; signals.push(`High message velocity (${Math.round(velocity)}/day)`); }
  if (user.message_count === 0 && ageDays > 30) signals.push("Dormant account (no messages)");
  const level = score >= 60 ? "high" : score >= 30 ? "watch" : "low";
  return { score, level: level as "high" | "watch" | "low", signals, ageDays: Math.round(ageDays * 10) / 10, velocity: Math.round(velocity * 10) / 10, banned, muted };
}

// ── 5. Storage & usage watch ─────────────────────────────────────────────────
export function usageWatch(stats: Record<string, number> | null) {
  const get = (k: string) => (stats && Number.isFinite(stats[k]) ? stats[k] : null);
  const users = get("users");
  const messages24h = get("messages_24h");
  const new7d = get("new_users_7d");
  const openReports = get("open_reports");
  const banned = get("banned");
  const flags: string[] = [];
  const reportsPer1000 = users && openReports !== null ? Math.round((openReports / users) * 1000 * 10) / 10 : null;
  if (reportsPer1000 !== null && reportsPer1000 > 20) flags.push("Open reports are high for the member count — work the triage queue.");
  if (users && banned !== null && banned / users > 0.05) flags.push("Over 5% of accounts are banned — check for a spam wave or over-broad bans.");
  if (users && new7d !== null && new7d / users > 0.25) flags.push("Signups surged this week (>25% of all members) — watch new-account abuse.");
  if (!flags.length) flags.push("No usage red flags from the available stats.");
  return {
    users, messages24h, new7d, openReports, banned,
    messagesPerUser24h: users && messages24h !== null ? Math.round((messages24h / users) * 100) / 100 : null,
    projectedMessages30d: messages24h !== null ? messages24h * 30 : null,
    growthPct7d: users && new7d !== null ? Math.round((new7d / users) * 1000) / 10 : null,
    reportsPer1000,
    bannedPct: users && banned !== null ? Math.round((banned / users) * 1000) / 10 : null,
    flags,
    missing: ["users", "messages_24h", "new_users_7d", "open_reports", "banned"].filter((k) => get(k) === null),
  };
}
