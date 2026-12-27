"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, Clock, Database, Gauge, Globe, HardDrive, HeartPulse, MessageSquare, PlugZap, RefreshCw, Server, Users, UserCheck, UserPlus } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/store/app";
import { cn } from "@/lib/utils";
import { upstreamRows, upstreamSummary, type UpstreamFlags } from "@/lib/upstreamHealth";
import { assessTurnConfig, turnFactsFromEnv } from "@/lib/turnHealth";
import { fetchStorageBreakdown, fetchStorageOverview, type StorageBreakdown, type StorageOverview } from "@/lib/driveQuotaClient";
import { sizeText } from "@/lib/storageLimits";

type HealthData = {
  ok: boolean;
  at: string;
  build: string;
  processUptimeSec: number;
  serverLatencyMs: number;
  db: "ok" | "skip" | "down";
  dbLatencyMs: number | null;
  totalUsers: number | null;
  totalMessages: number | null;
  messagesToday: number | null;
  onlineUsers: number | null;
  signupsToday: number | null;
  /** presence booleans only — never values (1.110.0) */
  upstreams?: UpstreamFlags;
};

function fmt(n: number | null) {
  return n === null ? "—" : n.toLocaleString();
}

function uptime(sec: number) {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/**
 * Nexus Health — staff-only live panel. Server numbers come from the
 * staff-gated /api/admin/health route (counts only); the domain ping is
 * measured from this browser against /api/health; the online count here is
 * the live presence channel, the route's is the heartbeat mirror.
 */
export default function NexusHealth() {
  const presence = useApp((s) => s.presence);
  const [data, setData] = useState<HealthData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [domainOk, setDomainOk] = useState<boolean | null>(null);
  const [auto, setAuto] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const busy = useRef(false);
  // 1.110.0: storage summary + ephemeral TURN probe, loaded alongside.
  const [storage, setStorage] = useState<{ overview: StorageOverview; breakdown: StorageBreakdown | null } | null>(null);
  const [storageDenied, setStorageDenied] = useState(false);
  const [turnLive, setTurnLive] = useState(false);

  const load = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session.session?.access_token;
      const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
      const pingStart = performance.now();
      const [res, ping] = await Promise.all([
        fetch("/api/admin/health", { headers }).catch(() => null),
        fetch("/api/health", { cache: "no-store" }).catch(() => null),
      ]);
      setPingMs(Math.round(performance.now() - pingStart));
      setDomainOk(!!ping && ping.ok);
      if (!res) throw new Error("Health route unreachable");
      if (!res.ok) throw new Error(res.status === 403 ? "Staff only." : `Health route ${res.status}`);
      setData((await res.json()) as HealthData);
      setError(null);
      setUpdatedAt(new Date());
      // Storage summary (rank 3+ RPCs; a denial just marks the card).
      void (async () => {
        try {
          const overview = await fetchStorageOverview();
          const breakdown = await fetchStorageBreakdown().catch(() => null);
          setStorage({ overview, breakdown });
          setStorageDenied(false);
        } catch {
          setStorageDenied(true);
        }
      })();
      // Ephemeral TURN probe: is the server minting credentials yet?
      void (async () => {
        try {
          const r = await fetch("/api/turn-credentials", { headers: { accept: "application/json" } });
          const j = (await r.json().catch(() => null)) as { configured?: unknown } | null;
          setTurnLive(!!r.ok && j?.configured === true);
        } catch {
          setTurnLive(false);
        }
      })();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load health.");
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    void load();
    if (!auto) return;
    const t = setInterval(() => void load(), 30_000);
    return () => clearInterval(t);
  }, [load, auto]);

  const liveOnline = Object.keys(presence).length;
  const healthy = data?.ok && domainOk !== false;
  const rows = data?.upstreams ? upstreamRows(data.upstreams) : [];
  const summary = upstreamSummary(rows);
  const turn = assessTurnConfig({
    ...turnFactsFromEnv({
      NEXT_PUBLIC_TURN_URL: process.env.NEXT_PUBLIC_TURN_URL,
      NEXT_PUBLIC_TURN_USERNAME: process.env.NEXT_PUBLIC_TURN_USERNAME,
      NEXT_PUBLIC_TURN_CREDENTIAL: process.env.NEXT_PUBLIC_TURN_CREDENTIAL,
    }),
    ephemeralReady: turnLive,
  });
  const buckets = storage?.breakdown?.objects ? [...storage.breakdown.objects].sort((a, b) => b.bytes - a.bytes) : [];

  const cards: { icon: React.ReactNode; label: string; value: string; sub?: string; tone?: string }[] = [
    { icon: <HeartPulse className="size-5" />, label: "Overall", value: data ? (healthy ? "Healthy" : "Degraded") : "…", sub: updatedAt ? `Updated ${updatedAt.toLocaleTimeString()}` : undefined, tone: healthy ? "text-[#1db954]" : "text-[#e63946]" },
    { icon: <Clock className="size-5" />, label: "Server uptime", value: data ? uptime(data.processUptimeSec) : "—", sub: data ? `Build ${data.build}` : undefined },
    { icon: <Globe className="size-5" />, label: "Domain ping", value: pingMs !== null ? `${pingMs} ms` : "—", sub: domainOk === null ? undefined : domainOk ? "nexusproject.cc responding" : "Domain not responding", tone: domainOk ? "text-[#1db954]" : "text-[#e63946]" },
    { icon: <Database className="size-5" />, label: "Database", value: data ? (data.db === "ok" ? "OK" : data.db === "down" ? "Down" : "Unknown") : "—", sub: data?.dbLatencyMs != null ? `Supabase probe ${data.dbLatencyMs} ms` : undefined, tone: data?.db === "ok" ? "text-[#1db954]" : "text-[#e63946]" },
    { icon: <Gauge className="size-5" />, label: "API latency", value: data ? `${data.serverLatencyMs} ms` : "—", sub: "Health route, server side" },
    { icon: <UserCheck className="size-5" />, label: "Online now", value: fmt(data?.onlineUsers ?? null), sub: `Live presence here: ${liveOnline}`, tone: "text-[#1db954]" },
    { icon: <Users className="size-5" />, label: "Total users", value: fmt(data?.totalUsers ?? null), sub: data?.signupsToday != null ? `+${data.signupsToday} today` : undefined },
    { icon: <MessageSquare className="size-5" />, label: "Total messages", value: fmt(data?.totalMessages ?? null), sub: data?.messagesToday != null ? `${data.messagesToday.toLocaleString()} today` : undefined },
    { icon: <UserPlus className="size-5" />, label: "Signups today", value: fmt(data?.signupsToday ?? null) },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="grid size-10 place-items-center rounded-xl bg-[#1db954]/15">
          <Activity className="size-5 text-[#1db954]" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="font-bold">Nexus Health</h3>
          <p className="text-sm text-sub">Live server, domain and community numbers — counts only, refreshed from the staff health route.</p>
        </div>
        <label className="flex items-center gap-2 text-xs font-semibold text-sub">
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="accent-[#1db954]" />
          Auto-refresh 30s
        </label>
        <button onClick={() => void load()} className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/15">
          <RefreshCw className="size-3.5" /> Refresh
        </button>
      </div>
      {error && <p className="rounded-xl bg-[#e63946]/10 px-3 py-2 text-sm font-semibold text-[#e63946]">{error}</p>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map((c) => (
          <section key={c.label} className="rounded-2xl border border-line/70 bg-side p-4">
            <div className="flex items-center gap-2 text-sub">
              {c.icon}
              <span className="text-xs font-bold tracking-wide uppercase">{c.label}</span>
            </div>
            <div className={cn("mt-2 text-2xl font-black", c.tone)}>{c.value}</div>
            {c.sub && <div className="mt-0.5 text-xs text-sub">{c.sub}</div>}
          </section>
        ))}
      </div>
      {rows.length > 0 && (
        <section className="rounded-2xl border border-line/70 bg-side p-4">
          <div className="flex items-center gap-2 text-sub">
            <Server className="size-5" />
            <span className="text-xs font-bold tracking-wide uppercase">Upstreams</span>
            <span className="ml-auto text-xs font-semibold text-sub">
              {summary.ready} of {summary.total} ready
            </span>
          </div>
          <ul className="mt-3 space-y-2.5">
            {rows.map((r) => (
              <li key={r.id} className="flex gap-2.5 text-sm">
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", r.ready ? "bg-[#1db954]" : "bg-[#e63946]")} />
                <div className="min-w-0">
                  <span className="font-semibold">{r.label}</span>
                  {r.ready ? (
                    <span className="text-sub"> — configured</span>
                  ) : (
                    <>
                      <div className="text-sub">{r.impact}</div>
                      {r.fix && <div className="text-xs text-sub">Fix: {r.fix}</div>}
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-sub">Presence only — the route reports whether each key exists on the server, never its value.</p>
        </section>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        <section className="rounded-2xl border border-line/70 bg-side p-4">
          <div className="flex items-center gap-2 text-sub">
            <HardDrive className="size-5" />
            <span className="text-xs font-bold tracking-wide uppercase">Storage</span>
          </div>
          {storage ? (
            <>
              <div className="mt-2 text-2xl font-black">{sizeText(storage.overview.total_bytes)}</div>
              <div className="mt-0.5 text-xs text-sub">
                {storage.overview.files.toLocaleString()} files
                {storage.overview.users_with_files != null ? ` · ${storage.overview.users_with_files.toLocaleString()} members with files` : ""}
                {storage.overview.over_limit ? ` · ${storage.overview.over_limit} over limit` : ""}
              </div>
              {buckets.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs text-sub">
                  {buckets.map((b) => (
                    <li key={b.bucket} className="flex justify-between gap-2">
                      <span className="truncate">{b.bucket}</span>
                      <span className="shrink-0 font-semibold text-txt">{sizeText(b.bytes)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-xs text-sub">The Supabase org is over its plan quota (restriction risk from 2027-01-08). Biggest files and orphan cleanup live in Admin → Storage.</p>
            </>
          ) : (
            <p className="mt-2 text-sm text-sub">{storageDenied ? "Storage numbers need admin rank (3+)." : "Loading storage…"}</p>
          )}
        </section>
        <section className="rounded-2xl border border-line/70 bg-side p-4">
          <div className="flex items-center gap-2 text-sub">
            <PlugZap className="size-5" />
            <span className="text-xs font-bold tracking-wide uppercase">Call relay (TURN)</span>
            <span className={cn("ml-auto rounded-full px-2 py-0.5 text-[11px] font-bold", turn.tone === "ok" ? "bg-[#1db954]/15 text-[#1db954]" : turn.tone === "warn" ? "bg-[#f0b232]/20 text-[#f0b232]" : "bg-white/10 text-sub")}>
              {turn.state}
            </span>
          </div>
          <div className="mt-2 font-bold">{turn.headline}</div>
          <p className="mt-0.5 text-sm text-sub">{turn.detail}</p>
          {turn.steps.length > 0 && (
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-sub">
              {turn.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          )}
        </section>
      </div>
      <p className="text-xs text-sub">
        Online now counts the presence heartbeat mirror (active in the last 3 minutes, invisible users excluded server-side by their offline sign-off). Recent app errors live in Settings → Network → diagnostics on each device; server errors are in the daily server report.
      </p>
    </div>
  );
}
