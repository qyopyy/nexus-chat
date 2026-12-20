/** Admin Ops, round two — four more pure, read-only analysis helpers for the
 *  staff panel. No data access here: callers pass rows already fetched
 *  through the existing staff-gated APIs (same contract as adminOps.ts).
 *  Every number is derived from the inputs; where daily aggregates only
 *  support an approximation, the result says so instead of inventing one. */
import type { ActivityDay, Report } from "./adminTools";
import type { AdminAction } from "./types";

const HOUR = 3_600_000;
const DAY = 86_400_000;
const round1 = (n: number) => Math.round(n * 10) / 10;
const ageHours = (iso: string, now: number) => Math.max(0, (now - new Date(iso).getTime()) / HOUR);
const shortId = (id: string | null | undefined) => (id ? (id.length > 10 ? `${id.slice(0, 8)}…` : id) : "—");

// ── 1. Queue SLA & reason mix ────────────────────────────────────────────────
/** Open-report mix by reason, SLA breaches, and how long the queue would
 *  take to clear if staff keep acting at the last-24h audit rate. The
 *  estimate assumes every admin action resolves one report, so treat it as
 *  a pace indicator, not a promise. */
export function queueSla(reports: Report[], audit: AdminAction[], now = Date.now()) {
  const open = reports.filter((r) => r.status === "open");
  const byReasonMap = new Map<string, { reason: string; count: number; oldestAt: string; oldestHours: number }>();
  for (const r of open) {
    const age = ageHours(r.created_at, now);
    const row = byReasonMap.get(r.reason) ?? { reason: r.reason, count: 0, oldestAt: r.created_at, oldestHours: 0 };
    row.count += 1;
    if (age > row.oldestHours) { row.oldestHours = age; row.oldestAt = r.created_at; }
    byReasonMap.set(r.reason, row);
  }
  const byReason = [...byReasonMap.values()]
    .map((row) => ({
      ...row,
      oldestHours: round1(row.oldestHours),
      sharePct: open.length ? round1((row.count / open.length) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count || b.oldestHours - a.oldestHours);

  const ages = open.map((r) => ageHours(r.created_at, now)).sort((a, b) => a - b);
  const medianAgeHours = ages.length
    ? round1(ages.length % 2 ? ages[(ages.length - 1) / 2] : (ages[ages.length / 2 - 1] + ages[ages.length / 2]) / 2)
    : 0;

  const actions24h = audit.filter((a) => now - new Date(a.created_at).getTime() < DAY && new Date(a.created_at).getTime() <= now).length;
  const actionsPerHour = round1(actions24h / 24);
  // Null when there is a queue but no recent pace to extrapolate from.
  const estClearHours = open.length === 0 ? 0 : actions24h > 0 ? round1((open.length * 24) / actions24h) : null;

  const breach24 = ages.filter((h) => h > 24).length;
  const breach72 = ages.filter((h) => h > 72).length;
  const verdict =
    open.length === 0
      ? "Queue clear — nothing waiting on staff."
      : breach72 > 0
        ? `${breach72} report(s) have waited over 72 hours — clear those before anything newer.`
        : breach24 > 0
          ? `${breach24} report(s) are past the 24-hour mark — work the oldest first.`
          : estClearHours === null
            ? "No admin actions in the last 24 hours, so there is no pace to estimate a clear time from."
            : `At the last-24h pace the queue clears in roughly ${estClearHours} hour(s), if every action resolves a report.`;

  return {
    open: open.length,
    byReason,
    topReason: byReason[0] ?? null,
    medianAgeHours,
    oldestHours: ages.length ? round1(ages[ages.length - 1]) : 0,
    breach24,
    breach72,
    withinSlaPct: open.length ? round1(((open.length - breach24) / open.length) * 100) : 100,
    actions24h,
    actionsPerHour,
    estClearHours,
    verdict,
  };
}

// ── 2. Staff activity board ──────────────────────────────────────────────────
/** Who has been doing the moderating: per-actor volume (24h / 7d / whole
 *  fetched window), reach, favourite action and last activity, plus a
 *  concentration warning when one person carries most of the load. */
export function staffActivity(audit: AdminAction[], now = Date.now()) {
  type Row = {
    actorId: string | null;
    total: number;
    last24h: number;
    last7d: number;
    targets: Set<string>;
    actions: Map<string, number>;
    lastActiveAt: string;
  };
  const byActor = new Map<string, Row>();
  for (const a of audit) {
    const key = a.actor_id ?? "__unknown__";
    const row = byActor.get(key) ?? {
      actorId: a.actor_id, total: 0, last24h: 0, last7d: 0,
      targets: new Set<string>(), actions: new Map<string, number>(), lastActiveAt: a.created_at,
    };
    const age = now - new Date(a.created_at).getTime();
    row.total += 1;
    if (age < DAY) row.last24h += 1;
    if (age < 7 * DAY) row.last7d += 1;
    if (a.target_id) row.targets.add(a.target_id);
    row.actions.set(a.action, (row.actions.get(a.action) ?? 0) + 1);
    if (a.created_at > row.lastActiveAt) row.lastActiveAt = a.created_at;
    byActor.set(key, row);
  }

  const totalActions = audit.length;
  const actors = [...byActor.values()]
    .map((row) => {
      const top = [...row.actions.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
      return {
        actorId: row.actorId,
        total: row.total,
        last24h: row.last24h,
        last7d: row.last7d,
        sharePct: totalActions ? round1((row.total / totalActions) * 100) : 0,
        distinctTargets: row.targets.size,
        topAction: top ? { name: top[0], count: top[1] } : null,
        lastActiveAt: row.lastActiveAt,
        hoursSinceActive: round1(ageHours(row.lastActiveAt, now)),
      };
    })
    .sort((a, b) => b.total - a.total || b.lastActiveAt.localeCompare(a.lastActiveAt));

  const top = actors[0] ?? null;
  const concentrationWarning = !!top && top.sharePct > 60;
  const active24h = actors.filter((a) => a.last24h > 0).length;
  const verdict =
    totalActions === 0
      ? "No admin actions in the fetched window yet."
      : concentrationWarning
        ? `One staff member did ${top!.sharePct}% of all actions — share the load before they burn out or go away.`
        : active24h === 0
          ? "Nobody has acted in the last 24 hours."
          : `${active24h} staff member(s) acted in the last 24 hours; the load looks shared.`;

  return {
    actors,
    totalActions,
    actorCount: actors.length,
    active24h,
    actions24h: actors.reduce((s, a) => s + a.last24h, 0),
    actions7d: actors.reduce((s, a) => s + a.last7d, 0),
    concentrationWarning,
    topSharePct: top ? top.sharePct : 0,
    verdict,
  };
}

// ── 3. Stickiness & cohort health ────────────────────────────────────────────
/** Engagement quality from daily aggregates. Honest limits: admin_activity
 *  gives per-day active counts, not distinct weekly users, so true DAU/WAU
 *  stickiness cannot be computed — instead this returns the range it must
 *  fall in (weekly distinct users sit between the busiest day and the sum
 *  of daily actives) plus proxies that the aggregates do support. */
export function stickiness(days: ActivityDay[], stats: Record<string, number> | null = null) {
  const sorted = [...days].sort((a, b) => a.day.localeCompare(b.day));
  const last7 = sorted.slice(-7);
  const prev7 = sorted.slice(-14, -7);
  const sum = (rows: ActivityDay[], k: "signups" | "messages" | "active_users") =>
    rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);

  const active7 = sum(last7, "active_users");
  const avgActivePerDay = last7.length ? round1(active7 / last7.length) : 0;
  const peakActive = last7.length ? Math.max(...last7.map((d) => d.active_users || 0)) : 0;
  const quietFloor = avgActivePerDay / 2;
  const quietDays = sorted.filter((d) => (d.active_users || 0) < quietFloor).map((d) => d.day);

  // Stickiness bounds: avg daily active ÷ weekly distinct actives, where the
  // weekly distinct count is somewhere in [peak day, sum of daily actives].
  const stickinessLowPct = active7 > 0 ? round1((avgActivePerDay / active7) * 100) : null;
  const stickinessHighPct = peakActive > 0 ? round1((avgActivePerDay / peakActive) * 100) : null;

  const signups7 = sum(last7, "signups");
  const avgSignupsPerDay = last7.length ? round1(signups7 / last7.length) : 0;
  // Proxy, not a true conversion rate: daily aggregates can't say whether a
  // specific signup came back, only how big the newcomer inflow is next to
  // the daily active core.
  const newcomersPer100Actives = avgActivePerDay > 0 ? round1((avgSignupsPerDay / avgActivePerDay) * 100) : null;
  const activesPerSignup = avgSignupsPerDay > 0 ? round1(avgActivePerDay / avgSignupsPerDay) : null;

  const depth = (rows: ActivityDay[]) => {
    const active = sum(rows, "active_users");
    return active > 0 ? sum(rows, "messages") / active : null;
  };
  const depthNow = depth(last7);
  const depthBefore = depth(prev7);
  const messageDepth = depthNow === null ? null : round1(depthNow);
  const messageDepthTrendPct =
    depthNow !== null && depthBefore !== null && depthBefore > 0
      ? Math.round(((depthNow - depthBefore) / depthBefore) * 100)
      : null;

  const users = stats && Number.isFinite(stats.users) && stats.users > 0 ? stats.users : null;
  const dailyActiveSharePct = users && avgActivePerDay > 0 ? round1((avgActivePerDay / users) * 100) : null;

  const verdicts: string[] = [];
  if (!sorted.length || active7 === 0) {
    verdicts.push("Not enough activity data yet to judge stickiness — check back once a few days have logged.");
  } else {
    if (stickinessHighPct !== null) {
      verdicts.push(
        stickinessHighPct >= 70
          ? `A typical day reaches ${stickinessHighPct}% of the week's busiest day — the core shows up consistently.`
          : stickinessHighPct >= 40
            ? `A typical day reaches ${stickinessHighPct}% of the week's busiest day — activity is uneven across the week.`
            : `A typical day reaches only ${stickinessHighPct}% of the week's busiest day — most activity lands on spike days.`,
      );
    }
    if (newcomersPer100Actives !== null) {
      verdicts.push(
        newcomersPer100Actives >= 25
          ? `New signups run at ${newcomersPer100Actives} per 100 daily actives — onboarding quality matters a lot right now.`
          : newcomersPer100Actives >= 5
            ? `New signups run at ${newcomersPer100Actives} per 100 daily actives — a healthy inflow next to the returning core.`
            : `New signups run at only ${newcomersPer100Actives} per 100 daily actives — growth is mostly the existing core returning.`,
      );
    }
    if (messageDepthTrendPct !== null) {
      verdicts.push(
        messageDepthTrendPct >= 10
          ? `Messages per active user are up ${messageDepthTrendPct}% vs the week before — people are talking more, not just showing up.`
          : messageDepthTrendPct <= -10
            ? `Messages per active user are down ${Math.abs(messageDepthTrendPct)}% vs the week before — visits are getting quieter.`
            : "Messages per active user are roughly flat vs the week before.",
      );
    }
    if (quietDays.length) {
      verdicts.push(`${quietDays.length} quiet day(s) in the window had under half the usual active users (${quietDays.join(", ")}).`);
    }
    if (dailyActiveSharePct !== null) {
      verdicts.push(`About ${dailyActiveSharePct}% of all members are active on a typical day.`);
    }
  }

  return {
    days: sorted.length,
    avgActivePerDay,
    peakActive,
    weeklyActiveSum: active7,
    stickinessLowPct,
    stickinessHighPct,
    signups7,
    avgSignupsPerDay,
    newcomersPer100Actives,
    activesPerSignup,
    messageDepth,
    messageDepthTrendPct,
    quietDays,
    quietDayCount: quietDays.length,
    dailyActiveSharePct,
    verdicts,
  };
}

// ── 4. Incident timeline ─────────────────────────────────────────────────────
export type IncidentEvent = {
  key: string;
  kind: "report" | "action";
  at: string;
  day: string;
  title: string;
  detail: string;
};

/** Open reports and admin actions merged into one newest-first feed,
 *  grouped by (UTC) day, with a copy-ready text export for handovers or
 *  incident notes. Read-only: it only restates rows staff can already see. */
export function incidentTimeline(reports: Report[], audit: AdminAction[], limit = 30) {
  const clip = (s: string | null | undefined, n = 120) => {
    const t = (s ?? "").trim().replace(/\s+/g, " ");
    return t.length > n ? `${t.slice(0, n - 1)}…` : t;
  };
  const events: IncidentEvent[] = [
    ...reports
      .filter((r) => r.status === "open")
      .map((r) => ({
        key: `report-${r.id}`,
        kind: "report" as const,
        at: r.created_at,
        day: r.created_at.slice(0, 10),
        title: `Report #${r.id} · ${r.reason}`,
        detail: [clip(r.excerpt) || clip(r.details), r.target_user ? `target ${shortId(r.target_user)}` : ""]
          .filter(Boolean)
          .join(" · "),
      })),
    ...audit.map((a) => ({
      key: `action-${a.id}`,
      kind: "action" as const,
      at: a.created_at,
      day: a.created_at.slice(0, 10),
      title: a.action,
      detail: `${shortId(a.actor_id)} → ${shortId(a.target_id)}`,
    })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at) || a.key.localeCompare(b.key))
    .slice(0, Math.max(0, limit));

  const groups: { day: string; events: IncidentEvent[] }[] = [];
  for (const e of events) {
    const last = groups[groups.length - 1];
    if (last && last.day === e.day) last.events.push(e);
    else groups.push({ day: e.day, events: [e] });
  }

  const text = groups.length
    ? [
        "Nexus incident timeline (newest first)",
        ...groups.flatMap((g) => [
          "",
          g.day,
          ...g.events.map((e) => `- ${e.at.slice(11, 16)} UTC ${e.kind === "report" ? "🚩" : "🛠"} ${e.title}${e.detail ? ` — ${e.detail}` : ""}`),
        ]),
      ].join("\n")
    : "Nexus incident timeline: no open reports or admin actions in the fetched window.";

  return {
    events,
    groups,
    reportCount: events.filter((e) => e.kind === "report").length,
    actionCount: events.filter((e) => e.kind === "action").length,
    truncated: reports.filter((r) => r.status === "open").length + audit.length > events.length,
    text,
  };
}
