"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CloudDownload,
  CloudOff,
  Download,
  FileAudio,
  FileText,
  FileVideo,
  Folder,
  FolderPlus,
  FolderSync,
  HardDrive,
  Image as ImageIcon,
  ImagePlus,
  Info,
  LayoutGrid,
  Link2,
  List as ListIcon,
  Mail,
  MoreVertical,
  Star,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  Search,
  Settings2,
  Share2,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { CoverEditor, DriveDetailsSheet, DriveMenu, DriveThumb, type DriveMenuItem } from "@/components/drive/DrivePieces";
import DriveSettingsPanel from "@/components/drive/DriveSettingsPanel";
import { buildCoverMap, isHiddenDriveFile } from "@/lib/driveCovers";
import { deleteCoverFor } from "@/lib/driveCoverActions";
import { setDriveSettings, useDriveSettings } from "@/lib/driveSettingsStore";
import { driveCalm, driveThemeAttr } from "@/lib/driveSettings";
import { blockedSummary, effectiveLimit, planUploads, quotaMeter } from "@/lib/driveQuota";
import { useVaultRealtime } from "@/lib/driveRealtime";
import { roleRank } from "@/lib/theme";
import { effectiveDataSaver, connectionHints } from "@/lib/dataSaver";
import { useAppearance } from "@/store/appearance";
import { toast, useApp } from "@/store/app";
import { cn } from "@/lib/utils";
import { fmtBytes, fmtDuration, listShares, listVault, removeVault, updateVault, VAULT_UNLIMITED_BYTES, vaultUsageFull, type VaultFile, type VaultShare } from "@/lib/protect";
import { baseName, breadcrumbs, childFolders, cleanFolder, filesIn, folderBytes, isLossless, joinPath, matchDriveFile, parseStreamUrl, playableKind, sameFolder, type DriveFilter } from "@/lib/driveFolders";
import { dedupeName } from "@/lib/uploadQueue";
import { planRootSort, routeUploadFolder, type SortMove } from "@/lib/driveAutoSort";
import { fmtEta } from "@/lib/driveTus";
import { addFiles, cancel, clearFinished, forgetUnfinished, guardUnload, pause, pauseAll, resume, resumeAll, unfinished, useDrive } from "@/lib/driveStore";
import { deviceStorage, isOffline, offlineList, offlineSupported, removeOffline, saveOffline } from "@/lib/driveOffline";
import { addSyncFolder, listSync, removeSync, syncNow, syncSupported, type SyncEntry } from "@/lib/driveSync";
import { EMAIL_ATTACH_MAX_BYTES, deliveryModeFor, validateEmail, type EmailCopyEntry } from "@/lib/driveEmail";
import { DriveEmailSetupPending, emailHistoryFor, recordEmailCopy, sendEmailCopy } from "@/lib/driveEmailClient";
import { ShareDialog } from "@/components/protect/Vault";
import { DrivePlayer, type PlayItem } from "./DrivePlayer";

const input = "w-full rounded-xl bg-menu px-3 py-2.5 text-sm outline-none ring-1 ring-black/20 placeholder:text-sub focus:ring-accent";
const btn = "rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-50";
const primary = `${btn} bg-accent text-white`;
const quiet = `${btn} bg-hover`;

type Tab = "files" | "transfers" | "offline" | "stream" | "sync";
type Sort = "new" | "name" | "size";

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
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

const KindIcon = ({ f, className }: { f: VaultFile; className?: string }) => {
  const k = playableKind(f.name, f.mime);
  const I = k === "video" ? FileVideo : k === "audio" ? FileAudio : k === "image" ? ImageIcon : FileText;
  return <I className={className} />;
};

// ------------------------------------------------------------------ dropped folders
type FsEntry = { isFile: boolean; isDirectory: boolean; name: string; file?: (cb: (f: File) => void, err?: (e: unknown) => void) => void; createReader?: () => { readEntries: (cb: (e: FsEntry[]) => void, err?: (e: unknown) => void) => void } };
async function readDropped(dt: DataTransfer, base: string): Promise<{ file: File; folder: string }[]> {
  const out: { file: File; folder: string }[] = [];
  const walk = async (e: FsEntry, dir: string) => {
    if (e.isFile) {
      const file = await new Promise<File>((res, rej) => e.file!(res, rej));
      out.push({ file, folder: dir });
    } else if (e.isDirectory) {
      const rd = e.createReader!();
      for (;;) {
        const batch = await new Promise<FsEntry[]>((res, rej) => rd.readEntries(res, rej));
        if (!batch.length) break;
        for (const c of batch) await walk(c, joinPath(dir, e.name));
      }
    }
  };
  const entries = [...dt.items].map((i) => (i as unknown as { webkitGetAsEntry?: () => FsEntry | null }).webkitGetAsEntry?.() ?? null);
  if (entries.some(Boolean)) for (const e of entries) e && (await walk(e, base));
  else for (const f of dt.files) out.push({ file: f, folder: base });
  return out;
}

// ------------------------------------------------------------------ the app
export default function DriveApp({ onBack, mobile }: { onBack: () => void; mobile?: boolean }) {
  const userId = useApp((s) => s.userId);
  const settings = useDriveSettings();
  const dataSaverChoice = useAppearance((s) => s.dataSaverChoice);
  const rank = useApp((s) => roleRank(s.userId ? s.profiles[s.userId]?.site_role : null));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("files");
  const [files, setFiles] = useState<VaultFile[] | null>(null);
  const [usage, setUsage] = useState({ used: 0, limit: VAULT_UNLIMITED_BYTES, files: 0, unlimited: true, source: "default" });
  const [path, setPath] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("new");
  const [filter, setFilter] = useState<DriveFilter>("all");
  const [stars, setStars] = useState<Set<string>>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("nexus.drive.stars.v1") ?? "[]") as unknown;
      return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);
    } catch {
      return new Set();
    }
  });
  const [made, setMade] = useState<string[]>([]);
  // Auto-sort (1.56.0): loose files added at the Drive root are filed by
  // type (Music / Stems / Photos / Media / Docs). Shared with Studio Drive;
  // since 1.58.0 it lives in the Drive settings store.
  const autoSort = settings.autoSort;
  const [sortUndo, setSortUndo] = useState<SortMove[] | null>(null);
  const [play, setPlay] = useState<PlayItem | null>(null);
  const [shareFor, setShareFor] = useState<VaultFile | null>(null);
  const [shares, setShares] = useState<VaultShare[]>([]);
  const [editFor, setEditFor] = useState<VaultFile | null>(null);
  const [emailFor, setEmailFor] = useState<VaultFile | null>(null);
  const [delFor, setDelFor] = useState<VaultFile | null>(null);
  const [menu, setMenu] = useState<{ f: VaultFile; anchor: HTMLElement } | null>(null);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [, tick] = useState(0);
  const pick = useRef<HTMLInputElement>(null);
  const pickDir = useRef<HTMLInputElement>(null);
  const transfers = useDrive((s) => s.items);
  const landed = useDrive((s) => s.landed);
  const active = transfers.filter((t) => t.state === "uploading" || t.state === "queued").length;

  // Cover art (1.57.0): sidecars in the hidden ".covers" folder (see
  // lib/driveCovers.ts) — mapped by audio id and kept out of the file lists.
  const [coverMap, setCoverMap] = useState<Map<string, VaultFile>>(new Map());
  const view = settings.defaultView;
  const [detailsFor, setDetailsFor] = useState<VaultFile | null>(null);
  const [playCover, setPlayCover] = useState<string | null>(null);
  const load = useCallback(async () => {
    const [f, u] = await Promise.all([listVault(), vaultUsageFull()]);
    setCoverMap(buildCoverMap(f));
    setFiles(f.filter((x) => !isHiddenDriveFile(x)));
    setUsage(u);
  }, []);
  useEffect(() => {
    if (userId) void load();
  }, [userId, load, landed]);
  // live updates: changes from other Nexus surfaces (1.58.0)
  useVaultRealtime(userId, () => void load());
  useEffect(() => guardUnload(), []);

  // Duplicate warning (v1.66.0): a file with the same name AND size already
  // in the target folder pauses the batch until you choose.
  const [dupPrompt, setDupPrompt] = useState<{ list: { file: File; folder: string }[]; dups: { name: string; key: string; existing: VaultFile }[] } | null>(null);

  const upload = (list: { file: File; folder: string }[], dupMode: "ask" | "keep" | "replace" | "skip" = "ask") => {
    // Resolve destinations first so duplicates can be detected honestly.
    const routed = list.map(({ file, folder }) => {
      const dest = routeUploadFolder({ name: file.name, mime: file.type }, { targetFolder: folder || settings.defaultFolder, autoSort });
      return { file, folder, dest, clean: cleanFolder(dest) };
    });
    const dups = routed
      .map((r) => ({ name: r.file.name, key: `${r.clean}::${r.file.name}`, existing: (files ?? []).find((x) => sameFolder(x.folder, r.clean) && x.name === r.file.name && x.bytes === r.file.size) }))
      .filter((d): d is { name: string; key: string; existing: VaultFile } => !!d.existing);
    if (dupMode === "ask" && dups.length) {
      setDupPrompt({ list, dups });
      return;
    }
    const dupKeys = new Set(dups.map((d) => d.key));
    const effective = dupMode === "skip" ? routed.filter((r) => !dupKeys.has(`${r.clean}::${r.file.name}`)) : routed;
    if (dupMode === "replace" && dups.length) {
      void Promise.all(dups.map((d) => removeVault(d.existing))).then(() => void load());
    }
    // duplicate names in the target folder (or earlier in this batch) get a (1) suffix
    const takenByFolder = new Map<string, Set<string>>();
    const renamed = effective.map(({ file, folder, dest, clean }) => {
      const f = clean;
      if (!takenByFolder.has(f)) {
        const names = new Set((files ?? []).filter((x) => sameFolder(x.folder, f)).map((x) => x.name));
        // replacing frees the old file's name for the new upload
        if (dupMode === "replace") for (const d of dups) names.delete(d.name);
        takenByFolder.set(f, names);
      }
      const name = dedupeName(file.name, takenByFolder.get(f)!);
      return { file: name === file.name ? file : new File([file], name, { type: file.type, lastModified: file.lastModified }), folder: dest };
    });
    // Quota pre-check (1.58.0): refuse what cannot fit — counting bytes
    // already in the transfer queue — instead of failing mid-upload.
    const pendingBytes = transfers.filter((t) => t.state === "queued" || t.state === "uploading").reduce((n, t) => n + t.size, 0);
    const verdicts = planUploads(usage.used, effectiveLimit(usage.limit, usage.unlimited), pendingBytes, renamed.map((r) => ({ name: r.file.name, size: r.file.size })));
    const accepted = renamed.filter((_, i) => verdicts[i]?.ok);
    const blockedMsg = blockedSummary(verdicts);
    if (blockedMsg) toast(blockedMsg, "error");
    if (!accepted.length) return;
    const n = addFiles(accepted);
    if (n) {
      toast(`${n} file${n > 1 ? "s" : ""} added to the upload queue`, "success");
      setTab("transfers");
    }
  };

  /** Delete for good (cover sidecar + offline copy go too). */
  const doDelete = async (f: VaultFile) => {
    if (await removeVault(f)) {
      await deleteCoverFor(f.id, coverMap);
      await removeOffline(f.id);
      toast("Deleted", "success");
      void load();
    }
  };

  const openShare = async (f: VaultFile) => {
    setShares(await listShares([f.id]));
    setShareFor(f);
  };

  const sortPlan = useMemo(() => planRootSort(files ?? []), [files]);
  const applyRootSort = async () => {
    if (!sortPlan.length) return;
    if (!confirm(`Sort ${sortPlan.length} loose file${sortPlan.length === 1 ? "" : "s"} at the Drive root into type folders (Music / Stems / Photos / Media / Docs)? Only the folder label changes — nothing re-uploads, and you can undo.`)) return;
    const doneMoves: SortMove[] = [];
    for (const m of sortPlan) if (await updateVault(m.id, { folder: m.to })) doneMoves.push(m);
    if (doneMoves.length) {
      setSortUndo(doneMoves);
      toast(`Sorted ${doneMoves.length} file${doneMoves.length === 1 ? "" : "s"}`, "success");
    } else toast("Couldn't move those files", "error");
    void load();
  };
  const undoRootSort = async () => {
    if (!sortUndo) return;
    for (const m of sortUndo) await updateVault(m.id, { folder: m.from });
    setSortUndo(null);
    toast("Sort undone", "success");
    void load();
  };

  const folders = useMemo(() => childFolders(files ?? [], path, made), [files, path, made]);
  const here = useMemo(() => {
    const s = q.trim().toLowerCase();
    const base = s || filter === "starred" ? (files ?? []).filter((f) => `${f.name} ${f.title ?? ""} ${f.folder}`.toLowerCase().includes(s)) : filesIn(files ?? [], path);
    return [...base].filter((f) => matchDriveFile(f, filter, stars)).sort((a, b) => (sort === "name" ? (a.title || a.name).localeCompare(b.title || b.name, undefined, { numeric: true }) : sort === "size" ? b.bytes - a.bytes : +new Date(b.created_at) - +new Date(a.created_at)));
  }, [files, path, q, sort, filter, stars]);
  const queue = useMemo(() => here.filter((f) => ["audio", "video"].includes(playableKind(f.name, f.mime))), [here]);

  const openFile = (f: VaultFile) => {
    setPlay({ kind: "file", f });
    const cover = coverMap.get(f.id);
    if (cover) void import("@/lib/driveCoverActions").then(({ coverUrl }) => coverUrl(cover)).then((u) => setPlayCover(u));
    else setPlayCover(null);
  };

  /** Images the cover editor can pick from — Photos folder first. */
  const coverImages = useMemo(() => {
    const imgs = (files ?? []).filter((x) => x.mime?.startsWith("image/"));
    return [...imgs.filter((x) => sameFolder(x.folder, "Photos")), ...imgs.filter((x) => !sameFolder(x.folder, "Photos"))];
  }, [files]);

  const toggleStar = (f: VaultFile) =>
    setStars((prev) => {
      const next = new Set(prev);
      if (next.has(f.id)) next.delete(f.id);
      else next.add(f.id);
      try {
        localStorage.setItem("nexus.drive.stars.v1", JSON.stringify([...next]));
      } catch {
        /* ignore */
      }
      return next;
    });

  /** Every row action lives in this one ⋯ menu (1.57.0). */
  const menuItems = (f: VaultFile): DriveMenuItem[] => {
    const items: DriveMenuItem[] = [
      { icon: <Play className="size-4" />, label: "Open / play", onClick: () => openFile(f) },
      { icon: <Info className="size-4" />, label: "Details", onClick: () => setDetailsFor(f) },
      { icon: <Download className="size-4" />, label: "Download", onClick: () => void dl(f) },
      { icon: <Mail className="size-4" />, label: "Email a copy", onClick: () => setEmailFor(f) },
      { icon: <Share2 className="size-4" />, label: "Share link…", onClick: () => void openShare(f) },
      {
        icon: <Star className={cn("size-4", stars.has(f.id) && "fill-current text-amber-300")} />,
        label: stars.has(f.id) ? "Unstar" : "Star",
        onClick: () => toggleStar(f),
      },
      {
        icon: isOffline(f.id) ? <CloudOff className="size-4" /> : <CloudDownload className="size-4" />,
        label: isOffline(f.id) ? "Remove offline copy" : "Keep offline",
        onClick: () => void toggleOfflineCopy(f, () => tick((n) => n + 1)),
      },
      { icon: <Pencil className="size-4" />, label: "Rename / move", onClick: () => setEditFor(f) },
    ];
    if (playableKind(f.name, f.mime) === "audio")
      items.push({ icon: <ImagePlus className="size-4" />, label: coverMap.has(f.id) ? "Cover art…" : "Add cover art…", onClick: () => setDetailsFor(f) });
    items.push({
      icon: <Trash2 className="size-4" />,
      label: "Delete",
      danger: true,
      onClick: () => (settings.confirmDelete ? setDelFor(f) : void doDelete(f)),
    });
    return items;
  };

  // Drive theme (1.58.0): scoped to this subtree; glow calms with Data
  // Saver or reduced motion. The meter counts bytes already transferring.
  const calm = driveCalm({
    dataSaver: effectiveDataSaver(dataSaverChoice, connectionHints()),
    reduceMotion: typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
  });
  const transferPending = transfers.filter((t) => t.state === "queued" || t.state === "uploading").reduce((n, t) => n + t.size, 0);
  const meter = quotaMeter(usage.used, effectiveLimit(usage.limit, usage.unlimited), transferPending);
  const allFolders = [...new Set((files ?? []).map((f) => cleanFolder(f.folder)).filter(Boolean))].sort();

  return (
    <div
      className="drive-scope relative flex h-full min-h-0 flex-col bg-chat"
      data-drive-theme={driveThemeAttr(settings.theme)}
      data-drive-calm={calm ? "1" : undefined}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) (e.preventDefault(), setDrag(true));
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDrag(false)}
      onDrop={async (e) => {
        e.preventDefault();
        setDrag(false);
        upload(await readDropped(e.dataTransfer, path));
      }}
    >
      <header className={cn("flex shrink-0 items-center gap-2 border-b border-black/20 px-3", mobile ? "pt-safe-3 pb-2" : "h-12")}>
        <button onClick={onBack} className="grid size-9 place-items-center rounded-full hover:bg-hover" aria-label="Back to apps">
          <ChevronLeft className="size-5" />
        </button>
        <HardDrive className="size-5 text-sky-400" />
        <span className="min-w-0 flex-1 truncate font-bold">Nexus Drive</span>
        <button onClick={() => setSettingsOpen(true)} className="grid size-9 place-items-center rounded-full hover:bg-hover" aria-label="Drive settings" title="Drive settings">
          <Settings2 className="size-5" />
        </button>
        <button onClick={() => pick.current?.click()} className={cn(primary, "inline-flex items-center gap-1.5 !px-3")} aria-label="Upload files">
          <Upload className="size-4" /> <span className="hidden sm:inline">Upload</span>
        </button>
        <input
          ref={pick}
          type="file"
          multiple
          hidden
          aria-label="Choose files to upload"
          onChange={(e) => {
            upload([...(e.target.files ?? [])].map((file) => ({ file, folder: path })));
            e.target.value = "";
          }}
        />
        <input
          ref={pickDir}
          type="file"
          hidden
          aria-label="Choose a folder to upload"
          {...({ webkitdirectory: "", directory: "" } as object)}
          onChange={(e) => {
            upload([...(e.target.files ?? [])].map((file) => ({ file, folder: joinPath(path, (file as File & { webkitRelativePath?: string }).webkitRelativePath?.split("/").slice(0, -1).join("/") ?? "") })));
            e.target.value = "";
          }}
        />
      </header>

      <div className="shrink-0 space-y-2 px-3 pt-2">
        <div className="flex items-center gap-2 text-[11px] text-sub" data-testid="usage">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-hover">
            <div className="h-full rounded-full bg-accent" style={{ width: meter.unlimited ? `${Math.min(100, usage.used / 1e10)}%` : `${Math.min(100, meter.ratio * 100)}%` }} />
          </div>
          <span>
            {meter.label} · {usage.files} file{usage.files === 1 ? "" : "s"}
            {files ? ` · ${fmtBytes(folderBytes(files, path))} in ${path || "Drive"}` : ""}
          </span>
        </div>
        <nav className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Drive sections">
          {(
            [
              ["files", "Files"],
              ["transfers", active ? `Transfers (${active})` : "Transfers"],
              ["offline", "Offline"],
              ["stream", "Stream a link"],
              ["sync", "Folder sync"],
            ] as [Tab, string][]
          ).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={cn("shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold", tab === id ? "bg-accent text-white" : "bg-hover")}>
              {label}
            </button>
          ))}
        </nav>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
        <div className="mx-auto max-w-3xl space-y-3">
          {tab === "files" && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[8rem] flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-sub" />
                  <input className={cn(input, "pl-9")} placeholder="Search your Drive" aria-label="Search your Drive" value={q} onChange={(e) => setQ(e.target.value)} />
                </div>
                <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort" className="rounded-xl bg-menu px-3 py-2.5 text-sm outline-none">
                  <option value="new">Newest</option>
                  <option value="name">Name</option>
                  <option value="size">Largest</option>
                </select>
                <div className="flex items-center rounded-full bg-menu p-0.5" role="group" aria-label="View">
                  {(
                    [
                      ["list", ListIcon, "List view"],
                      ["grid", LayoutGrid, "Grid view"],
                    ] as const
                  ).map(([v, Icon, label]) => (
                    <button
                      key={v}
                      onClick={() => setDriveSettings({ defaultView: v })}
                      className={cn("grid size-8 place-items-center rounded-full", view === v ? "bg-accent text-white" : "text-sub hover:text-txt")}
                      aria-label={label}
                      aria-pressed={view === v}
                    >
                      <Icon className="size-4" />
                    </button>
                  ))}
                </div>
                <button onClick={() => setNewFolder("")} className={cn(quiet, "inline-flex items-center gap-1.5 !px-3")} aria-label="New folder">
                  <FolderPlus className="size-4" />
                </button>
                <button onClick={() => pickDir.current?.click()} className={cn(quiet, "inline-flex items-center gap-1.5 !px-3")} aria-label="Upload a folder">
                  <FolderSync className="size-4" />
                </button>
                <button
                  onClick={() => setDriveSettings({ autoSort: !autoSort })}
                  className={cn(quiet, "inline-flex items-center gap-1.5 !px-3 text-xs", autoSort && "ring-1 ring-sky-400/60")}
                  aria-pressed={autoSort}
                  title="Auto-sort: loose files added at the Drive root are filed by type — audio → Music, stems → Stems, images → Photos, video → Media, docs → Docs"
                >
                  🗂️ Auto-sort {autoSort ? "on" : "off"}
                </button>
                {!path && sortPlan.length > 0 && (
                  <button
                    onClick={() => void applyRootSort()}
                    className={cn(quiet, "inline-flex items-center gap-1.5 !px-3 text-xs")}
                    title="Move the loose files at the Drive root into type folders (folder label only — nothing re-uploads)"
                  >
                    Sort {sortPlan.length} root file{sortPlan.length === 1 ? "" : "s"}
                  </button>
                )}
              </div>

              {sortUndo && (
                <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-menu px-3 py-2 text-sm">
                  <span>
                    Sorted {sortUndo.length} file{sortUndo.length === 1 ? "" : "s"} into type folders.
                  </span>
                  <button
                    onClick={() => void undoRootSort()}
                    className="rounded-full bg-hover px-3 py-1 text-xs font-bold hover:bg-active"
                  >
                    Undo
                  </button>
                  <button onClick={() => setSortUndo(null)} className="ml-auto text-xs text-sub hover:text-txt">
                    Dismiss
                  </button>
                </div>
              )}

              <div className="flex gap-1.5 overflow-x-auto" role="tablist" aria-label="File type">
                {(["all", "starred", "audio", "video", "image", "pdf"] as DriveFilter[]).map((id) => (
                  <button key={id} role="tab" aria-selected={filter === id} onClick={() => setFilter(id)} className={cn("shrink-0 rounded-full px-3 py-1 text-[11px] font-bold capitalize", filter === id ? "bg-sky-500 text-white" : "bg-hover")}>
                    {id === "pdf" ? "PDF" : id}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1 text-sm" aria-label="Folder path">
                <button onClick={() => (setPath(""), setQ(""))} className={cn("rounded-full px-2.5 py-1 font-semibold", !path ? "bg-hover" : "text-sub hover:bg-hover")}>
                  Drive
                </button>
                {breadcrumbs(path).map((b) => (
                  <span key={b.path} className="inline-flex items-center gap-1">
                    <ChevronRight className="size-3.5 text-sub" />
                    <button onClick={() => setPath(b.path)} className={cn("rounded-full px-2.5 py-1 font-semibold", b.path === path ? "bg-hover" : "text-sub hover:bg-hover")}>
                      {b.name}
                    </button>
                  </span>
                ))}
              </div>

              {files === null ? (
                <p className="py-10 text-center text-sm text-sub">Loading…</p>
              ) : view === "list" ? (
                <ul className="space-y-1.5" data-testid="file-list">
                  {!q && filter === "all" &&
                    folders.map((d) => (
                      <li key={d.path}>
                        <button onClick={() => setPath(d.path)} className="flex w-full items-center gap-3 rounded-2xl bg-menu px-3 py-2.5 text-left hover:bg-hover" data-testid="folder-row">
                          <Folder className="size-5 shrink-0 text-amber-300" />
                          <span className="min-w-0 flex-1 font-semibold break-words [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden">{d.name}</span>
                          <span className="shrink-0 text-xs text-sub">{d.count} file{d.count === 1 ? "" : "s"}</span>
                        </button>
                      </li>
                    ))}
                  {here.map((f) => (
                    <li key={f.id} className="relative flex items-center gap-2 rounded-2xl bg-menu px-3 py-2" data-testid="file-row">
                      <button onClick={() => openFile(f)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-label={`Open ${f.title || f.name}`}>
                        <DriveThumb f={f} cover={coverMap.get(f.id)} fallback={<KindIcon f={f} className="size-5 text-sky-300" />} />
                        <span className="min-w-0 flex-1">
                          <b className="block text-sm break-words [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden">{f.title || f.name}</b>
                          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-sub">
                            <span>{fmtBytes(f.bytes)}</span>
                            {f.duration_ms ? <span>{fmtDuration(f.duration_ms)}</span> : null}
                            <span>{new Date(f.created_at).toLocaleDateString([], { dateStyle: "medium" })}</span>
                            {q && f.folder && <span>in {f.folder}</span>}
                            {stars.has(f.id) && <Star className="size-3 fill-current text-amber-300" />}
                            {isLossless(f.name, f.mime) && <span className="font-semibold text-amber-300">Lossless</span>}
                            {isOffline(f.id) && <span className="font-semibold text-emerald-400">Offline</span>}
                          </span>
                        </span>
                      </button>
                      <span className="shrink-0">
                        <button onClick={(e) => setMenu(menu?.f.id === f.id ? null : { f, anchor: e.currentTarget })} className="grid size-9 place-items-center rounded-full hover:bg-hover" aria-label={`Actions for ${f.title || f.name}`} aria-expanded={menu?.f.id === f.id} aria-haspopup="menu">
                          <MoreVertical className="size-4" />
                        </button>
                      </span>
                    </li>
                  ))}
                  {!here.length && !folders.length && (
                    <li className="rounded-2xl bg-menu p-8 text-center text-sm text-sub">
                      {q ? "Nothing matches that search." : "Nothing here yet. Tap Upload, or drop files and folders anywhere on this page."}
                    </li>
                  )}
                </ul>
              ) : (
                <div data-testid="file-grid">
                  {!q && filter === "all" && folders.length > 0 && (
                    <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {folders.map((d) => (
                        <button key={d.path} onClick={() => setPath(d.path)} className="flex items-center gap-2.5 rounded-2xl bg-menu px-3 py-3 text-left hover:bg-hover" data-testid="folder-row">
                          <Folder className="size-6 shrink-0 text-amber-300" />
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold break-words [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden">{d.name}</span>
                            <span className="text-[11px] text-sub">{d.count} file{d.count === 1 ? "" : "s"}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {here.map((f) => (
                      <div key={f.id} className="relative overflow-hidden rounded-2xl bg-menu" data-testid="file-row">
                        <button onClick={() => openFile(f)} className="block w-full text-left" aria-label={`Open ${f.title || f.name}`}>
                          <DriveThumb f={f} cover={coverMap.get(f.id)} className="aspect-[4/3] w-full rounded-none" fallback={<KindIcon f={f} className="size-10 text-sky-300" />} />
                          <span className="block px-3 pt-2.5 pb-3">
                            <b className="block text-sm break-words [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden">{f.title || f.name}</b>
                            <span className="mt-1 block text-[11px] text-sub">
                              {fmtBytes(f.bytes)} · {new Date(f.created_at).toLocaleDateString([], { dateStyle: "medium" })}
                              {f.duration_ms ? ` · ${fmtDuration(f.duration_ms)}` : ""}
                            </span>
                          </span>
                        </button>
                        <span className="absolute top-1.5 right-1.5">
                          <button onClick={(e) => setMenu(menu?.f.id === f.id ? null : { f, anchor: e.currentTarget })} className="grid size-9 place-items-center rounded-full bg-black/45 text-white hover:bg-black/65" aria-label={`Actions for ${f.title || f.name}`} aria-expanded={menu?.f.id === f.id} aria-haspopup="menu">
                            <MoreVertical className="size-4" />
                          </button>
                        </span>
                      </div>
                    ))}
                  </div>
                  {!here.length && !folders.length && (
                    <p className="rounded-2xl bg-menu p-8 text-center text-sm text-sub">
                      {q ? "Nothing matches that search." : "Nothing here yet. Tap Upload, or drop files and folders anywhere on this page."}
                    </p>
                  )}
                </div>
              )}
            </>
          )}

          {tab === "transfers" && <Transfers />}
          {tab === "offline" && <OfflineTab files={files ?? []} onOpen={openFile} onChange={() => tick((n) => n + 1)} />}
          {tab === "stream" && <StreamTab onPlay={(p) => setPlay(p)} />}
          {tab === "sync" && <SyncTab remote={files ?? []} onUploadFolder={() => pickDir.current?.click()} />}
        </div>
      </div>

      {drag && <div className="pointer-events-none absolute inset-0 z-50 grid place-items-center border-4 border-dashed border-sky-400 bg-black/60 text-lg font-bold">Drop to upload to {path || "Drive"}</div>}

      {play && <DrivePlayer key={play.kind === "file" ? play.f.id : play.url} onSavedCopy={() => void load()} item={play} list={queue} onPick={openFile} onClose={() => setPlay(null)} onShare={(f) => void openShare(f)} coverUrl={playCover} />}
      {detailsFor && (
        <DriveDetailsSheet f={detailsFor} cover={coverMap.get(detailsFor.id)} onClose={() => setDetailsFor(null)}>
          <div className="mt-5 flex flex-wrap gap-2">
            <button onClick={() => { setDetailsFor(null); openFile(detailsFor); }} className="rounded-full bg-accent px-4 py-2 text-xs font-bold text-white">
              Open / play
            </button>
            <button onClick={() => void dl(detailsFor)} className="rounded-full bg-hover px-4 py-2 text-xs font-bold hover:bg-active">
              Download
            </button>
            <button onClick={() => { setDetailsFor(null); void openShare(detailsFor); }} className="rounded-full bg-hover px-4 py-2 text-xs font-bold hover:bg-active">
              Share link…
            </button>
            <button onClick={() => { setDetailsFor(null); setEditFor(detailsFor); }} className="rounded-full bg-hover px-4 py-2 text-xs font-bold hover:bg-active">
              Rename / move
            </button>
            <button onClick={() => { setDetailsFor(null); setDelFor(detailsFor); }} className="rounded-full bg-dnd/15 px-4 py-2 text-xs font-bold text-dnd">
              Delete
            </button>
          </div>
          {playableKind(detailsFor.name, detailsFor.mime) === "audio" && (
            <CoverEditor f={detailsFor} cover={coverMap.get(detailsFor.id)} images={coverImages} onChanged={() => void load()} />
          )}
        </DriveDetailsSheet>
      )}
      {shareFor && (
        <ShareDialog
          f={shareFor}
          shares={shares.filter((s) => s.file_id === shareFor.id)}
          onClose={() => setShareFor(null)}
          onChange={async () => setShares(await listShares([shareFor.id]))}
        />
      )}
      {newFolder !== null && (
        <Sheet title="New folder" onClose={() => setNewFolder(null)}>
          <input className={input} autoFocus placeholder="Folder name" aria-label="Folder name" value={newFolder} maxLength={60} onChange={(e) => setNewFolder(e.target.value)} />
          <p className="text-xs text-sub">It appears in the list once you put a file in it. Upload straight into it by opening it first.</p>
          <button
            className={primary}
            disabled={!cleanFolder(newFolder)}
            onClick={() => {
              const p = joinPath(path, newFolder);
              setMade((m) => [...m, p]);
              setPath(p);
              setNewFolder(null);
            }}
          >
            Create and open
          </button>
        </Sheet>
      )}
      {editFor && <EditSheet f={editFor} onClose={() => setEditFor(null)} onSaved={() => (setEditFor(null), void load())} />}
      {emailFor && userId && <EmailSheet f={emailFor} userId={userId} onClose={() => setEmailFor(null)} />}
      {menu && <DriveMenu anchor={menu.anchor} items={menuItems(menu.f)} onClose={() => setMenu(null)} />}
      {settingsOpen && <DriveSettingsPanel folders={allFolders} founder={rank >= 5} onClose={() => setSettingsOpen(false)} />}

      {dupPrompt && (
        <Sheet title="Already in Drive?" onClose={() => setDupPrompt(null)}>
          <p className="text-sm">
            {dupPrompt.dups.length === 1 ? "A file with the same name and size is already in that folder:" : `${dupPrompt.dups.length} files with the same name and size are already in their folders:`}
          </p>
          <ul className="max-h-32 space-y-1 overflow-y-auto text-sm">
            {dupPrompt.dups.map((d) => (
              <li key={d.key} className="truncate rounded-lg bg-black/20 px-2.5 py-1.5">
                {d.name} <span className="text-sub">· {fmtBytes(d.existing.bytes)}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button
              className={cn(btn, "bg-accent text-white")}
              onClick={() => {
                const l = dupPrompt.list;
                setDupPrompt(null);
                upload(l, "replace");
              }}
            >
              Replace
            </button>
            <button
              className={quiet}
              onClick={() => {
                const l = dupPrompt.list;
                setDupPrompt(null);
                upload(l, "keep");
              }}
            >
              Keep both
            </button>
            <button
              className={quiet}
              onClick={() => {
                const l = dupPrompt.list;
                setDupPrompt(null);
                upload(l, "skip");
              }}
            >
              Skip duplicates
            </button>
          </div>
          <p className="text-xs text-sub">Replace deletes the old copy first. Keep both uploads with a (1) suffix, as before.</p>
        </Sheet>
      )}

      {delFor && (
        <Sheet title="Delete this file?" onClose={() => setDelFor(null)}>
          <p className="text-sm">
            “{delFor.title || delFor.name}” will be deleted for good, and its share links stop working.
          </p>
          <div className="flex gap-2">
            <button
              className={cn(btn, "bg-dnd text-white")}
              onClick={() => {
                void doDelete(delFor);
                setDelFor(null);
              }}
            >
              Delete forever
            </button>
            <button className={quiet} onClick={() => setDelFor(null)}>
              Keep it
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

async function dl(f: VaultFile) {
  const { supabase } = await import("@/lib/supabase");
  const { data } = await supabase.storage.from("user-vault").createSignedUrl(f.path, 600, { download: f.name });
  if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
  else toast("Could not start the download", "error");
}

// ------------------------------------------------------------------ keep offline
const offCtl = new Map<string, AbortController>();
async function toggleOfflineCopy(f: VaultFile, onChange: () => void) {
  if (isOffline(f.id)) {
    await removeOffline(f.id);
    toast("Offline copy removed", "success");
    return onChange();
  }
  if (!offlineSupported()) return toast("This browser can't keep files offline", "error");
  const ctl = new AbortController();
  offCtl.set(f.id, ctl);
  toast(`Saving “${f.title || f.name}” for offline…`, "info");
  onChange();
  try {
    await saveOffline(f, () => {}, ctl.signal);
    toast("Ready offline", "success");
  } catch (e) {
    if (!ctl.signal.aborted) toast(e instanceof Error ? e.message : "Could not save offline", "error");
  } finally {
    offCtl.delete(f.id);
    onChange();
  }
}

function OfflineTab({ files, onOpen, onChange }: { files: VaultFile[]; onOpen: (f: VaultFile) => void; onChange: () => void }) {
  const [dev, setDev] = useState<{ used: number; quota: number } | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => void deviceStorage().then(setDev), [n]);
  const list = offlineList();
  const byId = new Map(files.map((f) => [f.id, f]));
  return (
    <>
      <p className="text-sm text-sub">Files kept offline are saved on this device only. They play without internet and you can remove them any time. Use “Keep offline” in a file’s menu.</p>
      {dev && dev.quota > 0 && (
        <p className="text-xs text-sub">
          This device: {fmtBytes(dev.used)} used of about {fmtBytes(dev.quota)} the browser allows.
        </p>
      )}
      <ul className="space-y-1.5" data-testid="offline-list">
        {list.map((e) => {
          const f = byId.get(e.id);
          return (
            <li key={e.id} className="flex items-center gap-2 rounded-2xl bg-menu px-3 py-2">
              <CloudDownload className="size-5 text-emerald-400" />
              <span className="min-w-0 flex-1">
                <b className="block truncate text-sm">{e.name}</b>
                <span className="text-[11px] text-sub">{fmtBytes(e.bytes)}</span>
              </span>
              {f && (
                <button onClick={() => onOpen(f)} className="grid size-9 place-items-center rounded-full bg-hover" aria-label={`Play ${e.name} offline`}>
                  <Play className="size-4" />
                </button>
              )}
              <button
                onClick={async () => (await removeOffline(e.id), setN((x) => x + 1), onChange())}
                className="grid size-9 place-items-center rounded-full bg-hover text-dnd"
                aria-label={`Remove offline copy of ${e.name}`}
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          );
        })}
        {!list.length && <li className="rounded-2xl bg-menu p-8 text-center text-sm text-sub">No offline files yet.</li>}
      </ul>
    </>
  );
}

// ------------------------------------------------------------------ transfers
function Transfers() {
  const items = useDrive((s) => s.items);
  const [open, setOpen] = useState(() => unfinished());
  useEffect(() => setOpen(unfinished()), [items]);
  const stale = open.filter((u) => !items.some((t) => t.key === u.key));
  return (
    <>
      {stale.length > 0 && (
        <div className="space-y-2 rounded-2xl bg-amber-400/10 p-3 text-sm text-amber-100" data-testid="unfinished">
          <b>Unfinished from earlier</b>
          <p className="text-xs text-amber-100/80">Add the same file again and it carries on from where it stopped. Only the missing part is sent.</p>
          <ul className="space-y-1">
            {stale.map((u) => (
              <li key={u.key} className="flex items-center gap-2 text-xs">
                <span className="min-w-0 flex-1 truncate">
                  {u.folder ? u.folder + "/" : ""}
                  {u.name} · {fmtBytes(u.size)}
                </span>
                <button onClick={() => (forgetUnfinished(u.key), setOpen(unfinished()))} className="rounded-full bg-black/20 px-2.5 py-1 font-semibold">
                  Discard
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {items.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button onClick={pauseAll} className={cn(quiet, "inline-flex items-center gap-1.5")}>
            <Pause className="size-4" /> Pause all
          </button>
          <button onClick={resumeAll} className={cn(quiet, "inline-flex items-center gap-1.5")}>
            <Play className="size-4" /> Resume all
          </button>
          <button onClick={clearFinished} className={quiet}>
            Clear finished
          </button>
        </div>
      )}
      <ul className="space-y-1.5" data-testid="transfer-list">
        {items.map((t) => {
          const pct = t.size ? Math.min(100, (t.sent / t.size) * 100) : t.state === "done" ? 100 : 0;
          return (
            <li key={t.key} className="space-y-1.5 rounded-2xl bg-menu px-3 py-2.5" data-testid="transfer" data-state={t.state}>
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{t.name}</span>
                <span className="text-xs text-sub">{t.state === "done" ? "Done" : t.state === "error" ? "Failed" : t.state === "paused" ? "Paused" : t.state === "queued" ? "Waiting" : `${Math.floor(pct)}%`}</span>
                {t.state === "uploading" && (
                  <button onClick={() => pause(t.key)} className="grid size-8 place-items-center rounded-full bg-hover" aria-label={`Pause ${t.name}`}>
                    <Pause className="size-4" />
                  </button>
                )}
                {(t.state === "paused" || t.state === "error") && (
                  <button onClick={() => resume(t.key)} className="grid size-8 place-items-center rounded-full bg-hover" aria-label={`Resume ${t.name}`}>
                    {t.state === "error" ? <RefreshCw className="size-4" /> : <Play className="size-4" />}
                  </button>
                )}
                {t.state !== "done" && (
                  <button onClick={() => cancel(t.key)} className="grid size-8 place-items-center rounded-full bg-hover" aria-label={`Cancel ${t.name}`}>
                    <X className="size-4" />
                  </button>
                )}
                {t.state === "done" && <Check className="size-4 text-emerald-400" />}
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-hover" role="progressbar" aria-valuenow={Math.floor(pct)} aria-valuemin={0} aria-valuemax={100}>
                <div className={cn("h-full rounded-full transition-[width]", t.state === "error" ? "bg-dnd" : t.state === "done" ? "bg-emerald-400" : "bg-sky-400")} style={{ width: `${pct}%` }} />
              </div>
              <div className="flex flex-wrap gap-x-3 text-[11px] text-sub">
                <span>
                  {fmtBytes(t.sent)} of {fmtBytes(t.size)}
                </span>
                {t.state === "uploading" && t.rate > 0 && (
                  <span>
                    {fmtBytes(t.rate)}/s · {fmtEta(t.size - t.sent, t.rate)}
                  </span>
                )}
                {t.folder && <span>to {t.folder}</span>}
                {t.error && <span className="text-dnd">{t.error}</span>}
              </div>
            </li>
          );
        })}
        {!items.length && !stale.length && <li className="rounded-2xl bg-menu p-8 text-center text-sm text-sub">No uploads. Files over 6 MB go up in pieces, so you can pause, lose signal or close the tab and carry on later.</li>}
      </ul>
    </>
  );
}

// ------------------------------------------------------------------ stream any link
const RECENT = "nexus.drive.streams.v1";
function StreamTab({ onPlay }: { onPlay: (p: PlayItem) => void }) {
  const [url, setUrl] = useState("");
  const [recent, setRecent] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(RECENT) ?? "[]");
    } catch {
      return [];
    }
  });
  const go = (u: string) => {
    const p = parseStreamUrl(u);
    if (!p) return toast("Paste a direct http(s) link to a video or audio file", "error");
    const next = [p.url, ...recent.filter((x) => x !== p.url)].slice(0, 8);
    setRecent(next);
    try {
      localStorage.setItem(RECENT, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    onPlay({ kind: "url", url: p.url, name: p.name, media: p.kind });
  };
  return (
    <>
      <p className="text-sm text-sub">Paste a direct link to a video or audio file (.mp4, .webm, .mp3, .flac, .wav …) and it plays here without downloading it first.</p>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          go(url);
        }}
      >
        <div className="relative flex-1">
          <Link2 className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-sub" />
          <input className={cn(input, "pl-9")} placeholder="https://…/song.flac" aria-label="Media link" inputMode="url" autoCapitalize="none" autoCorrect="off" value={url} onChange={(e) => setUrl(e.target.value)} />
        </div>
        <button className={primary} disabled={!url.trim()}>
          Play
        </button>
      </form>
      <p className="text-xs text-sub">Some sites don’t allow other pages to play their files. If a link won’t start, that site is blocking it.</p>
      {recent.length > 0 && (
        <ul className="space-y-1.5" data-testid="recent-streams">
          {recent.map((u) => (
            <li key={u}>
              <button onClick={() => go(u)} className="flex w-full items-center gap-2 rounded-2xl bg-menu px-3 py-2.5 text-left hover:bg-hover">
                <Play className="size-4 shrink-0 text-sky-300" />
                <span className="min-w-0 flex-1 truncate text-sm">{baseName(new URL(u).pathname) || u}</span>
                <span className="max-w-[40%] truncate text-xs text-sub">{new URL(u).hostname}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

// ------------------------------------------------------------------ folder sync
function SyncTab({ remote, onUploadFolder }: { remote: VaultFile[]; onUploadFolder: () => void }) {
  const [list, setList] = useState<SyncEntry[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [auto, setAuto] = useState(() => {
    try {
      return localStorage.getItem("nexus.drive.autosync") === "1";
    } catch {
      return false;
    }
  });
  const reload = useCallback(async () => setList(await listSync()), []);
  useEffect(() => void reload(), [reload]);
  const run = useCallback(
    async (e: SyncEntry, quiet?: boolean) => {
      setBusy(e.id);
      const r = await syncNow(e, remote);
      setBusy(null);
      if ("error" in r) return !quiet && toast(r.error, "error");
      if (!quiet || r.queued) toast(r.queued ? `${r.queued} new file${r.queued > 1 ? "s" : ""} from “${e.name}” queued` : `“${e.name}” is up to date`, "success");
      void reload();
    },
    [remote, reload],
  );
  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => list.forEach((e) => void run(e, true)), 10 * 60_000);
    return () => clearInterval(t);
  }, [auto, list, run]);
  if (!syncSupported())
    return (
      <>
        <p className="text-sm text-sub">This browser can’t keep a folder linked. You can still upload a whole folder with its sub-folders in one go (it keeps the structure). For automatic syncing, open Nexus on desktop Chrome or Edge.</p>
        <button onClick={onUploadFolder} className={cn(primary, "inline-flex items-center gap-1.5")}>
          <FolderSync className="size-4" /> Upload a folder
        </button>
      </>
    );
  return (
    <>
      <p className="text-sm text-sub">Link a folder on this device. New and changed files are uploaded to Drive under “Synced”. Nothing is ever deleted from your computer or from Drive.</p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={async () => {
            const e = await addSyncFolder();
            if (e) (await reload(), void run(e));
          }}
          className={cn(primary, "inline-flex items-center gap-1.5")}
        >
          <FolderSync className="size-4" /> Link a folder
        </button>
        <label className="inline-flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={auto}
            onChange={(e) => {
              setAuto(e.target.checked);
              try {
                localStorage.setItem("nexus.drive.autosync", e.target.checked ? "1" : "0");
              } catch {
                /* ignore */
              }
            }}
          />
          Re-check every 10 min while this page is open
        </label>
      </div>
      <ul className="space-y-1.5" data-testid="sync-list">
        {list.map((e) => (
          <li key={e.id} className="flex items-center gap-2 rounded-2xl bg-menu px-3 py-2.5">
            <FolderSync className="size-5 text-sky-300" />
            <span className="min-w-0 flex-1">
              <b className="block truncate text-sm">{e.name}</b>
              <span className="text-[11px] text-sub">
                to {e.root}
                {e.last ? ` · synced ${new Date(e.last).toLocaleString()}` : ""}
              </span>
            </span>
            <button onClick={() => void run(e)} disabled={busy === e.id} className={cn(quiet, "!px-3")} aria-label={`Sync ${e.name} now`}>
              {busy === e.id ? "Checking…" : "Sync now"}
            </button>
            <button onClick={async () => (await removeSync(e.id), reload())} className="grid size-9 place-items-center rounded-full bg-hover" aria-label={`Unlink ${e.name}`}>
              <X className="size-4" />
            </button>
          </li>
        ))}
        {!list.length && <li className="rounded-2xl bg-menu p-8 text-center text-sm text-sub">No linked folders.</li>}
      </ul>
    </>
  );
}

// ------------------------------------------------------------------ email a copy
function EmailSheet({ f, userId, onClose }: { f: VaultFile; userId: string; onClose: () => void }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [setupPending, setSetupPending] = useState(false);
  const [entries, setEntries] = useState<EmailCopyEntry[]>(() => emailHistoryFor(userId, f.id));
  const mode = deliveryModeFor(f.bytes);
  const check = email.trim() ? validateEmail(email) : null;
  return (
    <Sheet title="Email a copy" onClose={onClose}>
      <p className="text-sm">
        Send “{f.title || f.name}” ({fmtBytes(f.bytes)}) to an email address.
      </p>
      <p className="text-xs text-sub">
        {mode === "attachment"
          ? "This file is small enough to travel as an attachment."
          : `This file is over ${fmtBytes(EMAIL_ATTACH_MAX_BYTES)}, so the email carries a download link that works for 7 days instead of an attachment.`}
      </p>
      <input
        className={input}
        type="email"
        autoFocus
        placeholder="name@example.com"
        aria-label="Recipient email address"
        inputMode="email"
        autoCapitalize="none"
        autoCorrect="off"
        value={email}
        onChange={(e) => (setEmail(e.target.value), setError(""))}
      />
      {check && !check.ok && <p className="text-xs text-dnd">{check.error}</p>}
      {error && <p className="text-xs text-dnd">{error}</p>}
      {setupPending && (
        <p className="rounded-xl bg-amber-400/10 p-3 text-xs text-amber-100">
          Email isn't switched on for Nexus yet — the server needs its email key before copies can be sent. Share links still work in the meantime.
        </p>
      )}
      <button
        className={primary}
        disabled={busy || !check?.ok}
        onClick={async () => {
          if (!check?.ok) return;
          setBusy(true);
          setError("");
          try {
            const r = await sendEmailCopy(f.id, check.email);
            setEntries(recordEmailCopy(userId, f.id, { to: r.to, at: new Date().toISOString(), mode: r.mode }));
            setEmail("");
            toast(r.mode === "attachment" ? `Copy emailed to ${r.to}` : `Download link emailed to ${r.to}`, "success");
          } catch (e) {
            if (e instanceof DriveEmailSetupPending) setSetupPending(true);
            else setError(e instanceof Error ? e.message : "Couldn't send that email.");
          }
          setBusy(false);
        }}
      >
        {busy ? "Sending…" : "Send copy"}
      </button>
      {entries.length > 0 && (
        <div>
          <div className="mb-1.5 text-xs font-bold uppercase text-sub">Sent copies of this file</div>
          <ul className="space-y-1" data-testid="email-history">
            {entries.map((e, i) => (
              <li key={`${e.at}-${i}`} className="flex items-center gap-2 text-xs">
                <Mail className="size-3.5 shrink-0 text-sky-300" />
                <span className="min-w-0 flex-1 truncate">{e.to}</span>
                <span className="text-sub">{e.mode === "attachment" ? "attachment" : "link (7 days)"}</span>
                <span className="text-sub">{new Date(e.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Sheet>
  );
}

// ------------------------------------------------------------------ rename / move
function EditSheet({ f, onClose, onSaved }: { f: VaultFile; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(f.name);
  const [folder, setFolder] = useState(f.folder);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet title="Rename or move" onClose={onClose}>
      <input className={input} aria-label="File name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
      <input className={input} aria-label="Folder" placeholder="Folder, e.g. Music/Masters (empty = top level)" value={folder} onChange={(e) => setFolder(e.target.value)} />
      <button
        className={primary}
        disabled={busy || !name.trim()}
        onClick={async () => {
          setBusy(true);
          const ok = await updateVault(f.id, { name: name.trim(), folder: cleanFolder(folder) });
          setBusy(false);
          if (ok) onSaved();
        }}
      >
        Save
      </button>
    </Sheet>
  );
}


