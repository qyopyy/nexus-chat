/** Admin shift briefing — pure synthesis of data AdminOps already fetched.
 *  Read-only: turns pulse/triage/audit/usage into a copy-ready handover. */
import { auditSummary, growthPulse, triageQueue, usageWatch } from "./adminOps.ts";
import type { ActivityDay, Report } from "./adminTools";
import type { AdminAction } from "./types";

export type BriefInput = {
  stats: Record<string, number> | null;
  days: ActivityDay[];
  reports: Report[];
  audit: AdminAction[];
  now?: number;
};

export function shiftBrief({ stats, days, reports, audit, now = Date.now() }: BriefInput) {
  const pulse = growthPulse(days);
  const queue = triageQueue(reports, now);
  const auditView = auditSummary(audit, "", now);
  const usage = usageWatch(stats);

  // 0–100 "how much attention does Nexus need right now" score.
  let attention = 0;
  attention += Math.min(40, queue.urgent * 14 + queue.high * 6);
  attention += queue.oldestHours > 72 ? 15 : queue.oldestHours > 24 ? 8 : 0;
  attention += pulse.anomaly ? 12 : 0;
  attention += usage.flags.some((f) => !f.startsWith("No usage")) ? 10 : 0;
  attention += auditView.last24h > 40 ? 8 : 0;
  attention = Math.min(100, attention);
  const level = attention >= 55 ? "hot" : attention >= 25 ? "watch" : "calm";

  const actions: string[] = [];
  if (queue.urgent > 0) actions.push(`Work ${queue.urgent} urgent report(s) first — top of the triage queue.`);
  if (queue.repeatTargets > 0) actions.push(`Review ${queue.repeatTargets} account(s) with multiple open reports.`);
  if (queue.oldestHours > 24) actions.push(`Oldest open report is ${Math.round(queue.oldestHours)}h old — clear or escalate it.`);
  if (pulse.anomaly) actions.push(`Message volume ${pulse.anomaly === "spike" ? "spiked" : "dipped"} vs the 14-day average — sanity-check Overview.`);
  if (auditView.last24h === 0 && queue.rows.length > 0) actions.push("No admin actions in 24h while reports are open — someone should pick up the queue.");
  if (!actions.length) actions.push("Nothing urgent. Keep an eye on the queue and enjoy the quiet.");

  const date = new Date(now).toISOString().slice(0, 10);
  const lines = [
    `Nexus shift briefing — ${date} (${level.toUpperCase()}, attention ${attention}/100)`,
    `Members ${usage.users ?? "—"} · messages/24h ${usage.messages24h ?? "—"} · new this week ${usage.new7d ?? "—"}`,
    `Trends (7d vs prior): signups ${pulse.signupTrendPct}% · messages ${pulse.messageTrendPct}% · active ${pulse.activeTrendPct}%`,
    `Reports: ${queue.rows.length} open (${queue.urgent} urgent, ${queue.high} high, oldest ${Math.round(queue.oldestHours)}h)`,
    `Admin actions: ${auditView.last24h} in 24h${auditView.topActions[0] ? ` · most common: ${auditView.topActions[0].name} ×${auditView.topActions[0].count}` : ""}`,
    "",
    "Next actions:",
    ...actions.map((a) => `- ${a}`),
  ];
  return { attention, level: level as "calm" | "watch" | "hot", actions, text: lines.join("\n"), pulse, queue, auditView, usage };
}
