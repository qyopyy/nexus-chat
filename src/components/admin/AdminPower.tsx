"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, DatabaseBackup, Gauge, Megaphone, Rocket, Square, X } from "lucide-react";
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
      <QuotaCleanupAssistant rank={rank} />
      <FeatureFlagsPanel rank={rank} />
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
            <span className={c.ok ? "text-emerald-400" : "text-rose-400"}>{c.ok ? <Check className="size-4" /> : <X className="size-4" />}</span>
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
                <span className={effective[item.id] ? "text-emerald-400" : "text-sub"}>{effective[item.id] ? <Check className="size-4" /> : <Square className="size-4" />}</span>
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

// ─────────────────── quota cleanup assistant + orphan reaper (slate 2026-12-23) ───────────────────

import { cleanupPlan, fmtBytes, overLimitUsers, storageVerdict, type StorageUserRow as QUserRow } from "@/lib/quotaCleanup";
import { Eraser, FileSearch } from "lucide-react";

type BreakdownRow = { kind: string; bytes: number; files: number };
type OrphanRow = { path: string; bytes: number; created_at: string; reason: string };
type OrphanPayload = { total_objects: number; total_bytes: number; rows: OrphanRow[] };

function QuotaCleanupAssistant({ rank }: { rank: number }) {
  const [users, setUsers] = useState<QUserRow[]>([]);
  const [kinds, setKinds] = useState<BreakdownRow[]>([]);
  const [overview, setOverviewQ] = useState<{ default_bytes: number; total_bytes: number } | null>(null);
  const [orphans, setOrphans] = useState<OrphanRow[] | null>(null);
  const [orphanTotals, setOrphanTotals] = useState<{ objects: number; bytes: number } | null>(null);
  const [orphanNote, setOrphanNote] = useState("");
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const [o, u, b, orph] = await Promise.all([
      supabase.rpc("admin_storage_overview"),
      supabase.rpc("admin_storage_users", { p_search: "", p_limit: 200 }),
      supabase.rpc("admin_storage_breakdown"),
      supabase.rpc("admin_storage_orphans", { p_limit: 500 }),
    ]);
    if (!o.error && o.data) setOverviewQ(o.data as { default_bytes: number; total_bytes: number });
    if (!u.error) {
      const ov = (!o.error && o.data ? o.data : null) as { default_bytes: number } | null;
      const def = ov && ov.default_bytes > 0 ? ov.default_bytes : null;
      setUsers(
        ((u.data ?? []) as { id: string; username: string; used_bytes: number; files?: number; limit_bytes: number | null }[]).map((r) => ({
          user_id: r.id,
          username: r.username,
          bytes: Number(r.used_bytes) || 0,
          files: Number(r.files) || 0,
          limit_bytes: r.limit_bytes !== null && r.limit_bytes !== undefined ? (r.limit_bytes > 0 ? r.limit_bytes : null) : def,
          unlimited: r.limit_bytes === 0,
        })),
      );
    }
    if (!b.error && b.data) {
      const bd = b.data as { by_kind?: BreakdownRow[] };
      setKinds((bd.by_kind ?? []).map((k) => ({ kind: k.kind, bytes: Number(k.bytes) || 0, files: Number(k.files) || 0 })));
    }
    if (!orph.error && orph.data) {
      const payload = orph.data as OrphanPayload;
      setOrphans(payload.rows ?? []);
      setOrphanTotals({ objects: Number(payload.total_objects) || 0, bytes: Number(payload.total_bytes) || 0 });
      setOrphanNote("");
    } else {
      setOrphans(null);
      setOrphanTotals(null);
      setOrphanNote("The breakdown/orphan RPCs arrive with the Dec 23 slate migration — until it's applied, this assistant works from the overview numbers only.");
    }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (rank >= 3) void load();
  }, [rank, load]);

  const orphanSummary = useMemo(
    () => (orphanTotals ? { total_objects: orphanTotals.objects, total_bytes: orphanTotals.bytes } : null),
    [orphanTotals],
  );
  const plan = useMemo(
    () =>
      cleanupPlan({
        totalBytes: overview?.total_bytes ?? 0,
        orphans: orphanSummary,
        users,
        byKind: kinds,
        defaultBytes: overview && overview.default_bytes > 0 ? overview.default_bytes : null,
      }),
    [overview, orphanSummary, users, kinds],
  );
  const over = useMemo(() => overLimitUsers(users), [users]);

  if (rank < 3) return null;
  return (
    <>
      <section className={card}>
        <h3 className="flex items-center gap-2 font-bold">
          <Eraser className="size-4 text-emerald-300" /> Supabase quota cleanup assistant
          <button onClick={() => void load()} className={cn(smallBtn, "ml-auto")}>
            Re-scan
          </button>
        </h3>
        <p className="mt-1 text-sm text-sub">{loaded ? storageVerdict(overview?.total_bytes ?? 0, orphanSummary, over.length) : "Scanning storage…"}</p>
        {orphanNote && <p className="mt-1 text-xs text-amber-200/90">{orphanNote}</p>}
        {kinds.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {kinds.map((k) => (
              <span key={k.kind} className="rounded-full bg-black/25 px-2.5 py-1 text-xs font-semibold">
                {k.kind}: {fmtBytes(k.bytes)} · {k.files.toLocaleString()} files
              </span>
            ))}
          </div>
        )}
        <div className="mt-3 space-y-2">
          {plan.map((s, i) => (
            <div key={s.id} className="flex items-start gap-3 rounded-xl bg-black/20 px-3 py-2.5">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-emerald-400/20 text-xs font-black text-emerald-300">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold">
                  {s.title} {s.bytes > 0 && <span className="text-emerald-300">· frees ~{fmtBytes(s.bytes)}</span>}
                </div>
                <p className="text-xs text-sub">{s.detail}</p>
              </div>
            </div>
          ))}
          {loaded && plan.length === 0 && <p className="text-sm text-sub">Nothing to clean — storage is healthy.</p>}
        </div>
        <p className="mt-2 text-xs text-sub">
          Context: Supabase warned the org is over its plan quota (projects restricted from 2027-01-08 if it stays over). This assistant only advises — deletions happen in the Supabase dashboard, never automatically.
        </p>
      </section>

      <section className={card}>
        <h3 className="flex items-center gap-2 font-bold">
          <FileSearch className="size-4 text-rose-300" /> Orphan storage reaper — report
        </h3>
        {orphans === null ? (
          <p className="mt-1 text-sm text-sub">Waiting on the slate migration RPC (<code>admin_storage_orphans</code>). Nothing is deleted by this panel — ever.</p>
        ) : orphans.length === 0 ? (
          <p className="mt-1 text-sm text-sub">No orphaned objects found — every storage object has a Drive row. 🎉</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-sub">
              {orphanTotals?.objects ?? orphans.length} object{(orphanTotals?.objects ?? orphans.length) === 1 ? "" : "s"} · {fmtBytes(orphanSummary?.total_bytes ?? 0)} reclaimable
              {orphans.length < (orphanTotals?.objects ?? 0) ? ` (largest ${orphans.length} listed)` : ""}. Delete these paths in Supabase → Storage → user-vault after double-checking.
            </p>
            <div className="mt-2 max-h-56 space-y-1 overflow-y-auto pr-1">
              {orphans.map((r) => (
                <div key={r.path} className="flex items-center gap-2 rounded-lg bg-black/20 px-2.5 py-1.5 font-mono text-[11px]">
                  <span className="min-w-0 flex-1 truncate" title={r.path}>
                    {r.path}
                  </span>
                  <span className="shrink-0 font-sans text-sub">{r.reason}</span>
                  <span className="shrink-0 font-bold">{fmtBytes(Number(r.bytes) || 0)}</span>
                </div>
              ))}
            </div>
            <button
              className={cn(smallBtn, "mt-3")}
              onClick={() => {
                const text = orphans.map((r) => `${r.path}\t${r.bytes}\t${r.reason}`).join("\n");
                void navigator.clipboard?.writeText(`Orphaned storage objects (${orphans.length}, ${fmtBytes(orphanSummary?.total_bytes ?? 0)})\n${text}`);
                toast("Orphan report copied", "success");
              }}
            >
              Copy report
            </button>
          </>
        )}
      </section>
    </>
  );
}

// ─────────────────── feature-flag panel (slate 2026-12-23) ───────────────────

import { featureFlags, loadFeatureFlags, type FeatureFlags } from "@/lib/featureFlags";
import { Flag } from "lucide-react";

const FLAG_META: { key: keyof FeatureFlags; label: string; hint: string }[] = [
  { key: "phone_link", label: "Phone Link", hint: "Device pairing + handset features" },
  { key: "locator", label: "Locator", hint: "Friend location sharing surface" },
  { key: "live_stage", label: "Live stage", hint: "Stage channels and live rooms" },
  { key: "vault_uploads", label: "Drive uploads", hint: "Turning this off blocks new vault uploads app-wide" },
  { key: "format_convert", label: "Format converter", hint: "In-app media conversion tools" },
  { key: "soundcloud_import", label: "SoundCloud import", hint: "Import tracks from SoundCloud links" },
  { key: "link_import", label: "Link import", hint: "Import media from pasted links" },
  { key: "distribution_panel", label: "Distribution panel", hint: "The distribution hub in the sidebar" },
];

function FeatureFlagsPanel({ rank }: { rank: number }) {
  const [flags, setFlags] = useState<FeatureFlags>(() => featureFlags());
  const [busy, setBusy] = useState<string>("");
  const [note, setNote] = useState("");
  useEffect(() => {
    void loadFeatureFlags().then((f) => setFlags({ ...f }));
  }, []);
  if (rank < 3) return null;
  const toggle = async (key: keyof FeatureFlags, on: boolean) => {
    setBusy(key);
    const { error } = await supabase.rpc("admin_set_feature_flag", { p_key: key, p_on: on });
    setBusy("");
    if (error) {
      setNote("Flag writes arrive with the Dec 23 slate migration (admin_set_feature_flag) — until it's applied, flags are read-only here.");
      toast("Couldn't save that flag yet", "error");
      return;
    }
    setFlags((f) => ({ ...f, [key]: on }));
    setNote("");
    toast(`${key} turned ${on ? "ON" : "OFF"} for everyone`, "success");
  };
  return (
    <section className={card}>
      <h3 className="flex items-center gap-2 font-bold">
        <Flag className="size-4 text-violet-300" /> Feature flags
      </h3>
      <p className="mt-1 text-xs text-sub">Kill switches for whole surfaces. Changes apply to everyone on their next flag refresh (~15 s) and are written to the audit log.</p>
      {note && <p className="mt-1 text-xs text-amber-200/90">{note}</p>}
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {FLAG_META.map(({ key, label, hint }) => (
          <div key={key} className="flex items-center gap-3 rounded-xl bg-black/20 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold">{label}</div>
              <div className="truncate text-xs text-sub">{hint}</div>
            </div>
            <button
              role="switch"
              aria-checked={flags[key]}
              disabled={busy === key}
              onClick={() => void toggle(key, !flags[key])}
              className={cn("relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-40", flags[key] ? "bg-emerald-500" : "bg-white/20")}
            >
              <span className={cn("absolute top-0.5 size-5 rounded-full bg-white transition-all", flags[key] ? "left-[22px]" : "left-0.5")} />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
