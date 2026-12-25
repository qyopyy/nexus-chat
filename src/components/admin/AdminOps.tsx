"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, ClipboardList, Download, Flag, Gauge, MoonStar, NotebookPen, ScrollText, Search, ShieldAlert } from "lucide-react";
import { adminStats, auditLog, listUsers } from "@/lib/admin";
import { activity, downloadCsv, listReports, type ActivityDay, type Report } from "@/lib/adminTools";
import { auditSummary, growthPulse, memberRisk, triageQueue, usageWatch } from "@/lib/adminOps";
import { shiftBrief } from "@/lib/adminBrief";
import { dormantMembers, dormantSummary } from "@/lib/dormantWatch";
import { addShiftNote, parseShiftNotes, shiftNotesDigest, type ShiftNote } from "@/lib/shiftNotes";
import { addWatch, loadWatchlist, removeWatch, saveWatchlist, type WatchEntry } from "@/lib/watchlist";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/store/app";
import AdminOpsExtra from "./AdminOpsExtra";
import AdminNightly from "./AdminNightly";
import AdminPower from "./AdminPower";
import { PingTesterPanel } from "@/components/PingTesterPanel";
import type { AdminAction, AdminUserRow } from "@/lib/types";

/**
 * Admin Ops — five staff tools on existing data. Rendered only inside
 * AdminPanel, which already requires rank >= 2; the rank check is repeated
 * here as defence in depth. Read-only: actions happen in their own tabs.
 */
export default function AdminOps({ rank, onOpen }: { rank: number; onOpen: (tab: "members" | "reports" | "audit" | "overview") => void }) {
  const [stats, setStats] = useState<Record<string, number> | null>(null);
  const [days, setDays] = useState<ActivityDay[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [audit, setAudit] = useState<AdminAction[]>([]);
  const [auditQuery, setAuditQuery] = useState("");
  const [memberQuery, setMemberQuery] = useState("");
  const [members, setMembers] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const [s, d, r, a] = await Promise.all([adminStats(), activity(14), listReports("open"), auditLog()]);
    setStats(s); setDays(d); setReports(r); setAudit(a);
    setLoading(false);
  }, []);
  useEffect(() => { if (rank >= 2) void load(); }, [rank, load]);

  const pulse = useMemo(() => growthPulse(days), [days]);
  const queue = useMemo(() => triageQueue(reports), [reports]);
  const auditView = useMemo(() => auditSummary(audit, auditQuery), [audit, auditQuery]);
  const usage = useMemo(() => usageWatch(stats), [stats]);
  const brief = useMemo(() => shiftBrief({ stats, days, reports, audit }), [stats, days, reports, audit]);
  const [copied, setCopied] = useState(false);

  // 1.42.0 — shift notes (on-device) folded into the handover copy.
  const myName = useApp((s) => (s.userId ? s.profiles[s.userId]?.username ?? "staff" : "staff"));
  const [notes, setNotes] = useState<ShiftNote[]>(() => {
    try { return parseShiftNotes(localStorage.getItem("nexus.shiftNotes.v1")); } catch { return []; }
  });
  const [noteText, setNoteText] = useState("");
  const saveNotes = (next: ShiftNote[]) => {
    setNotes(next);
    try { localStorage.setItem("nexus.shiftNotes.v1", JSON.stringify(next)); } catch { /* ignore */ }
  };
  const notesDigest = useMemo(() => shiftNotesDigest(notes, Date.now()), [notes]);

  // 1.98.0 — staff watchlist (device-local): members to keep an eye on,
  // with open-report counts from the live queue.
  const [watch, setWatch] = useState<WatchEntry[]>(() => loadWatchlist());
  const [watchQuery, setWatchQuery] = useState("");
  const saveWatch = (next: WatchEntry[]) => {
    setWatch(next);
    saveWatchlist(next);
  };
  const watchMatches = useMemo(() => {
    const q = watchQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    return members.filter((m) => m.username.toLowerCase().includes(q) || (m.display_name ?? "").toLowerCase().includes(q)).slice(0, 6);
  }, [watchQuery, members]);

  // 1.42.0 — dormant members watch: directory + presence heartbeats.
  const [presence, setPresence] = useState<Map<string, number> | null>(null);
  useEffect(() => {
    if (rank < 2) return;
    let live = true;
    void (async () => {
      const [users, pres] = await Promise.all([
        listUsers(""),
        supabase.from("user_presence").select("user_id, updated_at").limit(2000),
      ]);
      if (!live) return;
      setMembers((prev) => (prev.length ? prev : users));
      const map = new Map<string, number>();
      for (const r of (pres.data ?? []) as { user_id: string; updated_at: string }[]) {
        const t = Date.parse(r.updated_at);
        if (Number.isFinite(t)) map.set(r.user_id, Math.max(map.get(r.user_id) ?? 0, t));
      }
      setPresence(map);
    })();
    return () => { live = false; };
  }, [rank]);
  const dormant = useMemo(
    () => (presence ? dormantMembers(members, presence, Date.now()) : []),
    [members, presence],
  );
  const dormantCounts = useMemo(() => dormantSummary(dormant), [dormant]);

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
  const trend = (pct: number) => `${pct > 0 ? "▲" : pct < 0 ? "▼" : "•"} ${Math.abs(pct)}%`;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-sub">Twelve read-only ops tools on live Nexus data. Fixes happen in Reports, Members and Site settings.</p>
        <button type="button" onClick={() => void load()} className="shrink-0 rounded-lg bg-hover px-3 py-1.5 text-xs font-semibold">{loading ? "Loading…" : "Refresh"}</button>
      </div>

      {/* 0. Shift briefing */}
      <section className={section}>
        {head(<ClipboardList className="size-4 text-sub" />, "Shift briefing", "One attention score, the next actions that matter, and a copy-ready handover for the next staff member.")}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stat("Attention", `${brief.attention}/100`)}
          {stat("Level", brief.level === "hot" ? "🔴 Hot" : brief.level === "watch" ? "🟠 Watch" : "🟢 Calm")}
          {stat("Open reports", brief.queue.rows.length)}
          {stat("Actions 24h", brief.auditView.last24h)}
        </div>
        <ul className="mt-3 space-y-1.5">
          {brief.actions.map((a) => <li key={a} className="rounded-lg bg-rail px-3 py-2 text-sm">→ {a}</li>)}
        </ul>
        <button type="button" className="mt-3 rounded-lg bg-hover px-3 py-1.5 text-xs font-semibold" onClick={() => { void navigator.clipboard?.writeText(notesDigest ? `${brief.text}\n\n${notesDigest}` : brief.text); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>
          {copied ? "Copied ✓" : "Copy handover briefing"}
        </button>
      </section>

      {/* 0b. Shift notes (1.42.0) */}
      <section className={section}>
        {head(<NotebookPen className="size-4 text-sub" />, "Shift notes", "Quick handover notes, kept on this device and folded into the briefing copy above.")}
        <div className="flex gap-2">
          <input
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Note for the next shift — e.g. watching a spam wave in #general…"
            className="min-w-0 flex-1 rounded-lg bg-rail px-3 py-2 text-sm"
            onKeyDown={(e) => {
              if (e.key === "Enter" && noteText.trim()) {
                saveNotes(addShiftNote(notes, { id: `${Date.now()}`, at: Date.now(), author: myName, text: noteText.trim() }));
                setNoteText("");
              }
            }}
          />
          <button
            type="button"
            className="shrink-0 rounded-lg bg-hover px-3 py-2 text-sm font-semibold disabled:opacity-40"
            disabled={!noteText.trim()}
            onClick={() => { saveNotes(addShiftNote(notes, { id: `${Date.now()}`, at: Date.now(), author: myName, text: noteText.trim() })); setNoteText(""); }}
          >
            Add note
          </button>
        </div>
        <ul className="mt-3 space-y-1.5">
          {notes.slice(0, 8).map((n) => (
            <li key={n.id} className="flex items-start gap-2 rounded-lg bg-rail px-3 py-2 text-sm">
              <span className="shrink-0 text-sub">{new Date(n.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · {n.author}</span>
              <span className="min-w-0 flex-1">{n.text}</span>
              <button type="button" className="shrink-0 text-sub hover:text-white" onClick={() => saveNotes(notes.filter((x) => x.id !== n.id))} aria-label="Delete note">✕</button>
            </li>
          ))}
          {!notes.length && <li className="text-sm text-sub">No notes yet this shift.</li>}
        </ul>
      </section>

      {/* 0b2. Staff watchlist (1.98.0) */}
      <section className={section}>
        {head(<ShieldAlert className="size-4 text-sub" />, "Staff watchlist", "Members to keep an eye on — open-report counts update with the live queue. Kept on this device only.")}
        <div className="relative">
          <input
            value={watchQuery}
            onChange={(e) => setWatchQuery(e.target.value)}
            placeholder="Add a member — search by name or @username…"
            className="w-full rounded-lg bg-rail px-3 py-2 text-sm"
            aria-label="Search members to watch"
          />
          {watchMatches.length > 0 && (
            <div className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-xl bg-menu shadow-2xl ring-1 ring-white/10">
              {watchMatches.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-hover"
                  onClick={() => {
                    saveWatch(addWatch(watch, { userId: m.id, note: "", at: Date.now() }));
                    setWatchQuery("");
                  }}
                >
                  <span className="font-semibold">{m.display_name ?? m.username}</span>
                  <span className="text-sub">@{m.username}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <ul className="mt-3 space-y-1.5">
          {watch.map((w) => {
            const m = members.find((x) => x.id === w.userId);
            const open = reports.filter((r) => r.target_user === w.userId).length;
            const seen = presence?.get(w.userId);
            return (
              <li key={w.userId} className="flex items-center gap-2 rounded-lg bg-rail px-3 py-2 text-sm">
                <span className="font-semibold">{m ? `@${m.username}` : w.userId.slice(0, 8)}</span>
                {open > 0 ? (
                  <span className="rounded bg-dnd px-1.5 py-0.5 text-[11px] font-bold text-white">{open} open report{open === 1 ? "" : "s"}</span>
                ) : (
                  <span className="text-sub">no open reports</span>
                )}
                <span className="ml-auto text-sub">{seen ? `last seen ${new Date(seen).toLocaleDateString()}` : "no presence record"}</span>
                <button type="button" className="shrink-0 text-sub hover:text-white" onClick={() => saveWatch(removeWatch(watch, w.userId))} aria-label="Remove from watchlist">✕</button>
              </li>
            );
          })}
          {!watch.length && <li className="text-sm text-sub">Nobody on the watchlist yet.</li>}
        </ul>
      </section>

      {/* 0c. Dormant members watch (1.42.0) */}
      <section className={section}>
        {head(<MoonStar className="size-4 text-sub" />, "Dormant members watch", "Established accounts (30+ days old) whose presence heartbeat has gone quiet — worth a friendly check-in before they churn.")}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stat("Quiet 7d+", dormantCounts.quiet)}
          {stat("Dormant 14d+", dormantCounts.dormant)}
          {stat("No presence record", dormantCounts.ghost)}
          {stat("Directory loaded", members.length)}
        </div>
        {presence === null ? (
          <p className="mt-2 text-sm text-sub">Loading presence…</p>
        ) : (
          <ul className="mt-3 space-y-1.5">
            {dormant.slice(0, 12).map((r) => (
              <li key={r.id} className="flex items-center gap-2 rounded-lg bg-rail px-3 py-2 text-sm">
                <span>{r.level === "ghost" ? "👻" : r.level === "dormant" ? "🌙" : "🌗"}</span>
                <span className="font-semibold">@{r.username}</span>
                <span className="text-sub">account {r.accountAgeDays}d old</span>
                <span className="ml-auto text-sub">{r.lastActiveDaysAgo === null ? "never seen online" : `last seen ${r.lastActiveDaysAgo}d ago`}</span>
              </li>
            ))}
            {!dormant.length && <li className="text-sm text-sub">Nobody established is quiet right now. 🎉</li>}
          </ul>
        )}
      </section>

      {/* 1. Health & growth pulse */}
      <section className={section}>
        {head(<Activity className="size-4 text-sub" />, "Health & growth pulse", `Last ${pulse.days} days vs the week before, from admin activity.`)}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stat("Signups trend", trend(pulse.signupTrendPct))}
          {stat("Messages trend", trend(pulse.messageTrendPct))}
          {stat("Active trend", trend(pulse.activeTrendPct))}
          {stat("Msgs / active user", pulse.messagesPerActive)}
          {stat("Avg messages/day", pulse.avgMessagesPerDay.toLocaleString())}
          {stat("Best day", pulse.bestDay ? `${pulse.bestDay.day.slice(5)} · ${pulse.bestDay.messages.toLocaleString()}` : "—")}
          {stat("Today", pulse.anomaly ? (pulse.anomaly === "spike" ? "⚠️ Spike" : "⚠️ Dip") : "Normal")}
          {stat("14d messages", pulse.totals.messages.toLocaleString())}
        </div>
        {pulse.anomaly && <p className="mt-2 text-sm text-amber-300">Latest day is a {pulse.anomaly} vs the 14-day average — check Overview and Reports before assuming a problem.</p>}
      </section>

      {/* 2. Moderation queue triage */}
      <section className={section}>
        {head(<Flag className="size-4 text-sub" />, "Moderation queue triage", "Open reports ranked by reason severity, age and repeat targets. Work from the top.")}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stat("Open", queue.rows.length)}
          {stat("Urgent", queue.urgent)}
          {stat("High", queue.high)}
          {stat("Oldest (hours)", queue.oldestHours)}
        </div>
        {queue.repeatTargets > 0 && <p className="mt-2 text-sm text-amber-300">{queue.repeatTargets} account(s) have multiple open reports — review those first.</p>}
        <ul className="mt-3 space-y-1.5">
          {queue.rows.slice(0, 8).map(({ report, score, bucket, ageHours }) => (
            <li key={report.id} className="flex items-center gap-2 rounded-lg bg-rail px-3 py-2 text-sm">
              <span className={bucket === "urgent" ? "font-bold text-red-400" : bucket === "high" ? "font-bold text-amber-300" : "text-sub"}>{score}</span>
              <span className="min-w-0 flex-1 truncate"><b className="capitalize">{report.reason}</b>{report.excerpt ? ` — ${report.excerpt}` : ""}</span>
              <span className="shrink-0 text-xs text-sub">{ageHours}h old</span>
            </li>
          ))}
          {queue.rows.length === 0 && <li className="text-sm text-sub">🎉 Queue clear — no open reports.</li>}
        </ul>
        <button type="button" onClick={() => onOpen("reports")} className="mt-3 rounded-lg bg-hover px-3 py-1.5 text-xs font-semibold">Open Reports tab</button>
      </section>

      {/* 3. Audit explorer */}
      <section className={section}>
        {head(<ScrollText className="size-4 text-sub" />, "Audit explorer", "Search recent admin actions, see who did what most, export for records.")}
        <div className="mb-3 flex flex-wrap gap-2">
          <input value={auditQuery} onChange={(e) => setAuditQuery(e.target.value)} placeholder="Filter by action, actor, target…" className="min-w-52 flex-1 rounded-xl bg-rail px-3 py-2 text-sm outline-none" />
          <button type="button" className="inline-flex items-center gap-1 rounded-lg bg-hover px-3 py-1.5 text-xs font-semibold" onClick={() => downloadCsv(auditView.filtered.map((a) => ({ id: a.id, action: a.action, actor: a.actor_id ?? "", target: a.target_id ?? "", at: a.created_at })), "nexus-audit.csv")}>
            <Download className="size-3.5" /> Export CSV
          </button>
          <button type="button" onClick={() => onOpen("audit")} className="rounded-lg bg-hover px-3 py-1.5 text-xs font-semibold">Full audit log</button>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stat("Matching actions", auditView.total)}
          {stat("Last 24h", auditView.last24h)}
          {stat("Distinct targets", auditView.distinctTargets)}
          {stat("Top action", auditView.topActions[0] ? `${auditView.topActions[0].name} ×${auditView.topActions[0].count}` : "—")}
        </div>
        <ul className="mt-3 space-y-1.5">
          {auditView.filtered.slice(0, 6).map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 rounded-lg bg-rail px-3 py-2 text-sm">
              <span className="truncate font-medium">{a.action}</span>
              <span className="shrink-0 text-xs text-sub">{new Date(a.created_at).toLocaleString()}</span>
            </li>
          ))}
          {auditView.filtered.length === 0 && <li className="text-sm text-sub">No audit rows match.</li>}
        </ul>
      </section>

      {/* 4. Member risk lookup */}
      <section className={section}>
        {head(<ShieldAlert className="size-4 text-sub" />, "Member risk lookup", "Search a member and see risk signals before you act in the Members tab.")}
        <div className="mb-3 flex gap-2">
          <input value={memberQuery} onChange={(e) => setMemberQuery(e.target.value)} placeholder="Username or name…" className="min-w-52 flex-1 rounded-xl bg-rail px-3 py-2 text-sm outline-none" onKeyDown={(e) => { if (e.key === "Enter") void listUsers(memberQuery).then(setMembers); }} />
          <button type="button" className="inline-flex items-center gap-1 rounded-lg bg-hover px-3 py-1.5 text-xs font-semibold" onClick={() => void listUsers(memberQuery).then(setMembers)}><Search className="size-3.5" /> Look up</button>
        </div>
        <ul className="space-y-1.5">
          {members.slice(0, 8).map((u) => {
            const r = memberRisk(u);
            return (
              <li key={u.id} className="rounded-lg bg-rail px-3 py-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <b>{u.display_name}</b><span className="text-sub">@{u.username} · {u.site_role} · {r.ageDays}d old · {u.message_count.toLocaleString()} msgs</span>
                  <span className={r.level === "high" ? "ml-auto font-bold text-red-400" : r.level === "watch" ? "ml-auto font-bold text-amber-300" : "ml-auto text-emerald-400"}>{r.level} · {r.score}</span>
                </div>
                {r.signals.length > 0 && <div className="mt-1 text-xs text-sub">{r.signals.join(" · ")}</div>}
              </li>
            );
          })}
          {members.length === 0 && <li className="text-sm text-sub">Search to inspect an account. Nothing here changes the account.</li>}
        </ul>
        <button type="button" onClick={() => onOpen("members")} className="mt-3 rounded-lg bg-hover px-3 py-1.5 text-xs font-semibold">Open Members tab</button>
      </section>

      {/* 5. Storage & usage watch */}
      <section className={section}>
        {head(<Gauge className="size-4 text-sub" />, "Usage watch", "Ratios and projections from admin stats, with red flags worth a look.")}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stat("Members", usage.users?.toLocaleString() ?? "—")}
          {stat("Messages 24h", usage.messages24h?.toLocaleString() ?? "—")}
          {stat("Msgs/user/day", usage.messagesPerUser24h ?? "—")}
          {stat("Projected 30d msgs", usage.projectedMessages30d?.toLocaleString() ?? "—")}
          {stat("Growth 7d", usage.growthPct7d !== null ? `${usage.growthPct7d}%` : "—")}
          {stat("Reports / 1k users", usage.reportsPer1000 ?? "—")}
          {stat("Banned", usage.bannedPct !== null ? `${usage.bannedPct}%` : "—")}
          {stat("Open reports", usage.openReports ?? "—")}
        </div>
        <ul className="mt-3 space-y-1.5">
          {usage.flags.map((f) => <li key={f} className="rounded-lg bg-rail px-3 py-2 text-sm">{f}</li>)}
        </ul>
        {usage.missing.length > 0 && <p className="mt-2 text-xs text-sub">Stats not returned by the server: {usage.missing.join(", ")} — those tiles show “—”.</p>}
      </section>
      {/* 1.45.0 — High-Ping Tester: founder seat ONLY (rank 5). Not
          rendered at all for owners/admins below the founder. */}
      {rank >= 5 && (
        <section className={section}>
          {head(<Gauge className="size-4 text-sub" />, "High-Ping Tester — Founder", "Simulate a bad connection on YOUR client only and check that Nexus flags it: your ping readouts grow, call quality flips to Poor, and other participants see a “ping test” chip on you. Local simulation — no extra traffic, nobody else is affected, runs auto-stop after 2 minutes.")}
          <PingTesterPanel rank={rank} />
        </section>
      )}
      <AdminOpsExtra rank={rank} stats={stats} days={days} reports={reports} audit={audit} />
        <AdminNightly rank={rank} stats={stats} days={days} reports={reports} audit={audit} />
      {/* 1.52.0 — Admin Power: storage quota dashboard, incident banner,
          backup/export checker, release-day checklist. */}
      <section className={section}>
        {head(<Gauge className="size-4 text-sub" />, "Admin Power", "Storage quota overview, the public incident banner, backup/export health and the release-day checklist.")}
        <AdminPower rank={rank} />
      </section>
    </div>
  );
}
