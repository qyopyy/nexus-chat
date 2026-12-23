"use client";

// Admin Storage manager (1.68.0) — the full storage desk in one place:
// platform overview with a Vibely-style segmented by-kind bar, per-user
// quotas (the existing StorageLimits controls), the largest Drive files,
// and the orphan scan with guarded cleanup.
//
// Data honesty rules: every number comes from the storage RPCs. The
// breakdown + orphan *report* RPCs already live (slate23); the largest-
// files list, the admin file delete, the orphan purge and the extra
// overview counters arrive with migration
// 20261224000000_drive_unlimited_storage_admin.sql — until Martin applies
// it, those sections show a plain "needs the storage update" note instead
// of failing, and the unlimited-by-default policy stays pending (the
// quota controls below can still set Unlimited by hand today).

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Database, FileWarning, HardDrive, Loader2, RefreshCw, Trash2, Users } from "lucide-react";
import { toast } from "@/store/app";
import { sizeText } from "@/lib/storageLimits";
import {
  adminDeleteDriveFile,
  fetchLargestFiles,
  fetchStorageBreakdown,
  fetchStorageOrphans,
  fetchStorageOverview,
  isMissingRpc,
  purgeOrphans,
  type LargestFile,
  type StorageBreakdown,
  type StorageOrphans,
  type StorageOverview,
} from "@/lib/driveQuotaClient";
import StorageLimits from "./StorageLimits";

export const STORAGE_MIGRATION = "20261224000000_drive_unlimited_storage_admin.sql";

const KIND_COLORS: Record<string, string> = {
  "Music & audio": "#7c5cff",
  "Photos & images": "#a78bfa",
  "Media & video": "#5a3ee0",
  "Docs & other": "#52525b",
};

function PendingNote({ what }: { what: string }) {
  return (
    <div className="flex items-start gap-2 rounded-2xl bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-200">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <span>
        {what} arrives with the storage update (<code className="font-mono">{STORAGE_MIGRATION}</code>). It is written and shipped, but database migrations are
        only applied with Martin's approval — until then this section stays locked. Nothing is missing and no data is at risk.
      </span>
    </div>
  );
}

export default function StorageManager() {
  const [overview, setOverview] = useState<StorageOverview | null>(null);
  const [breakdown, setBreakdown] = useState<StorageBreakdown | null>(null);
  const [orphans, setOrphans] = useState<StorageOrphans | null>(null);
  const [largest, setLargest] = useState<LargestFile[] | null>(null);
  const [largestPending, setLargestPending] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr("");
    const [o, b, orph] = await Promise.allSettled([fetchStorageOverview(), fetchStorageBreakdown(), fetchStorageOrphans(200)]);
    if (o.status === "fulfilled") setOverview(o.value);
    else setErr(o.reason instanceof Error ? o.reason.message : "Could not load the storage overview.");
    if (b.status === "fulfilled") setBreakdown(b.value);
    if (orph.status === "fulfilled") setOrphans(orph.value);
    try {
      setLargest(await fetchLargestFiles(50));
      setLargestPending(false);
    } catch (e) {
      if (isMissingRpc(e)) {
        setLargest(null);
        setLargestPending(true);
      } else {
        setErr((prev) => prev || (e instanceof Error ? e.message : "Could not load the largest files."));
      }
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const purge = async () => {
    if (!orphans?.rows.length) return;
    setBusy(true);
    try {
      const res = await purgeOrphans(orphans.rows.map((r) => r.path));
      toast(`Removed ${res.deleted} orphaned entr${res.deleted === 1 ? "y" : "ies"} (${sizeText(res.bytes)})`, "success");
      setConfirmPurge(false);
      await load();
    } catch (e) {
      if (isMissingRpc(e)) toast("Orphan cleanup needs the storage update first — see the note above.", "error");
      else toast(e instanceof Error ? e.message : "Cleanup failed.", "error");
    } finally {
      setBusy(false);
    }
  };

  const deleteFile = async (f: LargestFile) => {
    if (!confirm(`Delete “${f.name}” (@${f.username ?? "unknown"}, ${sizeText(f.bytes)}) for good? This removes the file from their Drive and cannot be undone.`)) return;
    setDeletingId(f.id);
    try {
      await adminDeleteDriveFile(f.id);
      toast("File deleted", "success");
      await load();
    } catch (e) {
      if (isMissingRpc(e)) toast("Admin file delete needs the storage update first — see the note above.", "error");
      else toast(e instanceof Error ? e.message : "Delete failed.", "error");
    } finally {
      setDeletingId(null);
    }
  };

  const kinds = breakdown?.by_kind ?? [];
  const kindTotal = kinds.reduce((n, k) => n + Number(k.bytes), 0);
  const defaultPending = overview != null && overview.default_bytes != null;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-base font-bold">Storage manager</h2>
        <button onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-full bg-chat px-3 py-1.5 text-xs font-semibold text-sub hover:text-txt">
          <RefreshCw className="size-3.5" /> Refresh
        </button>
      </div>

      {defaultPending && (
        <div className="flex items-start gap-2 rounded-2xl bg-accent/10 p-3 text-xs leading-relaxed text-sub">
          <Database className="mt-0.5 size-4 shrink-0 text-accent" />
          <span>
            <b className="text-txt">Unlimited-by-default is pending.</b> The current default quota is still {sizeText(overview.default_bytes)} per member. It
            becomes Unlimited when the storage update (<code className="font-mono">{STORAGE_MIGRATION}</code>) is applied — or right away, if a founder sets
            “Unlimited” in the quota controls below.
          </span>
        </div>
      )}
      {err && (
        <div className="rounded-2xl bg-dnd/10 p-3 text-xs text-dnd" role="alert">
          {err}
        </div>
      )}

      {/* platform overview */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-3xl bg-chat p-3.5">
          <HardDrive className="size-4 text-accent" />
          <div className="mt-1.5 text-lg font-extrabold">{overview ? sizeText(Number(overview.total_bytes)) : "…"}</div>
          <div className="text-[11px] text-sub">Stored in Drive</div>
        </div>
        <div className="rounded-3xl bg-chat p-3.5">
          <Database className="size-4 text-accent" />
          <div className="mt-1.5 text-lg font-extrabold">{overview ? Number(overview.files).toLocaleString() : "…"}</div>
          <div className="text-[11px] text-sub">Files</div>
        </div>
        <div className="rounded-3xl bg-chat p-3.5">
          <Users className="size-4 text-accent" />
          <div className="mt-1.5 text-lg font-extrabold">{overview?.users_with_files != null ? Number(overview.users_with_files).toLocaleString() : "—"}</div>
          <div className="text-[11px] text-sub">{overview?.users_total != null ? `Members with files · ${Number(overview.users_total).toLocaleString()} accounts` : "Members with files (after the storage update)"}</div>
        </div>
        <div className="rounded-3xl bg-chat p-3.5">
          <FileWarning className="size-4 text-accent" />
          <div className="mt-1.5 text-lg font-extrabold">{orphans ? Number(orphans.total_objects).toLocaleString() : "…"}</div>
          <div className="text-[11px] text-sub">Orphaned objects · {orphans ? sizeText(Number(orphans.total_bytes)) : "…"}</div>
        </div>
      </div>

      {/* by-kind segmented bar */}
      <div className="rounded-3xl bg-chat p-4">
        <div className="text-sm font-bold">What kind of files</div>
        {breakdown == null ? (
          <p className="mt-2 inline-flex items-center gap-2 text-xs text-sub">
            <Loader2 className="size-3.5 animate-spin" /> Loading the breakdown…
          </p>
        ) : kindTotal === 0 ? (
          <p className="mt-2 text-xs text-sub">No Drive files yet — the breakdown appears with the first upload.</p>
        ) : (
          <>
            <div className="mt-3 flex h-3 gap-0.5 overflow-hidden rounded-full bg-black/30" role="img" aria-label="Storage by file kind">
              {kinds.map((k) => (
                <span key={k.kind} className="h-full rounded-full" style={{ width: `${Math.max(1.5, (Number(k.bytes) / kindTotal) * 100)}%`, backgroundColor: KIND_COLORS[k.kind] ?? "#52525b" }} />
              ))}
            </div>
            <ul className="mt-3 space-y-1.5">
              {kinds.map((k) => (
                <li key={k.kind} className="flex items-center gap-2 text-xs">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: KIND_COLORS[k.kind] ?? "#52525b" }} />
                  <span className="flex-1 font-semibold">{k.kind}</span>
                  <span className="text-sub">
                    {Number(k.files).toLocaleString()} files · {sizeText(Number(k.bytes))} · {kindTotal ? Math.round((Number(k.bytes) / kindTotal) * 100) : 0}%
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {/* quotas (existing controls) */}
      <div className="rounded-3xl bg-chat p-4">
        <div className="mb-2 text-sm font-bold">Quotas</div>
        <StorageLimits />
      </div>

      {/* largest files */}
      <div className="rounded-3xl bg-chat p-4">
        <div className="text-sm font-bold">Largest Drive files</div>
        {largestPending ? (
          <div className="mt-2">
            <PendingNote what="The largest-files list and admin file delete" />
          </div>
        ) : largest == null ? (
          <p className="mt-2 inline-flex items-center gap-2 text-xs text-sub">
            <Loader2 className="size-3.5 animate-spin" /> Loading…
          </p>
        ) : largest.length === 0 ? (
          <p className="mt-2 text-xs text-sub">No Drive files yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {largest.map((f) => (
              <li key={f.id} className="flex items-center gap-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{f.name}</span>
                  <span className="block text-xs text-sub">
                    @{f.username ?? "unknown"}
                    {f.folder ? ` · ${f.folder}` : ""} · {new Date(f.created_at).toLocaleDateString([], { dateStyle: "medium" })}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-bold">{sizeText(f.bytes)}</span>
                <button
                  onClick={() => void deleteFile(f)}
                  disabled={deletingId === f.id}
                  className="grid size-8 shrink-0 place-items-center rounded-full bg-dnd/15 text-dnd disabled:opacity-50"
                  aria-label={`Delete ${f.name}`}
                >
                  {deletingId === f.id ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* orphans */}
      <div className="rounded-3xl bg-chat p-4">
        <div className="text-sm font-bold">Orphaned storage</div>
        <p className="mt-1 text-xs leading-relaxed text-sub">
          Objects in the Drive bucket that no file record points at — leftovers from deleted rows and failed cleanups. The scan is read-only; cleanup
          re-checks every path on the server before removing anything, so a live file can never be touched.
        </p>
        {orphans == null ? (
          <p className="mt-2 inline-flex items-center gap-2 text-xs text-sub">
            <Loader2 className="size-3.5 animate-spin" /> Scanning…
          </p>
        ) : orphans.total_objects === 0 ? (
          <p className="mt-2 text-xs text-sub">No orphans — storage and file records agree.</p>
        ) : (
          <>
            <div className="mt-2 text-xs text-sub">
              {Number(orphans.total_objects).toLocaleString()} orphaned objects · {sizeText(Number(orphans.total_bytes))} reclaimable
              {orphans.rows.length < orphans.total_objects ? ` · showing the ${orphans.rows.length} largest` : ""}
            </div>
            <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto">
              {orphans.rows.map((r) => (
                <li key={r.path} className="flex items-center gap-2 rounded-xl bg-side px-3 py-1.5 text-xs">
                  <span className="min-w-0 flex-1 truncate font-mono">{r.path}</span>
                  <span className="shrink-0 text-sub">{r.reason}</span>
                  <span className="shrink-0 font-semibold">{sizeText(r.bytes)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {!confirmPurge ? (
                <button onClick={() => setConfirmPurge(true)} className="rounded-full bg-dnd px-4 py-2 text-sm font-semibold text-white">
                  Remove {orphans.rows.length} listed entr{orphans.rows.length === 1 ? "y" : "ies"}
                </button>
              ) : (
                <>
                  <button onClick={() => void purge()} disabled={busy} className="inline-flex items-center gap-1.5 rounded-full bg-dnd px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                    {busy && <Loader2 className="size-4 animate-spin" />} Yes, remove them
                  </button>
                  <button onClick={() => setConfirmPurge(false)} disabled={busy} className="rounded-full bg-side px-4 py-2 text-sm font-semibold text-sub">
                    Keep them
                  </button>
                </>
              )}
              <span className="text-[11px] text-faint">Cleanup is audit-logged. If it reports “needs the storage update”, the purge RPC ships with {STORAGE_MIGRATION}.</span>
            </div>
          </>
        )}
      </div>

      <p className="px-1 text-[11px] leading-relaxed text-faint">
        Storage numbers come straight from the storage RPCs — nothing here is estimated. The Acetate library has its own storage rule in the Owner desk.
      </p>
    </div>
  );
}
