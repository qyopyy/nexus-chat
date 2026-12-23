"use client";

/**
 * Admin slate (2026-12-23) — five staff panels: Drive realtime sync
 * status, the report SLA dashboard, version adoption (honest: only what
 * /api/health + release notes actually know), the new-user cohort chart
 * (admin_activity signups) and the storage growth forecast. Rank comes
 * from the app store's own profile/role source (same as AdminPower);
 * every panel fails soft and shows "—" rather than inventing a number.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, BarChart3, Flag, Rocket, TrendingUp } from "lucide-react";
import AppFrame from "./AppFrame";
import { toast } from "@/store/app";
import { useApp } from "@/store/app";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import { roleRank } from "@/lib/theme";
import { listReports, activity, type Report } from "@/lib/adminTools";
import { ageText, slaStats } from "@/lib/reportSla";
import { chartBars, cohortTrend, weeklyCohorts } from "@/lib/cohortChart";
import { forecast, loadSnapshot, saveSnapshot, QUOTA_DEADLINE_MS, type StorageSnapshot } from "@/lib/storageForecast";
import { fmtBytes } from "@/lib/quotaCleanup";
import { ACETATE_RELEASE, NEXUS_RELEASE } from "@/lib/releaseNotes";

type P = { onBack: () => void; mobile?: boolean };
const box = "rounded-2xl bg-side p-4 sm:p-5";
const field = "w-full rounded-xl bg-black/25 px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-accent/60";
const smallField = "rounded-lg bg-black/25 px-2 py-1.5 text-sm outline-none focus:ring-2 focus:ring-accent/60";
const btn = "rounded-xl bg-accent px-3.5 py-2 text-sm font-semibold text-white active:opacity-80 disabled:opacity-40";
const btnGhost = "rounded-xl bg-black/25 px-3.5 py-2 text-sm font-semibold text-sub hover:text-white active:opacity-80 disabled:opacity-40";

function useRank(): number {
  return useApp((s) => roleRank(s.userId ? s.profiles[s.userId]?.site_role : null));
}

function StaffGate({ rank, need }: { rank: number; need: number }) {
  return (
    <div className={box}>
      <p className="text-sm text-sub">
        Staff only — this panel needs rank {need}+ and your current rank is {rank}. The numbers behind it are rank-gated server-side too, so nothing is hidden
        here that you could see elsewhere.
      </p>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-black/25 px-3 py-2">
      <p className="text-[11px] font-bold uppercase tracking-wide text-sub">{label}</p>
      <p className="text-lg font-black">{value}</p>
      {sub && <p className="text-xs text-sub">{sub}</p>}
    </div>
  );
}

/* ───────────────────── 16 · Drive sync status ───────────────────── */

export function DriveSyncStatus({ onBack, mobile }: P) {
  const userId = useApp((s) => s.userId);
  const [status, setStatus] = useState("idle");
  const [events, setEvents] = useState(0);
  const [lastAt, setLastAt] = useState<number | null>(null);
  const [startedAt] = useState(Date.now());

  useEffect(() => {
    if (!userId) {
      setStatus("signed-out");
      return;
    }
    setStatus("connecting");
    const ch = supabase
      .channel(`vault-status:${userId}:${startedAt}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "vault_files", filter: `owner_id=eq.${userId}` }, () => {
        setEvents((n) => n + 1);
        setLastAt(Date.now());
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "vault_shares", filter: `owner_id=eq.${userId}` }, () => {
        setEvents((n) => n + 1);
        setLastAt(Date.now());
      })
      .subscribe((s) => setStatus(s));
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [userId, startedAt]);

  const live = status === "SUBSCRIBED";
  return (
    <AppFrame title="Drive Sync Status" Icon={Activity} iconClass="text-[#00c2ff]" mobile={mobile} onBack={onBack} wide>
      <div className={box}>
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("size-3 rounded-full", live ? "bg-ok" : status === "signed-out" ? "bg-dnd" : "bg-amber-400")} />
          <span className="font-bold">
            {live ? "Realtime connected" : status === "signed-out" ? "Signed out" : status === "connecting" ? "Connecting…" : `Not connected (${status})`}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Stat label="Subscription" value={status} />
          <Stat label="Vault events this visit" value={String(events)} />
          <Stat label="Last event" value={lastAt ? new Date(lastAt).toLocaleTimeString() : "—"} sub={lastAt ? undefined : "No vault change seen since this panel opened"} />
        </div>
        <p className="mt-3 text-sm text-sub">
          This panel subscribes to your own <code>vault_files</code> / <code>vault_shares</code> changes exactly like the Drive app does (migration
          20261222235945_vault_realtime). “Connected” means the realtime channel is live; events only arrive when a file or share actually changes — a quiet
          panel with zero events is healthy, not broken. If it never connects, realtime isn't enabled for these tables yet and Drive keeps working on manual
          refresh, as before.
        </p>
      </div>
    </AppFrame>
  );
}

/* ───────────────────── 17 · Report SLA dashboard ───────────────────── */

export function ReportSlaDashboard({ onBack, mobile }: P) {
  const rank = useRank();
  const [rows, setRows] = useState<Report[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      const r = await listReports("all");
      setRows(r);
      if (!r.length) setError("");
    } catch {
      setError("The reports queue couldn't be loaded.");
    }
  }, []);
  useEffect(() => {
    if (rank >= 2) void load();
  }, [rank, load]);
  const stats = useMemo(() => (rows ? slaStats(rows, Date.now()) : null), [rows]);
  const maxReason = stats ? Math.max(1, ...stats.byReason.map((r) => r.total)) : 1;

  return (
    <AppFrame title="Report SLA" Icon={Flag} iconClass="text-[#ed4245]" mobile={mobile} onBack={onBack} wide>
      {rank < 2 ? (
        <StaffGate rank={rank} need={2} />
      ) : (
        <div className={box}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold">Moderation queue — last {rows?.length ?? "—"} reports fetched</span>
            <button className={cn(btnGhost, "ml-auto")} onClick={() => void load()}>
              Refresh
            </button>
          </div>
          {error && <p className="mt-2 text-sm text-dnd">{error}</p>}
          {!stats && <p className="mt-2 text-sm text-sub">Loading…</p>}
          {stats && (
            <>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat label="Open" value={String(stats.open)} />
                <Stat label="Oldest open" value={ageText(stats.oldestOpenAgeMs)} sub={stats.open ? "Target: resolve within 24h" : "Queue is clear"} />
                <Stat
                  label="Resolved ≤ 24h"
                  value={stats.within24hPct !== null ? `${stats.within24hPct}%` : "—"}
                  sub={stats.within24hPct !== null ? `from ${stats.slaSample} resolved reports with timestamps` : "No resolved report in this fetch carries a resolved_at time, so the rate can't be computed"}
                />
                <Stat label="Resolved / dismissed" value={`${stats.resolved} / ${stats.dismissed}`} />
              </div>
              <div className="mt-4 space-y-1.5">
                <div className="text-sm font-bold">By reason (open / total)</div>
                {stats.byReason.map((r) => (
                  <div key={r.reason} className="flex items-center gap-2 text-sm">
                    <span className="w-32 min-w-0 truncate capitalize">{r.reason.replace(/_/g, " ")}</span>
                    <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-black/30">
                      <div className="h-full rounded-full bg-dnd/70" style={{ width: `${(r.total / maxReason) * 100}%` }} />
                    </div>
                    <span className="w-16 text-right text-xs text-sub">
                      {r.open} / {r.total}
                    </span>
                  </div>
                ))}
                {stats.byReason.length === 0 && <p className="text-sm text-sub">No reports in the fetched window.</p>}
              </div>
              <p className="mt-3 text-xs text-sub">Source: the same reports queue the Admin tab uses (newest 100). Resolve reports from Admin → Reports; this panel is read-only.</p>
            </>
          )}
        </div>
      )}
    </AppFrame>
  );
}

/* ───────────────────── 18 · Version adoption ───────────────────── */

type HealthBody = { ok?: boolean; build?: string; db?: string; at?: string };

export function VersionAdoptionPanel({ onBack, mobile }: P) {
  const [health, setHealth] = useState<HealthBody | null>(null);
  const [healthError, setHealthError] = useState("");
  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch("/api/health", { cache: "no-store" });
        setHealth((await r.json()) as HealthBody);
      } catch {
        setHealthError("Couldn't reach /api/health from this device.");
      }
    })();
  }, []);
  return (
    <AppFrame title="Version Adoption" Icon={Rocket} iconClass="text-[#3ba55d]" mobile={mobile} onBack={onBack} wide>
      <div className={box}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Stat label="Live release (What's New)" value={`v${NEXUS_RELEASE.version}`} />
          <Stat label="Production build" value={health?.build ?? "—"} sub={healthError || undefined} />
          <Stat label="Health" value={health ? (health.ok ? "OK" : "Degraded") : "—"} sub={health?.db ? `db: ${health.db}` : undefined} />
        </div>
        <div className="mt-4 space-y-2">
          <div className="text-sm font-bold">Release timeline (bundled release notes)</div>
          {[NEXUS_RELEASE, ACETATE_RELEASE].map((r) => (
            <div key={r.version} className="rounded-xl bg-black/20 px-3 py-2 text-sm">
              <span className="font-bold">
                {r.app} v{r.version}
              </span>{" "}
              <span className="text-sub">— current bundled release · {r.items.length} notes, newest first in the Updates tab</span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm text-sub">
          <b className="text-white">What this panel can't show:</b> adoption by user. Nexus doesn't record which build each member is running — there's no
          per-user version telemetry — so any “% on the latest version” number would be invented, and it isn't shown. What's real is above: the production
          build from /api/health and the release timeline. Because updates are Gentle (they apply only when a member manually refreshes), the live build is
          the newest anyone <i>can</i> be on, not proof of what everyone is running.
        </p>
      </div>
    </AppFrame>
  );
}

/* ───────────────────── 19 · Cohort chart ───────────────────── */

export function CohortChart({ onBack, mobile }: P) {
  const rank = useRank();
  const [days, setDays] = useState<{ day: string; signups: number }[] | null>(null);
  useEffect(() => {
    if (rank < 2) return;
    void activity(84).then((d) => setDays(d.map((x) => ({ day: x.day, signups: x.signups }))));
  }, [rank]);
  const cohorts = useMemo(() => (days ? weeklyCohorts(days, 12) : []), [days]);
  const bars = useMemo(() => chartBars(cohorts.map((c) => c.signups), 660, 160, 6), [cohorts]);
  const trend = useMemo(() => cohortTrend(cohorts), [cohorts]);
  const total = cohorts.reduce((a, c) => a + c.signups, 0);

  return (
    <AppFrame title="New-user Cohorts" Icon={BarChart3} iconClass="text-[#00c2ff]" mobile={mobile} onBack={onBack} wide>
      {rank < 2 ? (
        <StaffGate rank={rank} need={2} />
      ) : (
        <div className={box}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Stat label="Signups in window" value={days ? String(total) : "—"} sub="Last 12 cohort weeks from admin_activity" />
            <Stat label="Latest week vs prior" value={trend !== null ? `${trend > 0 ? "+" : ""}${trend}%` : "—"} sub={trend === null ? "Needs two full weeks of data" : "Latest week may still be partial"} />
            <Stat label="First-message conversion" value="—" sub="Unavailable: daily aggregates don't attribute a new user's first message to their signup week" />
          </div>
          {days && cohorts.length > 0 ? (
            <div className="mt-4 overflow-x-auto">
              <svg viewBox="0 0 660 190" className="min-w-[480px] w-full" role="img" aria-label="Weekly signups chart">
                {bars.map((b, i) => (
                  <g key={cohorts[i].weekStart}>
                    <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={3} className="fill-[#00a8fc]" />
                    <text x={b.x + b.w / 2} y={b.y - 4} textAnchor="middle" className="fill-white text-[11px] font-bold">
                      {cohorts[i].signups}
                    </text>
                    <text x={b.x + b.w / 2} y={178} textAnchor="middle" className="fill-[#b5bac1] text-[10px]">
                      {cohorts[i].label}
                    </text>
                  </g>
                ))}
              </svg>
              <p className="mt-1 text-xs text-sub">
                Weeks start Monday. The latest week has {cohorts[cohorts.length - 1].days} day{cohorts[cohorts.length - 1].days === 1 ? "" : "s"} of data so far —
                don't compare it raw against full weeks.
              </p>
            </div>
          ) : (
            <p className="mt-3 text-sm text-sub">{days ? "No signup data in the fetched window." : "Loading…"}</p>
          )}
          <p className="mt-2 text-xs text-sub">Source: admin_activity (84 days), the same daily aggregates AdminOps charts. Signups are real counts; conversion is marked unavailable rather than estimated.</p>
        </div>
      )}
    </AppFrame>
  );
}

/* ───────────────────── 20 · Storage forecast ───────────────────── */

const QUOTA_LS = "nexus.storageQuotaBytes.v1";

export function StorageForecast({ onBack, mobile }: P) {
  const rank = useRank();
  const [total, setTotal] = useState<number | null>(null);
  const [kinds, setKinds] = useState<{ kind: string; bytes: number; files: number }[]>([]);
  const [error, setError] = useState("");
  const [previous, setPrevious] = useState<StorageSnapshot | null>(null);
  const [quotaGb, setQuotaGb] = useState("");
  const [now] = useState(Date.now());

  const load = useCallback(async () => {
    const [o, b] = await Promise.all([supabase.rpc("admin_storage_overview"), supabase.rpc("admin_storage_breakdown")]);
    if (o.error || !o.data) {
      setError(o.error?.message ?? "Storage overview unavailable (needs rank 3).");
      return;
    }
    setTotal(Number((o.data as { total_bytes: number }).total_bytes) || 0);
    if (!b.error && b.data) {
      const bd = b.data as { by_kind?: { kind: string; bytes: number; files: number }[] };
      setKinds((bd.by_kind ?? []).map((k) => ({ kind: k.kind, bytes: Number(k.bytes) || 0, files: Number(k.files) || 0 })));
    }
  }, []);
  useEffect(() => {
    if (rank >= 3) void load();
    setPrevious(loadSnapshot());
    try {
      const q = Number(localStorage.getItem(QUOTA_LS));
      if (q > 0) setQuotaGb(String(q / 1_000_000_000));
    } catch {
      /* ignore */
    }
  }, [rank, load]);

  const quotaBytes = quotaGb.trim() && Number(quotaGb) > 0 ? Number(quotaGb) * 1_000_000_000 : null;
  const fc = useMemo(
    () => (total !== null ? forecast({ currentBytes: total, previous, quotaBytes, now }) : null),
    [total, previous, quotaBytes, now],
  );

  const saveQuota = (v: string) => {
    setQuotaGb(v);
    try {
      const n = Number(v);
      if (n > 0) localStorage.setItem(QUOTA_LS, String(n * 1_000_000_000));
      else localStorage.removeItem(QUOTA_LS);
    } catch {
      /* ignore */
    }
  };

  return (
    <AppFrame title="Storage Forecast" Icon={TrendingUp} iconClass="text-[#f0b232]" mobile={mobile} onBack={onBack} wide>
      {rank < 3 ? (
        <StaffGate rank={rank} need={3} />
      ) : (
        <div className={box}>
          {error && <p className="text-sm text-dnd">{error}</p>}
          {!fc && !error && <p className="text-sm text-sub">Loading storage totals…</p>}
          {fc && total !== null && (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat label="Drive total now" value={fmtBytes(total)} />
                <Stat label="Growth / day" value={fc.growthPerDay !== null ? fmtBytes(Math.round(fc.growthPerDay)) : "—"} sub={fc.growthPerDay === null ? "Needs an earlier snapshot" : "Linear, between the two snapshots"} />
                <Stat label="Days to quota" value={fc.daysToQuota !== null ? String(Math.ceil(fc.daysToQuota)) : "—"} sub={quotaBytes === null ? "Enter the plan quota below" : undefined} />
                <Stat
                  label={`Projected ${new Date(QUOTA_DEADLINE_MS).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`}
                  value={fc.projectedAtDeadline !== null ? fmtBytes(fc.projectedAtDeadline) : "—"}
                  sub={`${fc.daysToDeadline} days to the quota-restriction deadline`}
                />
              </div>
              {kinds.length > 0 && (
                <p className="mt-3 text-sm text-sub">
                  By kind: {kinds.slice(0, 5).map((k) => `${k.kind} ${fmtBytes(k.bytes)}`).join(" · ")}
                </p>
              )}
              <p className="mt-3 rounded-xl bg-black/20 px-3 py-2 text-sm">{fc.note}</p>
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <label className="text-sm font-semibold text-sub">
                  Plan quota (GB) — your input, not a guess
                  <input value={quotaGb} onChange={(e) => saveQuota(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder="e.g. 100" className={cn(field, "mt-1 w-40")} />
                </label>
                <button
                  className={btn}
                  onClick={() => {
                    const snap = { at: Date.now(), bytes: total };
                    saveSnapshot(snap);
                    setPrevious(snap);
                    toast("Snapshot saved — the next visit can measure growth from today", "success");
                  }}
                >
                  Save today's snapshot
                </button>
                {previous && (
                  <span className="text-xs text-sub">
                    Previous snapshot: {fmtBytes(previous.bytes)} on {new Date(previous.at).toLocaleString()}
                  </span>
                )}
              </div>
              <p className="mt-2 text-xs text-sub">
                The projection is a straight line between two real totals — treat it as a planning estimate, not a promise. The 2027-01-08 date is the
                Supabase quota-restriction deadline from the plan warning; the quota itself is whatever you enter above, because Nexus doesn't know your plan.
              </p>
            </>
          )}
        </div>
      )}
    </AppFrame>
  );
}
