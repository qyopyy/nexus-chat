"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase, errorText } from "@/lib/supabase";
import { toast } from "@/store/app";
import { parseSize, sizeText, sourceText, usedRatio } from "@/lib/storageLimits";

type Row = {
  id: string;
  username: string;
  display_name: string | null;
  site_role: string;
  used_bytes: number;
  files: number;
  limit_bytes: number | null;
  source: string;
  custom_bytes: number | null;
  custom_unlimited: boolean;
  note: string | null;
  /** newest file upload; arrives with the 1.68 storage migration */
  last_file_at?: string | null;
};

type SortMode = "usage" | "name" | "files" | "active";
type Overview = { default_bytes: number | null; total_bytes: number; files: number; over_limit: number };

const PRESETS = ["1 GB", "5 GB", "20 GB", "100 GB", "1 TB"];

/** Admin: see everyone's storage, set the default size, and give any account a custom size or unlimited. */
export default function StorageLimits() {
  const [rows, setRows] = useState<Row[]>([]);
  const [ov, setOv] = useState<Overview | null>(null);
  const [q, setQ] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("usage");
  const sortedRows = [...rows].sort((a, b) => {
    if (sortMode === "name") return a.username.localeCompare(b.username);
    if (sortMode === "files") return Number(b.files) - Number(a.files);
    if (sortMode === "active") return String(b.last_file_at ?? "").localeCompare(String(a.last_file_at ?? ""));
    return Number(b.used_bytes) - Number(a.used_bytes);
  });
  const [def, setDef] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async (search: string) => {
    const [u, o] = await Promise.all([supabase.rpc("admin_storage_users", { p_search: search, p_limit: 100 }), supabase.rpc("admin_storage_overview")]);
    if (u.error) return toast(errorText(u.error), "error");
    setRows((u.data ?? []) as Row[]);
    if (!o.error) setOv(o.data as Overview);
  }, []);

  const [stamp, setStamp] = useState<number | null>(null);
  useEffect(() => {
    const t = setTimeout(() => void load(q).then(() => setStamp(Date.now())), 250);
    return () => clearTimeout(t);
  }, [q, load]);

  // live: refresh every 4 seconds while this tab is showing (usage changes the moment someone uploads or deletes)
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") void load(q).then(() => setStamp(Date.now()));
    };
    const t = setInterval(() => { if (!document.hidden) tick(); }, 10_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [q, load]);

  const run = async (fn: () => PromiseLike<{ error: unknown }>, ok: string) => {
    setBusy(true);
    const { error } = await fn();
    setBusy(false);
    if (error) return toast(errorText(error as Parameters<typeof errorText>[0]), "error");
    toast(ok, "success");
    await load(q);
  };

  const saveDefault = (unlimited: boolean) => {
    const bytes = unlimited ? null : parseSize(def);
    if (!unlimited && bytes == null) return toast("Type a size like 5 GB (1 MB – 100 TB).", "error");
    // Consequence confirm (1.69.0): the default applies to every free
    // account at once, and a smaller default can put people over their cap.
    const over = ov ? Number(ov.over_limit) : 0;
    if (!confirm(unlimited
      ? "Make the default storage UNLIMITED for every free account? Anyone currently over a finite default stops being capped. Per-user custom sizes are not changed."
      : `Set the default storage to ${sizeText(bytes)} for every free account? Accounts already using more than that become over their limit (uploads blocked) until they clean up or you raise them. ${over ? `${over} account(s) are over the CURRENT default already.` : ""}`)) return;
    void run(() => supabase.rpc("admin_set_default_storage", { p_bytes: bytes }), unlimited ? "Default is now unlimited" : `Default is now ${sizeText(bytes)}`);
    setDef("");
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs text-sub">
        <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400/70" /><span className="relative inline-flex size-2 rounded-full bg-emerald-400" /></span>
        Live · updates every few seconds{stamp ? ` · ${new Date(stamp).toLocaleTimeString()}` : ""}
      </div>
      <div className="grid grid-cols-3 gap-2 text-center text-sm">
        <Stat label="Default for free users" value={ov ? sizeText(ov.default_bytes) : "…"} />
        <Stat label="Stored in total" value={ov ? sizeText(Number(ov.total_bytes)) : "…"} />
        <Stat label="Over their limit" value={ov ? String(ov.over_limit) : "…"} />
      </div>

      <div className="rounded-2xl bg-chat p-3">
        <div className="text-sm font-semibold">Default size for free accounts</div>
        <p className="text-xs text-sub">Admins, moderators, VIPs, Premium and Founders are always unlimited unless you set a custom size for them.</p>
        <p className="mt-1 text-xs text-sub">
          Founders can also set this from inside Drive:{" "}
          <a href="/drive/app" className="font-semibold text-accent underline">
            open the Nexus Drive app
          </a>{" "}
          → Drive settings → Storage.
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input value={def} onChange={(e) => setDef(e.target.value)} placeholder="e.g. 5 GB" className="min-w-0 flex-1 basis-28 rounded-full bg-side px-4 py-2.5 text-base outline-none" />
          <button type="button" disabled={busy} onClick={() => saveDefault(false)} className="rounded-full bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Set default</button>
          <button type="button" disabled={busy} onClick={() => saveDefault(true)} className="rounded-full bg-side px-4 py-2.5 text-sm font-semibold text-sub">Unlimited</button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a user…" className="min-w-0 flex-1 rounded-full bg-chat px-4 py-3 text-base outline-none" />
        <label className="flex shrink-0 items-center gap-1.5 text-xs text-sub">
          Sort
          <select value={sortMode} onChange={(e) => setSortMode(e.target.value as SortMode)} className="rounded-full bg-chat px-3 py-2.5 text-xs font-semibold text-txt outline-none" aria-label="Sort users">
            <option value="usage">Most storage</option>
            <option value="files">Most files</option>
            <option value="active">Recently active</option>
            <option value="name">Name</option>
          </select>
        </label>
      </div>

      <ul className="divide-y divide-line">
        {sortedRows.map((r) => (
          <UserRow key={r.id} r={r} open={open === r.id} busy={busy} onToggle={() => setOpen(open === r.id ? null : r.id)} onSet={(mode, bytes, note) => { if (confirmUserSet(r, mode, bytes)) void run(() => supabase.rpc("admin_set_user_storage", { p_user: r.id, p_mode: mode, p_bytes: bytes, p_note: note || null }), `@${r.username}: saved`); }} />
        ))}
        {!rows.length && <li className="py-3 text-sm text-sub">No users found.</li>}
      </ul>
    </div>
  );
}

/** Wrap a per-user quota change in a consequence-naming confirm (1.69.0). */
function confirmUserSet(r: Row, mode: "default" | "unlimited" | "custom", bytes: number | null): boolean {
  const used = Number(r.used_bytes);
  if (mode === "custom" && bytes != null && bytes < used)
    return confirm(`Set @${r.username}'s storage to ${sizeText(bytes)}? They are already using ${sizeText(used)} — they will be OVER their limit and blocked from uploading until they delete files or you raise the cap.`);
  if (mode === "unlimited") return confirm(`Give @${r.username} UNLIMITED storage? They will have no cap at all until you change it back.`);
  if (mode === "default") return confirm(`Reset @${r.username} to the default storage size? Any custom size or unlimited grant for them is removed.`);
  return confirm(`Set @${r.username}'s storage to ${sizeText(bytes)}? They are currently using ${sizeText(used)}.`);
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-chat p-2">
      <div className="text-base font-bold">{value}</div>
      <div className="text-[0.7rem] text-sub">{label}</div>
    </div>
  );
}

function UserRow({ r, open, busy, onToggle, onSet }: { r: Row; open: boolean; busy: boolean; onToggle: () => void; onSet: (mode: "default" | "unlimited" | "custom", bytes: number | null, note: string) => void }) {
  const [size, setSize] = useState("");
  const [note, setNote] = useState(r.note ?? "");
  const used = Number(r.used_bytes);
  const ratio = usedRatio(used, r.limit_bytes);
  const custom = () => {
    const b = parseSize(size);
    if (b == null) return toast("Type a size like 20 GB or 1.5 TB (1 MB – 100 TB).", "error");
    onSet("custom", b, note);
  };
  return (
    <li className="py-2">
      <button type="button" onClick={onToggle} className="flex w-full items-center gap-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">@{r.username} <span className="font-normal text-sub">· {r.site_role}</span></span>
          <span className="block text-xs text-sub">
            {sizeText(used)} of {sizeText(r.limit_bytes)} · {r.files} files · {sourceText(r.source)}
            {r.last_file_at ? ` · last file ${new Date(r.last_file_at).toLocaleDateString([], { dateStyle: "medium" })}` : ""}
          </span>
          {r.limit_bytes != null && (
            <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-black/20">
              <span className="block h-full" style={{ width: `${Math.max(2, ratio * 100)}%`, background: ratio >= 1 ? "#ed4245" : ratio > 0.85 ? "#faa61a" : "#3ba55d" }} />
            </span>
          )}
        </span>
        <span className="text-sub">{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-2 rounded-2xl bg-chat p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {PRESETS.map((p) => (
              <button key={p} type="button" onClick={() => setSize(p)} className="rounded-full bg-side px-3 py-1.5 text-xs font-semibold text-sub hover:text-txt">{p}</button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input value={size} onChange={(e) => setSize(e.target.value)} placeholder="Custom size" className="min-w-0 flex-1 basis-28 rounded-full bg-side px-4 py-2.5 text-base outline-none" />
            <button type="button" disabled={busy} onClick={custom} className="rounded-full bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Set size</button>
            <button type="button" disabled={busy} onClick={() => onSet("unlimited", null, note)} className="rounded-full bg-side px-4 py-2.5 text-sm font-semibold">Unlimited</button>
            <button type="button" disabled={busy} onClick={() => onSet("default", null, "")} className="rounded-full bg-side px-4 py-2.5 text-sm font-semibold text-sub">Back to default</button>
          </div>
          <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} placeholder="Note (optional, only admins see it)" className="w-full rounded-full bg-side px-4 py-2.5 text-base outline-none" />
        </div>
      )}
    </li>
  );
}
