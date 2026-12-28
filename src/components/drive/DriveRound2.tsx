"use client";

// Drive round 2 surfaces (1.69.0): the Activity / Shares / Insights /
// Trash tabs, the move picker, the Private Vault sheet, the shortcuts
// sheet and the bulk-selection bar. Kept out of DriveApp.tsx so that file
// stays navigable; everything here talks to the same libs DriveApp uses.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3, Check, Copy, Download, Eraser, Folder, History, Keyboard, KeyRound, Link2, Lock, LockOpen,
  Play, RotateCcw, Share2, ShieldCheck, Star, Trash2, Upload, X,
} from "lucide-react";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";
import {
  clearOverdueTrash, fmtBytes, listShares, listTrashed, listVault, removeVault, revokeShare, setVaultTrashed, shareLink,
  trashSupported, updateVault, uploadVault, vaultUrl, type VaultFile, type VaultShare,
} from "@/lib/protect";
import { cleanFolder, joinPath, playableKind } from "@/lib/driveFolders";
import { ACTIVITY_LABEL, buildActivity, duplicateGroups, trashDaysLeft, type ActivityEvent } from "@/lib/driveRound2";
import { loadDownloadHistory } from "@/lib/downloadHistory";
import { loadLocalActivity, recordLocalActivity } from "@/lib/driveActivity";
import { PassStrengthMeter } from "./DriveTrio";
import { decryptFromVault, encryptForVault, readVaultMeta, type VaultMeta } from "@/lib/driveVaultCrypto";
import { lockVault, setupVault, subscribeVault, touchVaultActivity, unlockVault, vaultIdleLock, vaultIsSetUp, vaultKey, vaultUnlocked, VAULT_FOLDER } from "@/lib/driveVaultKey";
import { saveBlob, saveResultMessage } from "@/lib/saveFile";
import { monthKey } from "@/lib/driveMega";

const input = "w-full rounded-xl bg-menu px-3 py-2.5 text-sm outline-none ring-1 ring-black/20 placeholder:text-sub focus:ring-accent";
const btn = "rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-50";
const quiet = `${btn} bg-hover`;

export function Round2Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 sm:items-center" onClick={onClose}>
      <div className="max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl bg-chat pb-safe-2 shadow-xl sm:max-w-md sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 flex items-center justify-between bg-chat px-4 py-3">
          <b>{title}</b>
          <button onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-full bg-hover">
            <X className="size-4" />
          </button>
        </div>
        <div className="space-y-3 px-4 pb-4">{children}</div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ move picker
/** Folder tree picker used by single-file move, folder move and bulk move. */
export function MoveSheet({ title, folders, current, onClose, onPick }: { title: string; folders: string[]; current?: string; onClose: () => void; onPick: (folder: string) => void }) {
  const [fresh, setFresh] = useState("");
  const all = useMemo(() => [...new Set(["", ...folders.map(cleanFolder)])].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [folders]);
  return (
    <Round2Sheet title={title} onClose={onClose}>
      <ul className="max-h-64 space-y-1 overflow-y-auto">
        {all.map((f) => (
          <li key={f || "__root"}>
            <button
              disabled={current !== undefined && cleanFolder(current) === f}
              onClick={() => onPick(f)}
              className={cn("flex w-full items-center gap-2.5 rounded-xl bg-menu px-3 py-2.5 text-left text-sm hover:bg-hover disabled:opacity-40")}
            >
              <Folder className="size-4 shrink-0 text-sky-300" style={{ marginLeft: `${Math.min(4, f.split("/").filter(Boolean).length) * 12}px` }} />
              <span className="min-w-0 flex-1 truncate font-medium">{f || "Drive (root)"}</span>
              {current !== undefined && cleanFolder(current) === f && <span className="text-xs text-sub">current</span>}
            </button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <input className={input} placeholder="…or a new folder path, e.g. Music/Masters" aria-label="New folder path" value={fresh} onChange={(e) => setFresh(e.target.value)} />
        <button className={`${btn} shrink-0 bg-accent text-white`} disabled={!cleanFolder(fresh)} onClick={() => onPick(cleanFolder(fresh))}>
          Move here
        </button>
      </div>
    </Round2Sheet>
  );
}

/** Move every file of a folder subtree to a new base path (folder label only — nothing re-uploads). */
export async function moveFolderSubtree(files: readonly VaultFile[], from: string, to: string): Promise<number> {
  const src = cleanFolder(from);
  const dst = cleanFolder(to);
  if (!src || src === dst) return 0;
  let moved = 0;
  for (const f of files) {
    const fo = cleanFolder(f.folder);
    if (fo === src || fo.startsWith(`${src}/`)) {
      const next = cleanFolder(dst + fo.slice(src.length));
      if (await updateVault(f.id, { folder: next })) moved++;
    }
  }
  return moved;
}

// ------------------------------------------------------------------ bulk bar
export function BulkBar({ count, onDownload, onMove, onShare, onStar, onDelete, onDone }: {
  count: number;
  onDownload: () => void; onMove: () => void; onShare: () => void; onStar: () => void; onDelete: () => void; onDone: () => void;
}) {
  const acts = [
    { icon: <Download className="size-4" />, label: "Download", run: onDownload },
    { icon: <Folder className="size-4" />, label: "Move", run: onMove },
    { icon: <Share2 className="size-4" />, label: "Share", run: onShare },
    { icon: <Star className="size-4" />, label: "Star", run: onStar },
    { icon: <Trash2 className="size-4" />, label: "Delete", run: onDelete, danger: true },
  ];
  return (
    <div className="fixed inset-x-3 bottom-3 z-[60] mx-auto flex max-w-xl items-center gap-1.5 rounded-3xl bg-panel p-2 shadow-2xl ring-1 ring-line" role="toolbar" aria-label="Bulk actions">
      <span className="px-2 text-sm font-bold whitespace-nowrap">{count} selected</span>
      <span className="flex-1" />
      {acts.map((a) => (
        <button key={a.label} onClick={a.run} disabled={!count} className={cn("grid size-10 place-items-center rounded-full hover:bg-hover disabled:opacity-40", a.danger && "text-dnd")} aria-label={`${a.label} selected`} title={a.label}>
          {a.icon}
        </button>
      ))}
      <button onClick={onDone} className="grid size-10 place-items-center rounded-full bg-accent text-white" aria-label="Done selecting">
        <Check className="size-4" />
      </button>
    </div>
  );
}

// ------------------------------------------------------------------ activity
export function ActivityTab({ files }: { files: VaultFile[] }) {
  const [events, setEvents] = useState<ActivityEvent[] | null>(null);
  useEffect(() => {
    let dead = false;
    void (async () => {
      const shares = await listShares().catch(() => [] as VaultShare[]);
      if (dead) return;
      const byId = new Map(files.map((f) => [f.id, f]));
      const ev: ActivityEvent[] = [
        ...files.map((f): ActivityEvent => ({ id: `up-${f.id}`, kind: "upload", name: f.title || f.name, at: +new Date(f.created_at), deviceLocal: false })),
        ...shares.map((s): ActivityEvent => ({ id: `sh-${s.id}`, kind: "share", name: byId.get(s.file_id)?.title || byId.get(s.file_id)?.name || "A file", at: +new Date(s.created_at), detail: s.revoked ? "link turned off" : s.expires_at ? `expires ${new Date(s.expires_at).toLocaleDateString([], { dateStyle: "medium" })}` : "no expiry", deviceLocal: false })),
        ...loadDownloadHistory().map((d): ActivityEvent => ({ id: `dl-${d.id}`, kind: "download", name: d.name, at: d.at, detail: d.bytes ? fmtBytes(d.bytes) : undefined, deviceLocal: true })),
        ...loadLocalActivity().map((a): ActivityEvent => ({ id: `lc-${a.id}`, kind: a.kind, name: a.name, at: a.at, deviceLocal: true })),
      ];
      setEvents(buildActivity(ev));
    })();
    return () => {
      dead = true;
    };
  }, [files]);
  return (
    <>
      <p className="text-sm text-sub">
        Uploads and share links come from your account. Downloads, restores and trash moves are recorded on <b>this device</b> — they happened here, so they&apos;re listed here.
      </p>
      {events === null ? (
        <p className="py-8 text-center text-sm text-sub">Loading…</p>
      ) : (
        <ul className="space-y-1.5" data-testid="activity-list">
          {events.map((e) => (
            <li key={e.id} className="flex items-center gap-3 rounded-2xl bg-menu px-3 py-2.5">
              <History className="size-4 shrink-0 text-sub" />
              <span className="min-w-0 flex-1">
                <b className="block truncate text-sm">{e.name}</b>
                <span className="text-[11px] text-sub">
                  {ACTIVITY_LABEL[e.kind]} · {new Date(e.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
                  {e.detail ? ` · ${e.detail}` : ""}
                  {e.deviceLocal ? " · this device" : ""}
                </span>
              </span>
            </li>
          ))}
          {!events.length && <li className="rounded-2xl bg-menu p-8 text-center text-sm text-sub">Nothing yet — uploads, downloads and share links will show up here.</li>}
        </ul>
      )}
    </>
  );
}

// ------------------------------------------------------------------ share center
export function SharesTab({ files, onChanged }: { files: VaultFile[]; onChanged: () => void }) {
  const [shares, setShares] = useState<VaultShare[] | null>(null);
  const load = useCallback(async () => setShares(await listShares()), []);
  useEffect(() => void load(), [load]);
  const byId = useMemo(() => new Map(files.map((f) => [f.id, f])), [files]);
  const now = Date.now();
  const live = (s: VaultShare) => !s.revoked && !(s.expires_at && +new Date(s.expires_at) < now) && !(s.max_downloads != null && s.downloads >= s.max_downloads);
  const liveCount = (shares ?? []).filter(live).length;
  const copy = (t: string) => void navigator.clipboard.writeText(t).then(() => toast("Link copied", "success"));
  return (
    <>
      <p className="text-sm text-sub">Every share link you&apos;ve created. Anyone with a live link can open its file until it expires or you turn it off.</p>
      {liveCount > 0 && (
        <button
          className={`${btn} bg-dnd/15 text-dnd`}
          onClick={async () => {
            if (!confirm(`Turn off all ${liveCount} live share links? The files stay in Drive — only the links stop working. This can't be undone.`)) return;
            for (const s of (shares ?? []).filter(live)) await revokeShare(s.id);
            toast("All share links turned off", "success");
            void load();
            onChanged();
          }}
        >
          Turn off all live links ({liveCount})
        </button>
      )}
      {shares === null ? (
        <p className="py-8 text-center text-sm text-sub">Loading…</p>
      ) : (
        <ul className="space-y-1.5" data-testid="share-center">
          {shares.map((s) => {
            const f = byId.get(s.file_id);
            const on = live(s);
            return (
              <li key={s.id} className={cn("rounded-2xl bg-menu px-3 py-2.5", !on && "opacity-55")}>
                <div className="flex items-center gap-2">
                  <Link2 className="size-4 shrink-0 text-sky-300" />
                  <b className="min-w-0 flex-1 truncate text-sm">{f?.title || f?.name || "Deleted file"}</b>
                  {on && (
                    <>
                      <button onClick={() => copy(shareLink(s))} className="grid size-8 place-items-center rounded-full bg-hover" aria-label="Copy link">
                        <Copy className="size-3.5" />
                      </button>
                      <button
                        onClick={async () => (await revokeShare(s.id)) && (void load(), onChanged())}
                        className="rounded-full bg-dnd/15 px-2.5 py-1 text-xs font-semibold text-dnd"
                      >
                        Turn off
                      </button>
                    </>
                  )}
                </div>
                <div className="mt-1 text-[11px] text-sub">
                  Created {new Date(s.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })} ·{" "}
                  {s.revoked ? "Turned off" : s.expires_at ? `Expires ${new Date(s.expires_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : "Never expires"} · {s.views} views · {s.downloads}
                  {s.max_downloads ? `/${s.max_downloads}` : ""} downloads{s.pass_hash ? " · password set" : ""}
                  {!s.allow_download ? " · view only" : ""}
                </div>
              </li>
            );
          })}
          {!shares.length && <li className="rounded-2xl bg-menu p-8 text-center text-sm text-sub">No share links yet. Open a file&apos;s ⋯ menu and choose “Share link…”.</li>}
        </ul>
      )}
    </>
  );
}

// ------------------------------------------------------------------ insights
export function InsightsTab({ files, onOpen, onDetails, onDelete }: { files: VaultFile[]; onOpen: (f: VaultFile) => void; onDetails: (f: VaultFile) => void; onDelete: (f: VaultFile) => void }) {
  const kinds = useMemo(() => {
    const k = { audio: 0, image: 0, video: 0, other: 0 };
    for (const f of files) {
      const kind = playableKind(f.name, f.mime);
      if (kind === "audio") k.audio += f.bytes;
      else if (kind === "image") k.image += f.bytes;
      else if (kind === "video") k.video += f.bytes;
      else k.other += f.bytes;
    }
    return k;
  }, [files]);
  const total = kinds.audio + kinds.image + kinds.video + kinds.other;
  const segs = [
    { key: "audio", label: "Audio", bytes: kinds.audio, color: "#7c5cff" },
    { key: "image", label: "Images", bytes: kinds.image, color: "#a78bfa" },
    { key: "video", label: "Video", bytes: kinds.video, color: "#5a3ee0" },
    { key: "other", label: "Other", bytes: kinds.other, color: "#52525b" },
  ].filter((s) => s.bytes > 0);
  const largest = useMemo(() => [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 20), [files]);
  const dups = useMemo(() => duplicateGroups(files), [files]);
  return (
    <>
      <div className="rounded-3xl bg-panel p-3.5">
        <div className="flex items-center gap-2 text-sm font-bold">
          <BarChart3 className="size-4 text-accent" /> Where your space goes
        </div>
        <div className="mt-2.5 flex h-2 gap-0.5 overflow-hidden rounded-full bg-hover" role="img" aria-label="Storage by kind">
          {total > 0 ? segs.map((s) => <span key={s.key} className="h-full rounded-full" style={{ width: `${Math.max(1.5, (s.bytes / total) * 100)}%`, backgroundColor: s.color }} />) : <span className="h-full w-full bg-hover" />}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-sub">
          {segs.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ backgroundColor: s.color }} />
              {s.label} · {fmtBytes(s.bytes)}
            </span>
          ))}
          {!segs.length && <span>Nothing stored yet.</span>}
        </div>
      </div>

      <div>
        <div className="mb-1.5 text-xs font-bold tracking-wide text-sub uppercase">Your largest files</div>
        <ul className="space-y-1.5">
          {largest.map((f) => (
            <li key={f.id} className="flex items-center gap-2 rounded-2xl bg-menu px-3 py-2">
              <button onClick={() => onOpen(f)} className="min-w-0 flex-1 text-left">
                <b className="block truncate text-sm">{f.title || f.name}</b>
                <span className="text-[11px] text-sub">{f.folder || "Drive"} · {new Date(f.created_at).toLocaleDateString([], { dateStyle: "medium" })}</span>
              </button>
              <span className="text-xs font-bold">{fmtBytes(f.bytes)}</span>
              <button onClick={() => onDetails(f)} className="rounded-full bg-hover px-2.5 py-1 text-xs font-semibold">Details</button>
            </li>
          ))}
          {!largest.length && <li className="rounded-2xl bg-menu p-6 text-center text-sm text-sub">No files yet.</li>}
        </ul>
      </div>

      <div>
        <div className="mb-1.5 text-xs font-bold tracking-wide text-sub uppercase">Possible duplicates</div>
        <p className="mb-2 text-xs text-sub">Same name and same size — very likely the same file twice. The oldest copy is kept first in each group; deleting the rest frees the space shown.</p>
        <div className="space-y-2">
          {dups.map((g) => (
            <div key={g.key} className="rounded-2xl bg-menu p-3">
              <div className="text-sm font-bold">{g.name}</div>
              <div className="text-[11px] text-sub">{g.files.length} copies · {fmtBytes(g.bytes)} each · {fmtBytes(g.wasted)} reclaimable</div>
              <ul className="mt-2 space-y-1">
                {g.files.map((f, i) => (
                  <li key={f.id} className="flex items-center gap-2 text-xs">
                    <span className="min-w-0 flex-1 truncate">{f.folder || "Drive"} · {new Date(f.created_at).toLocaleDateString([], { dateStyle: "medium" })}</span>
                    {i === 0 ? <span className="font-semibold text-emerald-400">oldest — keep</span> : (
                      <button onClick={() => onDelete(f)} className="rounded-full bg-dnd/15 px-2.5 py-1 font-semibold text-dnd">Delete copy</button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {!dups.length && <p className="rounded-2xl bg-menu p-6 text-center text-sm text-sub">No duplicates found. 🎉</p>}
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ trash
export function TrashTab({ onChanged }: { onChanged: () => void }) {
  const [ready, setReady] = useState<boolean | null>(null);
  const [items, setItems] = useState<VaultFile[] | null>(null);
  const [emptyOpen, setEmptyOpen] = useState(false);
  const load = useCallback(async () => {
    const ok = await trashSupported();
    setReady(ok);
    setItems(ok ? await clearOverdueTrash(await listTrashed()) : []);
  }, []);
  useEffect(() => void load(), [load]);
  const restore = async (f: VaultFile) => {
    if (await setVaultTrashed(f, false)) {
      recordLocalActivity("restore", f.title || f.name);
      toast("Restored", "success");
      void load();
      onChanged();
    }
  };
  const purgeOne = async (f: VaultFile) => {
    if (!confirm(`Delete “${f.title || f.name}” forever? This removes the file and its bytes for good — it cannot be undone.`)) return;
    const { deleteCoverFor } = await import("@/lib/driveCoverActions");
    const { buildCoverMap } = await import("@/lib/driveCovers");
    const covers = buildCoverMap(await listVault().catch(() => []));
    if (await removeVault(f)) {
      await deleteCoverFor(f.id, covers).catch(() => undefined);
      toast("Deleted forever", "success");
      void load();
      onChanged();
    }
  };
  if (ready === null || items === null) return <p className="py-8 text-center text-sm text-sub">Loading…</p>;
  if (!ready)
    return (
      <div className="rounded-3xl bg-panel p-6 text-center text-sm text-sub" data-testid="trash-pending">
        <Trash2 className="mx-auto mb-2 size-8 text-faint" />
        <p className="font-bold text-txt">Trash is on its way</p>
        <p className="mt-1">
          A recycle-bin style trash — delete now, restore within 30 days — needs one small database update (migration <code>20261226000000_drive_trash_soft_delete.sql</code>), which ships
          with this release and is applied with Martin&apos;s approval, like the storage update before it. Until then, deleting a file here is still permanent, and Drive says so on the
          delete button itself.
        </p>
      </div>
    );
  return (
    <>
      <p className="text-sm text-sub">Files you delete land here for 30 days, then they&apos;re gone for good. Trashed files still take up space until they&apos;re purged — restore them or delete them forever to free it.</p>
      {items.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button
            className={quiet}
            onClick={async () => {
              for (const f of items) await setVaultTrashed(f, false);
              for (const f of items) recordLocalActivity("restore", f.title || f.name);
              toast(`Restored ${items.length} file${items.length === 1 ? "" : "s"}`, "success");
              void load();
              onChanged();
            }}
          >
            Restore all
          </button>
          <button className={`${btn} bg-dnd/15 text-dnd`} onClick={() => setEmptyOpen(true)}>
            Empty trash
          </button>
        </div>
      )}
      <ul className="space-y-1.5" data-testid="trash-list">
        {items.map((f) => {
          const left = trashDaysLeft(f.deleted_at ?? f.updated_at ?? f.created_at);
          return (
            <li key={f.id} className="flex items-center gap-2 rounded-2xl bg-menu px-3 py-2">
              <Trash2 className="size-4 shrink-0 text-sub" />
              <span className="min-w-0 flex-1">
                <b className="block truncate text-sm">{f.title || f.name}</b>
                <span className="text-[11px] text-sub">
                  {fmtBytes(f.bytes)} · {f.folder || "Drive"} · {left > 0 ? `${left} day${left === 1 ? "" : "s"} left` : "due for permanent deletion"}
                </span>
              </span>
              <button onClick={() => void restore(f)} className="inline-flex items-center gap-1 rounded-full bg-hover px-2.5 py-1 text-xs font-semibold">
                <RotateCcw className="size-3.5" /> Restore
              </button>
              <button onClick={() => void purgeOne(f)} className="rounded-full bg-dnd/15 px-2.5 py-1 text-xs font-semibold text-dnd">
                Delete forever
              </button>
            </li>
          );
        })}
        {!items.length && <li className="rounded-2xl bg-menu p-8 text-center text-sm text-sub">Trash is empty.</li>}
      </ul>
      {emptyOpen && (
        <EmptyTrashSheet
          count={items.length}
          onClose={() => setEmptyOpen(false)}
          onConfirm={async () => {
            setEmptyOpen(false);
            const { removeVaultMany } = await import("@/lib/protect");
            if (await removeVaultMany(items)) {
              toast("Trash emptied", "success");
              void load();
              onChanged();
            }
          }}
        />
      )}
    </>
  );
}

function EmptyTrashSheet({ count, onClose, onConfirm }: { count: number; onClose: () => void; onConfirm: () => void }) {
  const [text, setText] = useState("");
  return (
    <Round2Sheet title="Empty the trash?" onClose={onClose}>
      <p className="text-sm">
        This permanently deletes {count} file{count === 1 ? "" : "s"} — the files, their share links and their bytes are gone for good and cannot be restored. Type <b>DELETE</b> to confirm.
      </p>
      <input className={input} value={text} onChange={(e) => setText(e.target.value)} placeholder="DELETE" aria-label="Type DELETE to confirm" autoCapitalize="characters" autoCorrect="off" />
      <button className={`${btn} w-full bg-dnd text-white`} disabled={text.trim() !== "DELETE"} onClick={onConfirm}>
        Delete {count} file{count === 1 ? "" : "s"} forever
      </button>
    </Round2Sheet>
  );
}

// ------------------------------------------------------------------ shortcuts
export function ShortcutsSheet({ onClose }: { onClose: () => void }) {
  const rows: [string, string][] = [
    ["/", "Search Drive"],
    ["u", "Upload files"],
    ["n", "New folder"],
    ["Delete", "Delete the selected files (in Select mode)"],
    ["Ctrl / Cmd + A", "Select everything on screen (in Select mode)"],
    ["?", "This list"],
  ];
  return (
    <Round2Sheet title="Keyboard shortcuts" onClose={onClose}>
      <ul className="space-y-1.5">
        {rows.map(([k, label]) => (
          <li key={k} className="flex items-center gap-3 rounded-xl bg-menu px-3 py-2 text-sm">
            <kbd className="rounded-md bg-hover px-2 py-0.5 font-mono text-xs font-bold">{k}</kbd>
            <span>{label}</span>
          </li>
        ))}
      </ul>
      <p className="inline-flex items-center gap-1.5 text-xs text-sub">
        <Keyboard className="size-3.5" /> Shortcuts pause while you&apos;re typing in a field.
      </p>
    </Round2Sheet>
  );
}

// ------------------------------------------------------------------ private vault
type VaultRow = { f: VaultFile; meta: VaultMeta | null };

export function VaultSheet({ rows, onClose, onChanged, onPlayUrl, onShareCopy }: {
  rows: VaultFile[];
  onClose: () => void;
  onChanged: () => void;
  onPlayUrl: (url: string, name: string, media: "audio" | "video") => void;
  /** v1.72.0: hand a freshly decrypted copy back so Drive can open its share dialog. */
  onShareCopy?: (f: VaultFile) => void;
}) {
  const [, setTick] = useState(0);
  const refresh = useCallback(() => setTick((n) => n + 1), []);
  useEffect(() => subscribeVault(refresh), [refresh]);
  // idle auto-lock watcher while the sheet is open
  useEffect(() => {
    const bump = () => touchVaultActivity();
    const iv = setInterval(() => vaultIdleLock(), 15_000);
    window.addEventListener("pointerdown", bump);
    window.addEventListener("keydown", bump);
    return () => {
      clearInterval(iv);
      window.removeEventListener("pointerdown", bump);
      window.removeEventListener("keydown", bump);
    };
  }, []);
  const setUp = vaultIsSetUp();
  const unlocked = vaultUnlocked();
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [busy, setBusy] = useState("");
  const [metas, setMetas] = useState<Record<string, VaultMeta | null>>({});
  const pickRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ url: string; name: string } | null>(null);
  // Monthly backup reminder (v1.72.0) — dismissed per calendar month.
  const [reminderSeen, setReminderSeen] = useState<boolean>(() => {
    try {
      return localStorage.getItem("nexus.drive.vaultReminderSeen.v1") === monthKey();
    } catch {
      return true;
    }
  });

  // decrypt the small metadata blocks so the list can show real names
  useEffect(() => {
    const key = vaultKey();
    if (!key || !rows.length) return;
    let dead = false;
    void (async () => {
      const out: Record<string, VaultMeta | null> = {};
      for (const f of rows) {
        if (metas[f.id] !== undefined) continue;
        try {
          const url = await vaultUrl(f);
          if (!url) throw new Error("no url");
          const res = await fetch(url, { headers: { Range: "bytes=0-65535" } });
          const buf = new Uint8Array(await res.arrayBuffer());
          out[f.id] = await readVaultMeta(key, buf);
        } catch {
          out[f.id] = null;
        }
      }
      if (!dead && Object.keys(out).length) setMetas((m) => ({ ...m, ...out }));
    })();
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, unlocked]);

  const addFiles = async (list: FileList | null) => {
    const key = vaultKey();
    if (!key || !list?.length) return;
    setBusy("Encrypting…");
    try {
      for (const file of [...list]) {
        const env = await encryptForVault(key, file, file.name, file.type || "application/octet-stream");
        const blob = new File([env as BlobPart], `${crypto.randomUUID()}.nxv`, { type: "application/octet-stream" });
        await uploadVault(blob, VAULT_FOLDER, undefined, { kind: "file" });
        recordLocalActivity("upload", `Private Vault: ${file.name}`);
      }
      toast("Added to your Private Vault", "success");
      onChanged();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't add that file", "error");
    }
    setBusy("");
  };

  const decryptRow = async (f: VaultFile) => {
    const key = vaultKey();
    if (!key) return null;
    const url = await vaultUrl(f);
    if (!url) throw new Error("Could not open this file");
    const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
    return decryptFromVault(key, buf);
  };

  const openRow = async (f: VaultFile) => {
    setBusy("Decrypting…");
    try {
      const out = await decryptRow(f);
      if (!out) return;
      const kind = playableKind(out.name, out.mime);
      const url = URL.createObjectURL(out.blob);
      if (kind === "audio" || kind === "video") onPlayUrl(url, out.name, kind);
      else if (kind === "image") setPreview({ url, name: out.name });
      else {
        const r = await saveBlob(out.blob, out.name);
        toast(saveResultMessage(r, false), r === "cancelled" ? "info" : "success");
        URL.revokeObjectURL(url);
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't decrypt that file", "error");
    }
    setBusy("");
  };

  const downloadRow = async (f: VaultFile) => {
    setBusy("Decrypting…");
    try {
      const out = await decryptRow(f);
      if (!out) return;
      const r = await saveBlob(out.blob, out.name);
      toast(saveResultMessage(r, out.mime.startsWith("image/")), r === "cancelled" ? "info" : "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't decrypt that file", "error");
    }
    setBusy("");
  };

  /** Export the vault index: names + sizes from the decrypted local view (v1.72.0). */
  const exportIndex = async () => {
    const lines = rows.map((f) => {
      const m = metas[f.id];
      return `${m?.name ?? "Encrypted file"} — ${m ? fmtBytes(m.size) : "?"} — added ${new Date(f.created_at).toLocaleDateString([], { dateStyle: "medium" })}`;
    });
    const text = `Nexus Private Vault index — ${new Date().toLocaleString()}\nNames and sizes only, exported from this device's decrypted view. The files themselves stay encrypted.\n\n${lines.join("\n")}`;
    const r = await saveBlob(new Blob([text], { type: "text/plain" }), "nexus-vault-index.txt");
    toast(saveResultMessage(r, false), r === "cancelled" ? "info" : "success");
  };

  /** Share a decrypted copy (v1.72.0): explicit action, clearly warned — the copy is NOT encrypted. */
  const shareCopyRow = async (f: VaultFile) => {
    const name = metas[f.id]?.name ?? "this file";
    if (!confirm(`Share a decrypted copy of “${name}”?\n\nThe copy is saved to your Drive root UNENCRYPTED and shared from there — anyone with the link can open it, exactly like a normal Drive file. The vault original stays encrypted.`)) return;
    setBusy("Decrypting…");
    try {
      const out = await decryptRow(f);
      if (!out) return;
      const copy = await uploadVault(new File([out.blob], out.name, { type: out.mime }), "");
      recordLocalActivity("share", `Vault decrypted copy shared: ${out.name}`);
      onChanged();
      if (onShareCopy) onShareCopy(copy);
      else toast("Decrypted copy saved to your Drive root — share it from there", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't create the decrypted copy", "error");
    }
    setBusy("");
  };

  return (
    <Round2Sheet title="Private Vault" onClose={onClose}>
      <p className="inline-flex items-start gap-2 text-sm text-sub">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-400" />
        Files here are encrypted in this browser before they upload — the server only ever stores scrambled bytes under a made-up name. Your passphrase never leaves this device and is never stored.
      </p>
      {!setUp ? (
        <>
          <p className="rounded-xl bg-amber-400/10 p-3 text-xs text-amber-100">
            <b>Read this first:</b> if you forget the passphrase, these files can never be recovered — not by Nexus, not by anyone. That&apos;s what real encryption means. Use at least 8 characters, and keep it somewhere safe.
          </p>
          <input className={input} type="password" placeholder="New vault passphrase" aria-label="New vault passphrase" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" />
          <PassStrengthMeter pw={pass} />
          <input className={input} type="password" placeholder="Repeat it" aria-label="Repeat vault passphrase" value={pass2} onChange={(e) => setPass2(e.target.value)} autoComplete="new-password" />
          <button
            className={`${btn} w-full bg-accent text-white`}
            disabled={busy !== "" || pass.length < 8 || pass !== pass2}
            onClick={async () => {
              setBusy("Setting up…");
              try {
                await setupVault(pass);
                setPass("");
                setPass2("");
                toast("Private Vault ready", "success");
              } catch (e) {
                toast(e instanceof Error ? e.message : "Couldn't set up the vault", "error");
              }
              setBusy("");
            }}
          >
            {busy || "Create my vault"}
          </button>
        </>
      ) : !unlocked ? (
        <>
          <p className="text-sm text-sub">The vault is locked. Enter your passphrase to open it on this device.</p>
          <input className={input} type="password" placeholder="Vault passphrase" aria-label="Vault passphrase" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" />
          <button
            className={`${btn} w-full bg-accent text-white`}
            disabled={busy !== "" || !pass}
            onClick={async () => {
              setBusy("Unlocking…");
              const ok = await unlockVault(pass).catch(() => false);
              setBusy("");
              if (ok) setPass("");
              else toast("That passphrase didn't work", "error");
            }}
          >
            {busy || "Unlock"}
          </button>
          <p className="text-xs text-sub">{rows.length} encrypted file{rows.length === 1 ? "" : "s"} stored. Forgotten passphrase = files are gone for good.</p>
        </>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 px-2.5 py-1 text-xs font-bold text-emerald-300">
              <LockOpen className="size-3.5" /> Unlocked
            </span>
            <span className="text-xs text-sub">Locks itself after 10 quiet minutes.</span>
            <span className="flex-1" />
            <button
              className={quiet}
              onClick={() => {
                lockVault();
                setMetas({});
              }}
            >
              <Lock className="mr-1 inline size-3.5" /> Lock now
            </button>
          </div>
          {rows.length > 0 && !reminderSeen && (
            <div className="rounded-2xl bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-100">
              <b>Monthly vault reminder:</b> your passphrase is the only key — if you lose it, these {rows.length} file{rows.length === 1 ? "" : "s"} can never be
              recovered, by anyone. Keep the passphrase somewhere safe, and consider exporting the vault index so you at least know what&apos;s inside.
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  className="rounded-full bg-amber-400/20 px-3 py-1.5 font-bold text-amber-100"
                  onClick={() => {
                    try {
                      localStorage.setItem("nexus.drive.vaultReminderSeen.v1", monthKey());
                    } catch {
                      /* ignore */
                    }
                    setReminderSeen(true);
                  }}
                >
                  Got it — remind me next month
                </button>
                <button className="rounded-full bg-white/10 px-3 py-1.5 font-bold" onClick={() => void exportIndex()}>
                  Export vault index
                </button>
              </div>
            </div>
          )}
          <input ref={pickRef} type="file" multiple hidden aria-label="Add files to the vault" onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} />
          <button className={`${btn} inline-flex w-full items-center justify-center gap-1.5 bg-accent text-white`} disabled={busy !== ""} onClick={() => pickRef.current?.click()}>
            <Upload className="size-4" /> {busy || "Add files (encrypted on this device)"}
          </button>
          <ul className="space-y-1.5" data-testid="vault-list">
            {rows.map((f) => {
              const meta = metas[f.id];
              const name = meta?.name ?? "Encrypted file";
              return (
                <li key={f.id} className="flex items-center gap-2 rounded-2xl bg-menu px-3 py-2">
                  <KeyRound className="size-4 shrink-0 text-violet-300" />
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-sm">{name}</b>
                    <span className="text-[11px] text-sub">
                      {meta ? `${fmtBytes(meta.size)} · added ` : ""}
                      {new Date(f.created_at).toLocaleDateString([], { dateStyle: "medium" })}
                    </span>
                  </span>
                  <button onClick={() => void openRow(f)} disabled={busy !== ""} className="grid size-9 place-items-center rounded-full bg-hover disabled:opacity-50" aria-label={`Open ${name}`}>
                    <Play className="size-4" />
                  </button>
                  <button onClick={() => void downloadRow(f)} disabled={busy !== ""} className="grid size-9 place-items-center rounded-full bg-hover disabled:opacity-50" aria-label={`Download ${name} decrypted`}>
                    <Download className="size-4" />
                  </button>
                  <button onClick={() => void shareCopyRow(f)} disabled={busy !== ""} className="grid size-9 place-items-center rounded-full bg-hover disabled:opacity-50" aria-label={`Share a decrypted copy of ${name}`} title="Share a decrypted copy (leaves the vault unencrypted)">
                    <Share2 className="size-4" />
                  </button>
                  <button
                    onClick={async () => {
                      if (!confirm(`Delete “${name}” from the vault forever? The encrypted copy is removed and cannot be recovered.`)) return;
                      if (await removeVault(f)) {
                        toast("Deleted", "success");
                        onChanged();
                      }
                    }}
                    className="grid size-9 place-items-center rounded-full bg-hover text-dnd"
                    aria-label={`Delete ${name}`}
                  >
                    <Trash2 className="size-4" />
                  </button>
                </li>
              );
            })}
            {!rows.length && <li className="rounded-2xl bg-menu p-6 text-center text-sm text-sub">Nothing in the vault yet. Add a file and it&apos;s encrypted before it leaves this device.</li>}
          </ul>
          {preview && (
            <div className="space-y-2">
              <img src={preview.url} alt={preview.name} className="max-h-64 w-full rounded-2xl object-contain" />
              <button className={quiet} onClick={() => { URL.revokeObjectURL(preview.url); setPreview(null); }}>
                Close preview
              </button>
            </div>
          )}
          <p className="inline-flex items-center gap-1.5 text-[11px] text-faint">
            <Eraser className="size-3.5" /> Decrypted files exist only in this tab&apos;s memory. Locking throws the key away.
          </p>
        </>
      )}
    </Round2Sheet>
  );
}
