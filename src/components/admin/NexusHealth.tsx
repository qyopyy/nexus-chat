"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, Clock, Database, Gauge, Globe, HeartPulse, MessageSquare, RefreshCw, Users, UserCheck, UserPlus } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/store/app";
import { cn } from "@/lib/utils";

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
      <p className="text-xs text-sub">
        Online now counts the presence heartbeat mirror (active in the last 3 minutes, invisible users excluded server-side by their offline sign-off). Recent app errors live in Settings → Network → diagnostics on each device; server errors are in the daily server report.
      </p>
    </div>
  );
}
