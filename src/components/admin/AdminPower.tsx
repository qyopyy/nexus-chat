"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, DatabaseBackup, Gauge, Megaphone, Rocket } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";
import { backupChecks, backupVerdict, releaseProgress, sizeText, storageSummary, RELEASE_DAY_ITEMS, type ExportFacts, type StorageUserRow } from "@/lib/adminPower";
import { INCIDENT_TONES, loadIncident, setIncident, type IncidentTone } from "@/lib/incident";
import { NEXUS_RELEASE } from "@/lib/releaseNotes";

const card = "rounded-2xl bg-side p-4";
const input = "w-full rounded-xl bg-black/25 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-accent/60";
const smallBtn = "rounded-full bg-black/25 px-3 py-1.5 text-xs font-bold hover:bg-hover disabled:opacity-40";

/**
 * Admin Power (1.52.0) — storage quota dashboard, backup/export checker,
 * uptime incident banner control and the release-day checklist. Rendered
 * inside AdminOps (rank >= 2 shell); the RPCs themselves require rank >= 3
 * where they write or read storage, and say so when they refuse.
 */
export default function AdminPower({ rank }: { rank: number }) {
  return (
    <div className="space-y-4">
      <StorageDashboard rank={rank} />
      <IncidentControl rank={rank} />
      <BackupChecker />
      <ReleaseDayChecklist />
    </div>
  );
}

// ───────────────────────── storage quota dashboard ──────────────────────────

type Overview = { default_bytes: number; total_bytes: number; files: number; over_limit: number };

function StorageDashboard({ rank }: { rank: number }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [rows, setRows] = useState<StorageUserRow[]>([]);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const [o, u] = await Promise.all([
      supabase.rpc("admin_storage_overview"),
      supabase.rpc("admin_storage_users", { p_search: "", p_limit: 200 }),
    ]);
    if (o.error || u.error) {
      setError((o.error ?? u.error)?.message ?? "Storage RPCs unavailable");
      return;
    }
    const ov = o.data as Overview;
    setOverview(ov);
    const def = ov.default_bytes > 0 ? ov.default_bytes : null;
    setRows(((u.data ?? []) as { id: string; username: string; used_bytes: number; limit_bytes: number | null }[]).map((r) => ({
      id: r.id,
      username: r.username,
      usedBytes: Number(r.used_bytes) || 0,
      quotaBytes: r.limit_bytes !== null && r.limit_bytes !== undefined ? (r.limit_bytes > 0 ? r.limit_bytes : null) : def,
    })));
  }, []);
  useEffect(() => { if (rank >= 2) void load(); }, [rank, load]);
  const summary = useMemo(() => storageSummary(rows), [rows]);
  return (
    <section className={card}>
      <h3 className="flex items-center gap-2 font-bold"><Gauge className="size-4 text-sky-300" /> Storage quotas</h3>
      {error && <p className="mt-1 text-xs text-sub">Storage data needs rank 3 ({error}).</p>}
      {overview && (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["Vault total", sizeText(overview.total_bytes)],
              ["Files", overview.files.toLocaleString("en-US")],
              ["Default quota", overview.default_bytes > 0 ? sizeText(overview.default_bytes) : "Unlimited"],
              ["Over limit", String(overview.over_limit)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-black/25 px-3 py-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-sub">{k}</p>
                <p className="text-lg font-black">{v}</p>
              </div>
            ))}
          </div>
          {summary.overPct.length > 0 && (
            <p className="mt-3 flex items-start gap-2 text-sm text-amber-200"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> Near quota: {summary.overPct.slice(0, 5).map((o) => `@${o.user.username} (${o.pct}%)`).join(", ")}</p>
          )}
          <div className="mt-3 space-y-1.5">
            {summary.top.map((r) => (
              <div key={r.id} className="flex items-center gap-2 text-sm">
                <span className="w-32 truncate font-semibold">@{r.username}</span>
                <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-black/30">
                  <div className="h-full rounded-full bg-sky-400" style={{ width: `${r.quotaBytes ? Math.min(100, (r.usedBytes / r.quotaBytes) * 100) : 8}%` }} />
                </div>
                <span className="w-36 text-right text-xs text-sub">{sizeText(r.usedBytes)}{r.quotaBytes ? ` / ${sizeText(r.quotaBytes)}` : " / ∞"}</span>
              </div>
            ))}
            {summary.top.length === 0 && <p className="text-sm text-sub">No vault usage yet.</p>}
          </div>
          <p className="mt-2 text-xs text-sub">Per-user limits are set in Admin → Storage limits; this panel is the read-only overview.</p>
        </>
      )}
    </section>
  );
}

// ─────────────────────────── incident banner control ────────────────────────

function IncidentControl({ rank }: { rank: number }) {
  const [text, setText] = useState("");
  const [tone, setTone] = useState<IncidentTone>("info");
  const [hours, setHours] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void loadIncident(true).then((i) => {
      if (i) {
        setText(i.text);
        setTone(i.tone);
      }
    });
  }, []);
  const save = async (clear = false) => {
    setBusy(true);
    try {
      await setIncident({ text: clear ? "" : text, tone, until: !clear && hours > 0 ? Date.now() + hours * 3_600_000 : null });
      toast(clear ? "Incident banner cleared" : "Incident banner is live", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not save the banner (migration applied?)", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className={card}>
      <h3 className="flex items-center gap-2 font-bold"><Megaphone className="size-4 text-amber-300" /> Incident banner</h3>
      <p className="mt-1 text-xs text-sub">Shown at the top of Nexus for everyone while it's set. Rank 3+ to change. Needs the 1.52.0 migration.</p>
      <div className="mt-3 space-y-2">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={240} placeholder="e.g. We're investigating slow message delivery — updates here." className={input} />
        <div className="flex flex-wrap items-center gap-2">
          <select value={tone} onChange={(e) => setTone(e.target.value as IncidentTone)} className={cn(input, "w-auto")}>
            {INCIDENT_TONES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
          <select value={hours} onChange={(e) => setHours(Number(e.target.value))} className={cn(input, "w-auto")}>
            <option value={0}>Until cleared</option>
            <option value={1}>For 1 hour</option>
            <option value={6}>For 6 hours</option>
            <option value={24}>For 24 hours</option>
          </select>
          <button disabled={busy || rank < 3} onClick={() => void save()} className="rounded-full bg-accent px-4 py-2 text-xs font-bold text-white disabled:opacity-40">Publish</button>
          <button disabled={busy || rank < 3} onClick={() => void save(true)} className={smallBtn}>Clear</button>
        </div>
      </div>
    </section>
  );
}

// ─────────────────────────── backup/export checker ──────────────────────────

const BACKUP_KEY = "nexus.backupFacts.v1";
const EMPTY_FACTS: ExportFacts = { generatedAt: null, tables: 0, rows: 0, hasChecksum: false, hasMediaManifest: false, sizeBytes: 0 };

function BackupChecker() {
  const [facts, setFacts] = useState<ExportFacts>(() => {
    try {
      const raw = localStorage.getItem(BACKUP_KEY);
      return raw ? { ...EMPTY_FACTS, ...(JSON.parse(raw) as Partial<ExportFacts>) } : EMPTY_FACTS;
    } catch {
      return EMPTY_FACTS;
    }
  });
  const checks = useMemo(() => backupChecks(facts, Date.now()), [facts]);
  const verdict = backupVerdict(checks);
  const save = (next: ExportFacts) => {
    setFacts(next);
    try { localStorage.setItem(BACKUP_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };
  const num = (v: string) => Math.max(0, Math.floor(Number(v) || 0));
  return (
    <section className={card}>
      <h3 className="flex items-center gap-2 font-bold"><DatabaseBackup className="size-4 text-emerald-300" /> Backup / export checker</h3>
      <p className="mt-1 text-xs text-sub">Record the facts of your last real export (Supabase dashboard → Database → Backups / a pg_dump) and Nexus grades its health. Facts live on this device.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <label className="text-xs text-sub">Export date<input type="date" value={facts.generatedAt ? new Date(facts.generatedAt).toISOString().slice(0, 10) : ""} onChange={(e) => save({ ...facts, generatedAt: e.target.value ? Date.parse(e.target.value) : null })} className={cn(input, "mt-1")} /></label>
        <label className="text-xs text-sub">Tables<input type="number" min={0} value={facts.tables || ""} onChange={(e) => save({ ...facts, tables: num(e.target.value) })} className={cn(input, "mt-1")} /></label>
        <label className="text-xs text-sub">Rows<input type="number" min={0} value={facts.rows || ""} onChange={(e) => save({ ...facts, rows: num(e.target.value) })} className={cn(input, "mt-1")} /></label>
        <label className="text-xs text-sub">Size (MB)<input type="number" min={0} value={facts.sizeBytes ? Math.round(facts.sizeBytes / 1_000_000) : ""} onChange={(e) => save({ ...facts, sizeBytes: num(e.target.value) * 1_000_000 })} className={cn(input, "mt-1")} /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={facts.hasChecksum} onChange={(e) => save({ ...facts, hasChecksum: e.target.checked })} className="size-4 accent-[#5865f2]" /> SHA-256 recorded</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={facts.hasMediaManifest} onChange={(e) => save({ ...facts, hasMediaManifest: e.target.checked })} className="size-4 accent-[#5865f2]" /> Media manifest included</label>
      </div>
      <p className="mt-3 text-sm font-bold">{verdict.label} — {verdict.ok}/{verdict.total} checks pass</p>
      <ul className="mt-2 space-y-1">
        {checks.map((c) => (
          <li key={c.id} className="flex items-baseline gap-2 text-sm">
            <span>{c.ok ? "✅" : "❌"}</span>
            <span className="font-semibold">{c.label}</span>
            <span className="text-xs text-sub">{c.detail}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ─────────────────────────── release-day checklist ──────────────────────────

const RELEASE_KEY = "nexus.releaseDay.v1";

function ReleaseDayChecklist() {
  const [done, setDone] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem(RELEASE_KEY) ?? "{}") as Record<string, boolean>; } catch { return {}; }
  });
  const [health, setHealth] = useState<{ build: string; db: string } | null>(null);
  useEffect(() => {
    void fetch("/api/health").then((r) => r.json()).then((j) => setHealth({ build: String(j.build ?? ""), db: String(j.db ?? "") })).catch(() => undefined);
  }, []);
  const autoDone = (id: string): boolean | null => {
    if (!health) return null;
    if (id === "deployed") return health.build.length >= 7;
    if (id === "health") return health.db === "ok";
    if (id === "version") return health.build.length >= 7; // build live; version text ships with the same deploy
    return null;
  };
  const effective = useMemo(() => {
    const out: Record<string, boolean> = { ...done };
    for (const item of RELEASE_DAY_ITEMS) {
      const a = autoDone(item.id);
      if (a !== null) out[item.id] = a;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done, health]);
  const progress = releaseProgress(effective);
  const toggle = (id: string) => {
    const next = { ...done, [id]: !effective[id] };
    setDone(next);
    try { localStorage.setItem(RELEASE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };
  return (
    <section className={card}>
      <h3 className="flex items-center gap-2 font-bold"><Rocket className="size-4 text-violet-300" /> Release-day checklist · v{NEXUS_RELEASE.version}</h3>
      <p className="mt-1 text-xs text-sub">Health-linked items check themselves against /api/health{health ? ` (live build ${health.build.slice(0, 7)}, db ${health.db})` : ""}. The rest are honest manual ticks, saved on this device.</p>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-black/30">
        <div className="h-full rounded-full bg-violet-400" style={{ width: `${progress.pct}%` }} />
      </div>
      <p className="mt-1 text-xs text-sub">{progress.done}/{progress.total} done</p>
      <ul className="mt-2 space-y-1">
        {RELEASE_DAY_ITEMS.map((item) => {
          const auto = autoDone(item.id);
          return (
            <li key={item.id}>
              <button onClick={() => toggle(item.id)} className="flex w-full items-baseline gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-hover">
                <span>{effective[item.id] ? "✅" : "⬜"}</span>
                <span className="text-sm font-semibold">{item.label}{auto !== null && <span className="ml-2 rounded-full bg-black/30 px-2 py-0.5 text-[10px] font-bold text-sub">AUTO</span>}</span>
                <span className="ml-auto hidden text-xs text-sub sm:block">{item.hint}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <button onClick={() => { setDone({}); try { localStorage.removeItem(RELEASE_KEY); } catch { /* ignore */ } }} className={smallBtn}>Reset for the next release</button>
    </section>
  );
}
