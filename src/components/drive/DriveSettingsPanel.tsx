"use client";

// Drive Settings (1.58.0) — one panel shared by Studio Drive, the Drive app
// and the standalone Drive app: Drive-only theme, default view, auto-sort,
// default upload folder, confirm-before-delete. Founders (rank 5) also get
// the Storage section: the default quota for everyone + per-user overrides,
// on top of the existing storage RPCs (see lib/driveQuota.ts). Non-founders
// never see that section.

import { useEffect, useRef, useState } from "react";
import { Check, Crown, FolderOpen, Loader2, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { DRIVE_THEMES, type DriveThemeId } from "@/lib/driveSettings";
import { setDriveSettings, useDriveSettings } from "@/lib/driveSettingsStore";
import { GB, parseSize, sizeText } from "@/lib/storageLimits";
import { fetchStorageOverview, fetchStorageUsers, setDefaultStorage, setUserStorage, type StorageUserRow } from "@/lib/driveQuotaClient";
import { fmtBytes } from "@/lib/protect";
import { SessionsSection } from "@/components/drive/DriveMega";
import { exportMyData } from "@/lib/exportMyData";
import { toast, useApp } from "@/store/app";

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", on ? "bg-accent" : "bg-white/20")}>
      <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-all", on ? "left-[22px]" : "left-0.5")} />
    </button>
  );
}

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-txt">{title}</div>
        {hint && <div className="mt-0.5 text-xs text-sub">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

const PRESET_GB = [5, 25, 100, 500];

function FounderStorage() {
  const [defBytes, setDefBytes] = useState<number | null | undefined>(undefined);
  const [defCustom, setDefCustom] = useState("");
  const [defBusy, setDefBusy] = useState(false);
  const [defMsg, setDefMsg] = useState("");
  const [q, setQ] = useState("");
  const [users, setUsers] = useState<StorageUserRow[]>([]);
  const [searching, setSearching] = useState(false);
  const [customGb, setCustomGb] = useState<Record<string, string>>({});
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const [rowMsg, setRowMsg] = useState<Record<string, string>>({});
  const searchSeq = useRef(0);

  useEffect(() => {
    fetchStorageOverview()
      .then((o) => setDefBytes(o.default_bytes))
      .catch((e) => setDefMsg(e instanceof Error ? e.message : "Could not load the current default."));
  }, []);

  useEffect(() => {
    const seq = ++searchSeq.current;
    setSearching(true);
    const t = setTimeout(
      () =>
        fetchStorageUsers(q)
          .then((rows) => {
            if (searchSeq.current === seq) setUsers(rows);
          })
          .catch(() => {
            if (searchSeq.current === seq) setUsers([]);
          })
          .finally(() => {
            if (searchSeq.current === seq) setSearching(false);
          }),
      300,
    );
    return () => clearTimeout(t);
  }, [q]);

  const applyDefault = async (bytes: number | null) => {
    // Consequence confirm (1.69.0): this changes the cap for EVERY member at once.
    if (!confirm(bytes == null
      ? "Make the default quota UNLIMITED for every member? Anyone over a finite default stops being capped. Per-user overrides are not changed."
      : `Set the default quota to ${sizeText(bytes)} for every member? Members already using more than that become over their limit and can't upload until they clean up or get an override.`)) return;
    setDefBusy(true);
    setDefMsg("");
    try {
      await setDefaultStorage(bytes);
      setDefBytes(bytes);
      setDefMsg(bytes == null ? "Default is now Unlimited." : `Default is now ${sizeText(bytes)}.`);
    } catch (e) {
      setDefMsg(e instanceof Error ? e.message : "Could not save the default quota.");
    } finally {
      setDefBusy(false);
    }
  };

  const applyUser = async (u: StorageUserRow, mode: "default" | "unlimited" | "custom") => {
    let bytes: number | null = null;
    if (mode === "custom") {
      bytes = parseSize(customGb[u.id] ?? "");
      if (bytes == null) {
        setRowMsg((m) => ({ ...m, [u.id]: "Type a size like 20 GB first." }));
        return;
      }
    }
    // Consequence confirm (1.69.0), same rule as the admin storage page.
    if (mode === "custom" && bytes != null && bytes < u.used_bytes) {
      if (!confirm(`Set @${u.username} to ${sizeText(bytes)}? They already use ${fmtBytes(u.used_bytes)} — they'll be over their limit and blocked from uploading until they clean up.`)) return;
    } else if (mode === "unlimited") {
      if (!confirm(`Give @${u.username} UNLIMITED storage? No cap at all until you change it back.`)) return;
    } else if (mode === "default") {
      if (!confirm(`Reset @${u.username} to the default quota? Their override is removed.`)) return;
    }
    setRowBusy(u.id);
    setRowMsg((m) => ({ ...m, [u.id]: "" }));
    try {
      await setUserStorage(u.id, mode, bytes);
      const rows = await fetchStorageUsers(q);
      setUsers(rows);
      setRowMsg((m) => ({ ...m, [u.id]: mode === "default" ? "Back on the default quota." : mode === "unlimited" ? "Unlimited now." : `Set to ${sizeText(bytes!)}.` }));
    } catch (e) {
      setRowMsg((m) => ({ ...m, [u.id]: e instanceof Error ? e.message : "Could not save." }));
    } finally {
      setRowBusy(null);
    }
  };

  const chip = (active: boolean) => cn("rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition", active ? "bg-accent text-white ring-accent" : "bg-panel text-sub ring-line hover:text-txt");

  return (
    <div className="border-t border-line pt-2">
      <div className="flex items-center gap-2 pt-2">
        <Crown className="size-4 text-amber-400" />
        <h3 className="text-sm font-bold text-txt">Storage — founder</h3>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-sub">
        The default quota applies to every member without a staff/premium tier or a personal override. The database still enforces every limit when a file is saved.
      </p>

      <div className="mt-3 text-xs font-semibold uppercase tracking-wide text-faint">Default quota for everyone</div>
      {defBytes === undefined ? (
        <div className="mt-2 flex items-center gap-2 text-xs text-sub"><Loader2 className="size-3.5 animate-spin" /> Loading…</div>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button className={chip(defBytes == null)} disabled={defBusy} onClick={() => void applyDefault(null)}>Unlimited</button>
          {PRESET_GB.map((g) => (
            <button key={g} className={chip(defBytes === g * GB)} disabled={defBusy} onClick={() => void applyDefault(g * GB)}>{g} GB</button>
          ))}
          <span className="ml-1 flex items-center gap-1.5">
            <input value={defCustom} onChange={(e) => setDefCustom(e.target.value)} placeholder="Custom, e.g. 2 TB" className="w-32 rounded-lg bg-panel px-2.5 py-1.5 text-xs text-txt outline-none ring-1 ring-line placeholder:text-faint focus:ring-accent" />
            <button
              className="rounded-lg bg-panel px-2.5 py-1.5 text-xs font-semibold text-txt ring-1 ring-line hover:bg-hover disabled:opacity-50"
              disabled={defBusy || parseSize(defCustom) == null}
              onClick={() => {
                const b = parseSize(defCustom);
                if (b != null) void applyDefault(b);
              }}
            >
              Set
            </button>
          </span>
          {defBusy && <Loader2 className="size-3.5 animate-spin text-sub" />}
        </div>
      )}
      {defMsg && <div className="mt-1.5 text-xs text-sub">{defMsg}</div>}

      <div className="mt-4 text-xs font-semibold uppercase tracking-wide text-faint">Per-user override</div>
      <div className="mt-2 flex items-center gap-2 rounded-xl bg-panel px-3 py-2 ring-1 ring-line focus-within:ring-accent">
        <Search className="size-4 shrink-0 text-faint" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a member…" className="min-w-0 flex-1 bg-transparent text-sm text-txt outline-none placeholder:text-faint" />
        {searching && <Loader2 className="size-3.5 animate-spin text-sub" />}
      </div>
      <div className="mt-2 divide-y divide-line">
        {users.map((u) => (
          <div key={u.id} className="py-2.5">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-sm font-semibold text-txt">{u.display_name || u.username}</span>
              <span className="text-xs text-faint">@{u.username}</span>
              <span className="ml-auto text-xs text-sub">
                {fmtBytes(u.used_bytes)} used · {u.limit_bytes == null ? "Unlimited" : sizeText(u.limit_bytes)}
                {u.source === "custom" ? " (override)" : u.source !== "default" ? ` (${u.source})` : ""}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <button className={chip(false)} disabled={rowBusy === u.id} onClick={() => void applyUser(u, "unlimited")}>Unlimited</button>
              <input
                value={customGb[u.id] ?? ""}
                onChange={(e) => setCustomGb((m) => ({ ...m, [u.id]: e.target.value }))}
                placeholder="e.g. 20 GB"
                className="w-24 rounded-full bg-panel px-2.5 py-1.5 text-xs text-txt outline-none ring-1 ring-line placeholder:text-faint focus:ring-accent"
              />
              <button className={chip(false)} disabled={rowBusy === u.id} onClick={() => void applyUser(u, "custom")}>Set size</button>
              <button className={chip(false)} disabled={rowBusy === u.id} onClick={() => void applyUser(u, "default")}>Reset to default</button>
              {rowBusy === u.id && <Loader2 className="size-3.5 animate-spin text-sub" />}
            </div>
            {rowMsg[u.id] && <div className="mt-1 text-xs text-sub">{rowMsg[u.id]}</div>}
          </div>
        ))}
        {!searching && users.length === 0 && <div className="py-3 text-xs text-faint">No members match.</div>}
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-faint">The same controls also live in Admin → Owner desk → Storage limits.</p>
    </div>
  );
}

/** Standalone-app idle auto-lock (1.69.0): a device-local flag the /drive/app shell reads. */
export const AUTOLOCK_KEY = "nexus.drive.autolock.v1";
function AutoLockRow() {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(AUTOLOCK_KEY) !== "0";
    } catch {
      return true;
    }
  });
  return (
    <Row title="Auto-lock the Drive app" hint="In the standalone Drive app, 5 quiet minutes locks the screen — your account password opens it again. The password is never stored.">
      <Toggle
        on={on}
        onChange={(v) => {
          setOn(v);
          try {
            localStorage.setItem(AUTOLOCK_KEY, v ? "1" : "0");
          } catch {
            /* ignore */
          }
        }}
        label="Auto-lock the Drive app"
      />
    </Row>
  );
}

export default function DriveSettingsPanel({ folders, founder, onClose }: { folders: string[]; founder: boolean; onClose: () => void }) {
  const s = useDriveSettings();
  const userId = useApp((st) => st.userId);
  const [exporting, setExporting] = useState(false);
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Drive settings" onClick={onClose}>
      <div className="drive-scope max-h-[88dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-3xl bg-chat p-5 pb-safe-2 shadow-2xl ring-1 ring-line sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <h2 className="flex-1 text-base font-bold text-txt">Drive settings</h2>
          <button onClick={onClose} aria-label="Close settings" className="grid size-8 place-items-center rounded-full text-sub hover:bg-hover hover:text-txt"><X className="size-5" /></button>
        </div>

        <div className="mt-1 text-xs font-semibold uppercase tracking-wide text-faint">Drive theme</div>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {DRIVE_THEMES.map((t) => (
            <button
              key={t.id}
              onClick={() => setDriveSettings({ theme: t.id as DriveThemeId })}
              aria-pressed={s.theme === t.id}
              className={cn("rounded-2xl p-3 text-left ring-2 transition", s.theme === t.id ? "bg-panel ring-accent" : "bg-panel/60 ring-transparent hover:ring-line")}
            >
              <span className="flex items-center gap-1.5">
                {t.swatches.map((c) => (
                  <span key={c} className="size-4 rounded-full ring-1 ring-white/25" style={{ backgroundColor: c }} />
                ))}
                <span className="ml-1 flex-1 text-sm font-semibold text-txt">{t.label}</span>
                {s.theme === t.id && <Check className="size-4 text-accent" />}
              </span>
              <span className="mt-1.5 block text-xs leading-relaxed text-sub">{t.blurb}</span>
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-[11px] text-faint">Themes restyle Drive only. Reduced motion or Data Saver calms the glow.</p>

        <div className="divide-y divide-line">
          <Row title="Open in" hint="The view Drive starts with. You can still switch any time.">
            <div className="flex overflow-hidden rounded-full ring-1 ring-line">
              {(["list", "grid"] as const).map((v) => (
                <button key={v} onClick={() => setDriveSettings({ defaultView: v })} aria-pressed={s.defaultView === v} className={cn("px-3.5 py-1.5 text-xs font-semibold capitalize", s.defaultView === v ? "bg-accent text-white" : "bg-panel text-sub hover:text-txt")}>
                  {v}
                </button>
              ))}
            </div>
          </Row>
          <Row title="Auto-sort uploads" hint="File loose uploads at the Drive root into Music, Stems, Photos, Media or Docs by type.">
            <Toggle on={s.autoSort} onChange={(v) => setDriveSettings({ autoSort: v })} label="Auto-sort uploads" />
          </Row>
          <Row title="Default upload folder" hint="Where uploads go when you are not inside a folder (auto-sort can still reroute loose root uploads).">
            <span className="flex items-center gap-1.5">
              <FolderOpen className="size-4 text-faint" />
              <select
                value={s.defaultFolder}
                onChange={(e) => setDriveSettings({ defaultFolder: e.target.value })}
                className="max-w-44 rounded-lg bg-panel px-2 py-1.5 text-xs text-txt outline-none ring-1 ring-line"
                aria-label="Default upload folder"
              >
                <option value="">Drive root</option>
                {folders.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </span>
          </Row>
          <Row title="Confirm before deleting" hint="Ask before a file is deleted forever.">
            <Toggle on={s.confirmDelete} onChange={(v) => setDriveSettings({ confirmDelete: v })} label="Confirm before deleting" />
          </Row>
          <AutoLockRow />
        </div>

        {/* Your data + devices (v1.72.0) */}
        <div className="mt-4 space-y-3">
          <button
            disabled={exporting}
            onClick={() => {
              setExporting(true);
              void exportMyData()
                .then(() => toast("Your Nexus data download has started", "success"))
                .catch((e) => toast((e as Error).message || "Export failed", "error"))
                .finally(() => setExporting(false));
            }}
            className="flex w-full items-center gap-3 rounded-2xl bg-panel px-3.5 py-3 text-left hover:bg-hover disabled:opacity-50"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold">Download all my data</span>
              <span className="block text-xs text-sub">One JSON with your profile, messages, Drive index and more — straight to this device.</span>
            </span>
            {exporting && <Loader2 className="size-4 shrink-0 animate-spin" />}
          </button>
          {userId && <SessionsSection userId={userId} />}
        </div>

        {founder && <FounderStorage />}
      </div>
    </div>
  );
}
