"use client";

import { useMemo, useState } from "react";
import { HeartPulse, History, Timer, Users } from "lucide-react";
import type { ActivityDay, Report } from "@/lib/adminTools";
import { incidentTimeline, queueSla, staffActivity, stickiness } from "@/lib/adminOps2";
import type { AdminAction } from "@/lib/types";

/**
 * Admin Ops Extra — four more read-only staff tools (queue SLA & reason mix,
 * staff activity board, stickiness & cohort health, incident timeline) on
 * data AdminOps already fetched. Props only: no fetching, no mutations.
 * Rendered inside the rank-gated admin panel; the rank check is repeated
 * here as defence in depth.
 */
export default function AdminOpsExtra({ rank, stats, days, reports, audit }: { rank: number; stats: Record<string, number> | null; days: ActivityDay[]; reports: Report[]; audit: AdminAction[] }) {
  const sla = useMemo(() => queueSla(reports, audit), [reports, audit]);
  const staff = useMemo(() => staffActivity(audit), [audit]);
  const sticky = useMemo(() => stickiness(days, stats), [days, stats]);
  const timeline = useMemo(() => incidentTimeline(reports, audit), [reports, audit]);
  const [copied, setCopied] = useState(false);

  if (rank < 2) return <p className="text-sub">Staff only.</p>;

  const section = "rounded-2xl border border-line bg-side p-4";
  const head = (icon: React.ReactNode, title: string, sub: string) => (
    <div className="mb-3">
      <div className="flex items-center gap-2">{icon}<h3 className="font-semibold">{title}</h3></div>
      <p className="mt-0.5 text-sm text-sub">{sub}</p>
    </div>
  );
  const stat = (label: string, value: React.ReactNode) => (
    <div className="rounded-xl bg-rail px-3 py-3">
      <div className="text-[11px] font-semibold tracking-wide text-sub uppercase">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
    </div>
  );
  const shortId = (id: string | null) => (id ? (id.length > 10 ? `${id.slice(0, 8)}…` : id) : "System / unknown");
  const ago = (hours: number) => (hours < 1 ? "just now" : hours < 48 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`);

  return (
    <div className="space-y-5">
      {/* 1. Queue SLA & reason mix */}
      <section className={section}>
        {head(<Timer className="size-4 text-sub" />, "Queue SLA & reason mix", "What the open queue is made of, how long it has waited, and how fast it clears at the recent staff pace.")}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stat("Open reports", sla.open)}
          {stat("Within 24h SLA", `${sla.withinSlaPct}%`)}
          {stat("Past 24h / 72h", `${sla.breach24} / ${sla.breach72}`)}
          {stat("Median wait", sla.open ? `${sla.medianAgeHours}h` : "—")}
          {stat("Oldest wait", sla.open ? `${sla.oldestHours}h` : "—")}
          {stat("Staff actions 24h", sla.actions24h)}
          {stat("Est. clear time", sla.estClearHours === null ? "No pace yet" : sla.open === 0 ? "Clear 🎉" : `~${sla.estClearHours}h`)}
          {stat("Top reason", sla.topReason ? `${sla.topReason.reason} · ${sla.topReason.sharePct}%` : "—")}
        </div>
        <ul className="mt-3 space-y-1.5">
          {sla.byReason.map((row) => (
            <li key={row.reason} className="rounded-lg bg-rail px-3 py-2 text-sm">
              <div className="flex items-center gap-2">
                <b className="capitalize">{row.reason}</b>
                <span className="text-sub">{row.count} open · {row.sharePct}% of queue</span>
                <span className={row.oldestHours > 72 ? "ml-auto font-bold text-red-400" : row.oldestHours > 24 ? "ml-auto font-bold text-amber-300" : "ml-auto text-sub"}>
                  oldest {row.oldestHours}h
                </span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-hover" aria-hidden>
                <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, row.sharePct)}%` }} />
              </div>
            </li>
          ))}
          {sla.byReason.length === 0 && <li className="text-sm text-sub">🎉 No open reports — the queue is clear.</li>}
        </ul>
        <p className={`mt-2 text-sm ${sla.breach72 > 0 ? "text-red-400" : sla.breach24 > 0 ? "text-amber-300" : "text-sub"}`}>{sla.verdict}</p>
        <p className="mt-1 text-xs text-sub">Clear-time estimate assumes each admin action resolves one report — a pace indicator, not a promise.</p>
      </section>

      {/* 2. Staff activity board */}
      <section className={section}>
        {head(<Users className="size-4 text-sub" />, "Staff activity board", "Who has been moderating, how much, and whether the load is shared.")}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stat("Actions in window", staff.totalActions)}
          {stat("Actions 24h / 7d", `${staff.actions24h} / ${staff.actions7d}`)}
          {stat("Staff active 24h", staff.active24h)}
          {stat("Busiest share", staff.totalActions ? `${staff.topSharePct}%` : "—")}
        </div>
        {staff.concentrationWarning && (
          <p className="mt-2 text-sm text-amber-300">⚠️ One staff member did {staff.topSharePct}% of all actions — share the load before they burn out or go away.</p>
        )}
        <ul className="mt-3 space-y-1.5">
          {staff.actors.slice(0, 8).map((a) => (
            <li key={a.actorId ?? "unknown"} className="rounded-lg bg-rail px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <b className="font-mono text-[13px]">{shortId(a.actorId)}</b>
                <span className="text-sub">{a.total} actions · {a.sharePct}% · {a.distinctTargets} target(s)</span>
                <span className="ml-auto text-xs text-sub">last active {ago(a.hoursSinceActive)}</span>
              </div>
              <div className="mt-1 text-xs text-sub">
                24h: {a.last24h} · 7d: {a.last7d}
                {a.topAction ? ` · mostly “${a.topAction.name}” ×${a.topAction.count}` : ""}
              </div>
            </li>
          ))}
          {staff.actors.length === 0 && <li className="text-sm text-sub">No admin actions in the fetched window yet.</li>}
        </ul>
        {!staff.concentrationWarning && <p className="mt-2 text-sm text-sub">{staff.verdict}</p>}
      </section>

      {/* 3. Stickiness & cohort health */}
      <section className={section}>
        {head(<HeartPulse className="size-4 text-sub" />, "Stickiness & cohort health", "How consistently members show up and talk, from daily activity. Daily aggregates can't give exact DAU/WAU, so stickiness is shown as the honest range it falls in.")}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stat("Avg active / day", sticky.avgActivePerDay || "—")}
          {stat("Busiest day (7d)", sticky.peakActive || "—")}
          {stat("Stickiness range", sticky.stickinessLowPct !== null && sticky.stickinessHighPct !== null ? `${sticky.stickinessLowPct}–${sticky.stickinessHighPct}%` : "—")}
          {stat("Active share of members", sticky.dailyActiveSharePct !== null ? `${sticky.dailyActiveSharePct}%` : "—")}
          {stat("Signups (7d)", sticky.signups7)}
          {stat("Newcomers / 100 actives", sticky.newcomersPer100Actives ?? "—")}
          {stat("Msgs / active (7d)", sticky.messageDepth ?? "—")}
          {stat("Quiet days", sticky.quietDayCount)}
        </div>
        <ul className="mt-3 space-y-1.5">
          {sticky.verdicts.map((v) => <li key={v} className="rounded-lg bg-rail px-3 py-2 text-sm">{v}</li>)}
        </ul>
        <p className="mt-2 text-xs text-sub">
          Stickiness = average daily actives ÷ weekly distinct actives. Weekly distinct users aren't in the daily
          aggregates, so the range runs from “every daily active is a different person” to “the same core as the busiest day”.
          Newcomers per 100 actives is a proxy for signup pressure, not a tracked conversion rate.
        </p>
      </section>

      {/* 4. Incident timeline */}
      <section className={section}>
        {head(<History className="size-4 text-sub" />, "Incident timeline", "Open reports and admin actions in one newest-first feed — copy it into a handover or incident note.")}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stat("Events shown", timeline.events.length)}
          {stat("Open reports", timeline.reportCount)}
          {stat("Admin actions", timeline.actionCount)}
          {stat("Days covered", timeline.groups.length)}
        </div>
        <div className="mt-3 space-y-3">
          {timeline.groups.map((g) => (
            <div key={g.day}>
              <div className="mb-1.5 text-[11px] font-semibold tracking-wide text-sub uppercase">{g.day}</div>
              <ul className="space-y-1.5">
                {g.events.map((e) => (
                  <li key={e.key} className="flex items-center gap-2 rounded-lg bg-rail px-3 py-2 text-sm">
                    <span aria-hidden>{e.kind === "report" ? "🚩" : "🛠"}</span>
                    <span className="shrink-0 text-xs text-sub tabular-nums">{e.at.slice(11, 16)} UTC</span>
                    <span className="min-w-0 flex-1 truncate">
                      <b>{e.title}</b>
                      {e.detail ? <span className="text-sub"> — {e.detail}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {timeline.events.length === 0 && <p className="text-sm text-sub">Nothing to show — no open reports or admin actions in the fetched window.</p>}
        </div>
        {timeline.truncated && <p className="mt-2 text-xs text-sub">Showing the newest {timeline.events.length} events; older ones are in the Reports and Audit tabs.</p>}
        <button
          type="button"
          className="mt-3 rounded-lg bg-hover px-3 py-1.5 text-xs font-semibold"
          onClick={() => { void navigator.clipboard?.writeText(timeline.text); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
        >
          {copied ? "Copied ✓" : "Copy timeline as text"}
        </button>
      </section>
    </div>
  );
}
