"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Eye,
  Folder,
  FolderOpen,
  ImagePlus,
  Info,
  LayoutGrid,
  Link2,
  List as ListIcon,
  Lock,
  MoreVertical,
  Music2,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Settings2,
  Square,
  Star,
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
import { toast, openModal, useApp } from "@/store/app";
import { useMyTier, needPlan } from "@/lib/premium";
import { cn } from "@/lib/utils";
import {
  createShare,
  fmtBytes,
  fmtDuration,
  guessVaultKind,
  listShares,
  listVault,
  removeVault,
  removeVaultMany,
  revokeShare,
  shareLink,
  updateVault,
  uploadVault,
  VAULT_KINDS,
  VAULT_UNLIMITED_BYTES,
  downloadVaultFile,
  vaultUrl,
  vaultUsageFull,
  type VaultFile,
  type VaultKind,
  type VaultShare,
} from "@/lib/protect";
import { breadcrumbs, cleanFolder, folderBytes, sameFolder } from "@/lib/driveFolders";
import { folderSummaryText, planRootSort, routeUploadFolder, type SortMove } from "@/lib/driveAutoSort";
import { UploadQueue, dedupeName, type UploadItem } from "@/lib/uploadQueue";
import { beginUploadBusy } from "@/lib/updateGate";
import { SHARE_BG_PRESETS, isHexColor, isShareImageUrl, shareBgCss, type ShareBg } from "@/lib/shareBg";

const EXPIRY: [string, number | null][] = [
  ["1 hour", 1],
  ["1 day", 24],
  ["7 days", 168],
  ["30 days", 720],
  ["Never", null],
];

type Filter = "all" | "music" | "stems" | "media" | "docs";
type Sort = "newest" | "name" | "size" | "duration" | "kind";

const kindMeta = (k?: VaultKind | null) => VAULT_KINDS.find((x) => x.id === (k || "file")) ?? VAULT_KINDS[VAULT_KINDS.length - 1]!;
const isAudio = (f: VaultFile) => !!(f.mime?.startsWith("audio/") || /\.(mp3|wav|flac|aiff?|m4a|ogg|aac)$/i.test(f.name));
const isVideo = (f: VaultFile) => !!(f.mime?.startsWith("video/") || /\.(mp4|mov|webm|mkv)$/i.test(f.name));
const isImage = (f: VaultFile) => !!(f.mime?.startsWith("image/"));
const isDoc = (f: VaultFile) => !!(f.mime?.includes("pdf") || /\.(pdf|docx?|txt|rtf)$/i.test(f.name) || f.kind === "contract");
const displayName = (f: VaultFile) => (f.title?.trim() || f.name);
const icon = (f: VaultFile) => {
  if (f.kind && f.kind !== "file") return kindMeta(f.kind).emoji;
  if (isAudio(f)) return "🎵";
  if (isVideo(f)) return "🎬";
  if (isImage(f)) return "🖼️";
  if (isDoc(f)) return "📕";
  if (f.mime?.includes("zip")) return "🗜️";
  return "📄";
};

function matchFilter(f: VaultFile, filter: Filter) {
  if (filter === "all") return true;
  if (filter === "music") return isAudio(f) && f.kind !== "stem";
  if (filter === "stems") return f.kind === "stem" || (isAudio(f) && /stem|drum|bass|vocal|guitar|synth/i.test(f.name));
  if (filter === "media") return isVideo(f) || isImage(f) || f.kind === "artwork" || f.kind === "video";
  if (filter === "docs") return isDoc(f);
  return true;
}

function sortFiles(a: VaultFile, b: VaultFile, sort: Sort) {
  if (sort === "name") return displayName(a).localeCompare(displayName(b));
  if (sort === "size") return b.bytes - a.bytes;
  if (sort === "duration") return (b.duration_ms ?? 0) - (a.duration_ms ?? 0);
  if (sort === "kind") return (a.kind || "file").localeCompare(b.kind || "file") || displayName(a).localeCompare(displayName(b));
  return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
}

/** My Vault — private storage for music masters, stems, artwork & share links */
export default function Vault() {
  const tier = useMyTier();
  const settings = useDriveSettings();
  const myId = useApp((s) => s.userId);
  const dataSaverChoice = useAppearance((s) => s.dataSaverChoice);
  const rank = useApp((s) => roleRank(s.userId ? s.profiles[s.userId]?.site_role : null));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [files, setFiles] = useState<VaultFile[] | null>(null);
  const [shares, setShares] = useState<VaultShare[]>([]);
  const [usage, setUsage] = useState({ used: 0, limit: VAULT_UNLIMITED_BYTES, files: 0, unlimited: true, source: "default" });
  const [folder, setFolder] = useState("");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("newest");
  const [qItems, setQItems] = useState<UploadItem<VaultFile>[]>([]);
  const [hiddenQ, setHiddenQ] = useState<ReadonlySet<string>>(new Set());
  const [optsOpen, setOptsOpen] = useState(false);
  const queueRef = useRef<UploadQueue<VaultFile, { file: File; kind: VaultKind; artist?: string; folderName: string }> | null>(null);
  const busyEndRef = useRef<(() => void) | null>(null);
  const [shareFor, setShareFor] = useState<VaultFile | null>(null);
  const [editFor, setEditFor] = useState<VaultFile | null>(null);
  const [preview, setPreview] = useState<{ f: VaultFile; url: string } | null>(null);
  const [playing, setPlaying] = useState<{ id: string; url: string } | null>(null);
  const [playProg, setPlayProg] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState(false);
  const [uploadKind, setUploadKind] = useState<VaultKind | "auto">("auto");
  const [uploadArtist, setUploadArtist] = useState("");
  // Auto-sort (1.56.0): with "Upload as: Auto-detect", files dropped at the
  // Drive root are routed by type — audio → Music, stems → Stems, images →
  // Photos, video → Media, docs → Docs. Shared with the Drive app; since
  // 1.58.0 it lives in the Drive settings store (lib/driveSettingsStore).
  const autoSort = settings.autoSort;
  const destRef = useRef(new Map<string, string>());
  const [sortOpen, setSortOpen] = useState(false);
  const [sortUndo, setSortUndo] = useState<{ moves: SortMove[]; at: number } | null>(null);
  const autoSortOn = autoSort && uploadKind === "auto";
  const pick = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Cover art (1.57.0): sidecar files in the hidden ".covers" folder, keyed
  // by audio file id — resolved into a map and kept out of every list.
  const [coverMap, setCoverMap] = useState<Map<string, VaultFile>>(new Map());
  const load = useCallback(async () => {
    const [f, s, u] = await Promise.all([listVault(), listShares(), vaultUsageFull()]);
    setCoverMap(buildCoverMap(f));
    setFiles(f.filter((x) => !isHiddenDriveFile(x)));
    setShares(s);
    setUsage(u);
  }, []);
  useEffect(() => void load(), [load]);
  // live updates: uploads/shares/deletes from other Nexus surfaces (1.58.0)
  useVaultRealtime(myId, () => void load());

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const onTime = () => setPlayProg(a.duration ? a.currentTime / a.duration : 0);
    const onEnd = () => {
      setPlaying(null);
      setPlayProg(0);
    };
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("ended", onEnd);
    return () => {
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("ended", onEnd);
    };
  }, [playing?.url]);

  const folders = useMemo(() => [...new Set((files ?? []).map((f) => cleanFolder(f.folder)).filter(Boolean))].sort(), [files]);
  const musicBytes = useMemo(() => (files ?? []).filter(isAudio).reduce((n, f) => n + f.bytes, 0), [files]);
  const musicCount = useMemo(() => (files ?? []).filter(isAudio).length, [files]);
  // Proton-style browser state (1.57.0): list/grid, sidebar sections, stars
  // (the stars key is shared with the Drive app), one ⋯ menu per row. The
  // view itself is the Drive settings' default view (1.58.0).
  const view = settings.defaultView;
  const [section, setSection] = useState<"files" | "recent" | "shared" | "starred">("files");
  const [selectMode, setSelectMode] = useState(false);
  const [menu, setMenu] = useState<{ f: VaultFile; anchor: HTMLElement } | null>(null);
  const [detailsFor, setDetailsFor] = useState<VaultFile | null>(null);
  const [stars, setStars] = useState<Set<string>>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("nexus.drive.stars.v1") ?? "[]") as unknown;
      return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);
    } catch {
      return new Set();
    }
  });
  const toggleStar = (id: string) =>
    setStars((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      try { localStorage.setItem("nexus.drive.stars.v1", JSON.stringify([...n])); } catch { /* ignore */ }
      return n;
    });
  const sharedIds = useMemo(() => new Set(shares.filter((s) => !s.revoked).map((s) => s.file_id)), [shares]);

  const shown = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return (files ?? [])
      .filter((f) => {
        if (section === "recent") return true;
        if (section === "shared") return sharedIds.has(f.id);
        if (section === "starred") return stars.has(f.id);
        return !folder || sameFolder(f.folder, folder);
      })
      .filter((f) => matchFilter(f, filter))
      .filter(
        (f) =>
          !qq ||
          f.name.toLowerCase().includes(qq) ||
          (f.title || "").toLowerCase().includes(qq) ||
          (f.artist || "").toLowerCase().includes(qq) ||
          (f.note || "").toLowerCase().includes(qq) ||
          (f.kind || "").includes(qq) ||
          (f.folder || "").toLowerCase().includes(qq),
      )
      .sort((a, b) => sortFiles(a, b, section === "recent" ? "newest" : sort));
  }, [files, folder, filter, q, sort, section, sharedIds, stars]);

  const ensureQueue = () => {
    if (queueRef.current) return queueRef.current;
    const q = new UploadQueue<VaultFile, { file: File; kind: VaultKind; artist?: string; folderName: string }>({
      concurrency: 3,
      upload: (p, _item, onProgress) =>
        uploadVault(p.file, p.folderName, onProgress, {
          kind: p.kind,
          artist: p.artist,
          title: p.file.name.replace(/\.[^.]+$/, "").slice(0, 200),
        }),
      onChange: (items) => setQItems(items),
      // cancelled mid-flight: the upload still landed — remove the orphan row
      onDiscarded: (_item, result) => void removeVault(result),
    });
    queueRef.current = q;
    return q;
  };

  const add = (list: FileList | File[]) => {
    const batch = [...list];
    if (!batch.length) return;
    // Not browsing a folder → the Drive settings' default upload folder.
    const targetFolder = folder ? cleanFolder(folder) : cleanFolder(settings.defaultFolder);
    // Duplicate names in the destination folder (or earlier in this batch)
    // get a (1) suffix — tracked per folder, since auto-sort can split one
    // batch across Music / Stems / Photos / Media / Docs.
    const takenByFolder = new Map<string, Set<string>>();
    const takenFor = (dest: string) => {
      if (!takenByFolder.has(dest)) takenByFolder.set(dest, new Set((files ?? []).filter((f) => sameFolder(f.folder, dest)).map((f) => f.name)));
      return takenByFolder.get(dest)!;
    };
    const q = ensureQueue();
    const routed = batch.map((f) => {
      const kind = uploadKind === "auto" ? guessVaultKind(f) : uploadKind;
      const folderName = routeUploadFolder({ name: f.name, mime: f.type, kind }, { targetFolder, autoSort: autoSortOn });
      const name = dedupeName(f.name, takenFor(folderName));
      const file = name === f.name ? f : new File([f], name, { type: f.type, lastModified: f.lastModified });
      return { name, size: f.size, folderName, payload: { file, kind, artist: uploadArtist.trim() || undefined, folderName } };
    });
    // Quota pre-check (1.58.0): refuse what cannot fit — counting bytes
    // already queued — instead of letting the upload fail at the end.
    const pendingBytes = q.snapshot().filter((i) => i.state === "queued" || i.state === "uploading").reduce((n, i) => n + i.size, 0);
    const verdicts = planUploads(usage.used, effectiveLimit(usage.limit, usage.unlimited), pendingBytes, routed);
    const entries = routed.filter((_, i) => verdicts[i]?.ok);
    const blockedMsg = blockedSummary(verdicts);
    if (blockedMsg) toast(blockedMsg, "error");
    if (!entries.length) return;
    const added = q.add(entries);
    // remember each item's destination for the queue rows + summary toast
    added.forEach((item, i) => {
      const e = entries[i];
      if (e) destRef.current.set(item.id, e.folderName);
    });
    const startsBusyPeriod = !busyEndRef.current;
    if (startsBusyPeriod) busyEndRef.current = beginUploadBusy();
    q.start();
    if (startsBusyPeriod) watchSettled(q);
  };

  /** Hold the Gentle Updates upload-busy state until the queue drains, then refresh once + one summary toast. */
  const watchSettled = (q: NonNullable<typeof queueRef.current>) => {
    void q.whenSettled().then((s) => {
      busyEndRef.current?.();
      busyEndRef.current = null;
      void load();
      // summary grouped by destination folder: "Uploaded · 3 → Music · 2 → Photos"
      const doneEntries = q.snapshot().filter((i) => i.state === "done").map((i) => ({ folder: destRef.current.get(i.id) ?? "" }));
      const byFolder = doneEntries.length ? folderSummaryText(doneEntries) : "";
      if (s.failed === 0 && s.cancelled === 0) toast(byFolder ? `Uploaded · ${byFolder}` : `${s.done} file${s.done === 1 ? "" : "s"} uploaded to Drive`, "success");
      else toast(`Uploads finished: ${s.done} done${byFolder ? ` (${byFolder})` : ""}${s.failed ? `, ${s.failed} failed` : ""}${s.cancelled ? `, ${s.cancelled} cancelled` : ""}`, s.failed ? "error" : "info");
      // finished rows clear away; failures stay in the panel for retry
      setHiddenQ((prev) => {
        const n = new Set(prev);
        for (const i of q.snapshot()) if (i.state !== "failed") n.add(i.id);
        return n;
      });
    });
  };

  const retryItem = (id: string) => {
    const q = queueRef.current;
    if (!q) return;
    const startsBusyPeriod = !busyEndRef.current;
    if (startsBusyPeriod) busyEndRef.current = beginUploadBusy();
    q.retry(id);
    if (startsBusyPeriod) watchSettled(q);
  };

  const togglePlay = async (f: VaultFile) => {
    if (!isAudio(f)) return;
    if (playing?.id === f.id) {
      audioRef.current?.pause();
      setPlaying(null);
      setPlayProg(0);
      return;
    }
    const url = await vaultUrl(f);
    if (!url) return toast("Couldn't open preview", "error");
    setPlaying({ id: f.id, url });
    setPlayProg(0);
    requestAnimationFrame(() => {
      const a = audioRef.current;
      if (!a) return;
      a.src = url;
      void a.play().catch(() => toast("Playback blocked — try Preview", "error"));
    });
  };

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };

  const selectAllShown = () => {
    if (selected.size === shown.length) setSelected(new Set());
    else setSelected(new Set(shown.map((f) => f.id)));
  };

  const bulkDelete = async () => {
    const list = (files ?? []).filter((f) => selected.has(f.id));
    if (!list.length) return;
    if (settings.confirmDelete && !confirm(`Delete ${list.length} file${list.length > 1 ? "s" : ""} forever? Share links will stop working.`)) return;
    if (playing && selected.has(playing.id)) {
      audioRef.current?.pause();
      setPlaying(null);
    }
    if (await removeVaultMany(list)) {
      for (const f of list) await deleteCoverFor(f.id, coverMap);
      setSelected(new Set());
      void load();
    }
  };

  const bulkMove = async () => {
    const list = (files ?? []).filter((f) => selected.has(f.id));
    if (!list.length) return;
    const n = prompt("Move selected to folder (empty = none)", folder);
    if (n === null) return;
    const dest = n.trim().slice(0, 100);
    for (const f of list) await updateVault(f.id, { folder: dest });
    setSelected(new Set());
    void load();
  };

  // Quota meter (1.58.0): finite quotas read "X of Y used" and the bar
  // counts bytes already sitting in the upload queue.
  const qPendingBytes = qItems.filter((i) => i.state === "queued" || i.state === "uploading").reduce((n, i) => n + i.size, 0);
  const meter = quotaMeter(usage.used, effectiveLimit(usage.limit, usage.unlimited), qPendingBytes);
  const unlimited = meter.unlimited;
  const pct = unlimited ? Math.min(12, usage.used > 0 ? 8 : 0) : Math.min(100, meter.ratio * 100);
  const FILTERS: { id: Filter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "music", label: "Music" },
    { id: "stems", label: "Stems" },
    { id: "media", label: "Media" },
    { id: "docs", label: "Docs" },
  ];

  const sortPlan = useMemo(() => planRootSort(files ?? []), [files]);
  useEffect(() => {
    if (!sortUndo) return;
    const t = setTimeout(() => setSortUndo(null), 30_000);
    return () => clearTimeout(t);
  }, [sortUndo]);

  const applySort = async (moves: SortMove[]) => {
    const doneMoves: SortMove[] = [];
    for (const m of moves) if (await updateVault(m.id, { folder: m.to })) doneMoves.push(m);
    setSortOpen(false);
    if (doneMoves.length) {
      setSortUndo({ moves: doneMoves, at: Date.now() });
      toast(`Sorted ${doneMoves.length} file${doneMoves.length === 1 ? "" : "s"} into folders`, "success");
    } else toast("Couldn't move those files", "error");
    void load();
  };
  const undoSort = async () => {
    if (!sortUndo) return;
    for (const m of sortUndo.moves) await updateVault(m.id, { folder: m.from });
    setSortUndo(null);
    toast("Sort undone — files are back at the Drive root", "success");
    void load();
  };

  const deleteOne = async (f: VaultFile) => {
    if (settings.confirmDelete && !confirm(`Delete “${displayName(f)}” forever? Its share links stop working.`)) return;
    if (await removeVault(f)) {
      await deleteCoverFor(f.id, coverMap);
      if (playing?.id === f.id) {
        audioRef.current?.pause();
        setPlaying(null);
      }
      void load();
    }
  };

  /** Images the cover editor can pick from — Photos folder first. */
  const coverImages = useMemo(() => {
    const imgs = (files ?? []).filter(isImage);
    return [...imgs.filter((x) => sameFolder(x.folder, "Photos")), ...imgs.filter((x) => !sameFolder(x.folder, "Photos"))];
  }, [files]);

  /** Every row action lives in this one ⋯ menu (1.57.0). */
  const menuItems = (f: VaultFile): DriveMenuItem[] => {
    const items: DriveMenuItem[] = [];
    if (/^(audio|video|image)\/|pdf/.test(f.mime ?? "") || isAudio(f))
      items.push({
        icon: <Eye className="size-4" />,
        label: "Preview",
        onClick: async () => {
          const url = await vaultUrl(f);
          if (url) setPreview({ f, url });
        },
      });
    if (isAudio(f))
      items.push({ icon: playing?.id === f.id ? <Pause className="size-4" /> : <Play className="size-4" />, label: playing?.id === f.id ? "Pause" : "Play", onClick: () => void togglePlay(f) });
    items.push({ icon: <Info className="size-4" />, label: "Details", onClick: () => setDetailsFor(f) });
    items.push({
      icon: <Download className="size-4" />,
      label: "Download",
      onClick: () => void downloadVaultFile(f),
    });
    items.push({ icon: <Link2 className="size-4" />, label: "Share link…", onClick: () => setShareFor(f) });
    items.push({ icon: <Pencil className="size-4" />, label: "Edit details", onClick: () => setEditFor(f) });
    items.push({
      icon: <FolderOpen className="size-4" />,
      label: "Move to folder…",
      onClick: async () => {
        const n = prompt("Folder (empty = none)", f.folder);
        if (n !== null && (await updateVault(f.id, { folder: n.trim().slice(0, 100) }))) void load();
      },
    });
    items.push({ icon: <Star className={cn("size-4", stars.has(f.id) && "fill-current text-amber-300")} />, label: stars.has(f.id) ? "Unstar" : "Star", onClick: () => toggleStar(f.id) });
    if (isAudio(f)) items.push({ icon: <ImagePlus className="size-4" />, label: coverMap.has(f.id) ? "Cover art…" : "Add cover art…", onClick: () => setDetailsFor(f) });
    items.push({ icon: <Trash2 className="size-4" />, label: "Delete", danger: true, onClick: () => void deleteOne(f) });
    return items;
  };

  const visibleQ = qItems.filter((i) => !hiddenQ.has(i.id));
  const qDone = qItems.filter((i) => i.state === "done").length;
  const qActive = qItems.some((i) => i.state === "queued" || i.state === "uploading");
  // Drive theme (1.58.0): scoped to this subtree; glow calms with Data
  // Saver or reduced motion.
  const calm = driveCalm({
    dataSaver: effectiveDataSaver(dataSaverChoice, connectionHints()),
    reduceMotion: typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
  });

  return (
    <div
      className="drive-scope relative space-y-4"
      data-drive-theme={driveThemeAttr(settings.theme)}
      data-drive-calm={calm ? "1" : undefined}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDrag(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        if (e.dataTransfer.files?.length) add(e.dataTransfer.files);
      }}
    >
      <audio ref={audioRef} preload="none" className="hidden" />

      {menu && <DriveMenu anchor={menu.anchor} items={menuItems(menu.f)} onClose={() => setMenu(null)} />}
      {settingsOpen && <DriveSettingsPanel folders={folders} founder={rank >= 5} onClose={() => setSettingsOpen(false)} />}

      {drag && (
        <div className="pointer-events-none absolute inset-0 z-30 grid place-items-center rounded-2xl border-2 border-dashed border-accent bg-accent/10 text-sm font-bold text-accent">
          Drop to upload{folder ? ` into “${folder}”` : autoSortOn ? " — auto-sorted by type" : ""}
        </div>
      )}

      <div className="flex items-start gap-5">
        {/* ------------------------------------------------ sidebar (desktop) */}
        <aside className="sticky top-4 hidden w-60 shrink-0 space-y-5 lg:block">
          <nav className="space-y-0.5" aria-label="Drive sections">
            {(
              [
                ["files", FolderOpen, "My files", (files ?? []).length],
                ["recent", Clock, "Recent", null],
                ["shared", Link2, "Shared", sharedIds.size],
                ["starred", Star, "Starred", stars.size],
              ] as const
            ).map(([id, Icon, label, count]) => (
              <button
                key={id}
                onClick={() => setSection(id)}
                className={cn("flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold", section === id ? "bg-accent/15 text-txt" : "text-sub hover:bg-hover hover:text-txt")}
                aria-pressed={section === id}
              >
                <Icon className="size-4 shrink-0" />
                <span className="min-w-0 flex-1 text-left">{label}</span>
                {count !== null && <span className="text-xs text-faint">{count}</span>}
              </button>
            ))}
          </nav>
          <div>
            <div className="mb-1 px-3 text-[11px] font-bold tracking-wide text-faint uppercase">Folders</div>
            <nav className="max-h-64 space-y-0.5 overflow-y-auto" aria-label="Folder tree">
              <button
                onClick={() => {
                  setSection("files");
                  setFolder("");
                }}
                className={cn("flex w-full items-center gap-2 rounded-xl px-3 py-1.5 text-sm", section === "files" && !folder ? "bg-hover font-semibold text-txt" : "text-sub hover:bg-hover hover:text-txt")}
              >
                <Folder className="size-4 shrink-0 text-amber-300" /> Drive
              </button>
              {folders.map((fd) => (
                <button
                  key={fd}
                  onClick={() => {
                    setSection("files");
                    setFolder(fd);
                  }}
                  className={cn("flex w-full items-center gap-2 rounded-xl py-1.5 pr-3 text-sm", section === "files" && sameFolder(folder, fd) ? "bg-hover font-semibold text-txt" : "text-sub hover:bg-hover hover:text-txt")}
                  style={{ paddingLeft: `${12 + (breadcrumbs(fd).length - 1) * 14}px` }}
                >
                  <Folder className="size-4 shrink-0 text-amber-300" />
                  <span className="min-w-0 flex-1 truncate text-left">{breadcrumbs(fd)[breadcrumbs(fd).length - 1]?.name ?? fd}</span>
                  <span className="text-xs text-faint">{(files ?? []).filter((x) => sameFolder(x.folder, fd)).length}</span>
                </button>
              ))}
              {!folders.length && <p className="px-3 py-1 text-xs text-faint">No folders yet — files organise themselves with Auto-sort.</p>}
            </nav>
          </div>
          <div className="rounded-2xl border border-line/60 p-3">
            <div className="flex items-center gap-2 text-xs font-bold">
              <Lock className="size-3.5 text-accent" /> Storage
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className={cn("h-full rounded-full", pct > 90 ? "bg-[#ff6b6b]" : "bg-accent")} style={{ width: `${unlimited ? Math.min(12, usage.used > 0 ? 8 : 0) : pct}%` }} />
            </div>
            <p className="mt-2 text-xs text-sub">
              {meter.label} · {usage.files} files
            </p>
            {!unlimited && tier < 4 && (
              <button onClick={() => openModal("premium", needPlan(tier + 1).id)} className="mt-1 text-xs font-semibold text-accent underline">
                Get more space
              </button>
            )}
          </div>
        </aside>

        {/* ------------------------------------------------ main column */}
        <div className="min-w-0 flex-1 space-y-4">
          {/* top bar: breadcrumb + view + sort */}
          <div className="flex flex-wrap items-center gap-2">
            <nav className="flex min-w-0 flex-1 flex-wrap items-center gap-1 text-[15px]" aria-label="Breadcrumb">
              <button type="button" onClick={() => { setSection("files"); setFolder(""); }} className={cn("rounded-lg px-2 py-1 font-bold hover:bg-hover", section === "files" && !folder && "text-accent")}>
                Drive
              </button>
              {section === "files" &&
                breadcrumbs(folder).map((crumb) => (
                  <span key={crumb.path} className="inline-flex items-center gap-1">
                    <ChevronRight className="size-4 text-faint" />
                    <button type="button" onClick={() => setFolder(crumb.path)} className={cn("rounded-lg px-2 py-1 font-semibold hover:bg-hover", crumb.path === folder && "text-accent")}>
                      {crumb.name}
                    </button>
                  </span>
                ))}
              {section !== "files" && (
                <span className="inline-flex items-center gap-1">
                  <ChevronRight className="size-4 text-faint" />
                  <span className="px-1 font-semibold text-accent capitalize">{section}</span>
                </span>
              )}
              {section === "files" && folder && <span className="text-xs text-faint">· {fmtBytes(folderBytes(files ?? [], folder))}</span>}
            </nav>
            <div className="flex items-center rounded-full bg-hover p-0.5" role="group" aria-label="View">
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
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort" className="rounded-full border border-line bg-side px-3 py-2 text-sm outline-none">
              <option value="newest">Newest</option>
              <option value="name">Name</option>
              <option value="size">Size</option>
              <option value="duration">Duration</option>
              <option value="kind">Kind</option>
            </select>
            <a href="/drive/app" className="rounded-full border border-line bg-side px-3 py-2 text-sm font-semibold text-sub hover:text-txt" title="Open the standalone Nexus Drive app">
              Open Drive app
            </a>
            <button onClick={() => setSettingsOpen(true)} aria-label="Drive settings" title="Drive settings" className="grid size-9 place-items-center rounded-full border border-line bg-side text-sub hover:text-txt">
              <Settings2 className="size-4" />
            </button>
          </div>

          {/* slim identity line */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-sub">
            <span className="inline-flex items-center gap-1.5 font-semibold text-txt">
              <Lock className="size-3.5 text-accent" /> Nexus Drive
            </span>
            <span>
              {meter.label} · {usage.files} files
              {musicCount > 0 && <> · {musicCount} audio · {fmtBytes(musicBytes)}</>}
            </span>
            {!unlimited && tier < 4 && (
              <button onClick={() => openModal("premium", needPlan(tier + 1).id)} className="font-semibold text-accent underline lg:hidden">
                Get more space
              </button>
            )}
          </div>

          {playing && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-accent/40 bg-accent/10 px-4 py-3">
              <button
                onClick={() => {
                  audioRef.current?.pause();
                  setPlaying(null);
                  setPlayProg(0);
                }}
                className="grid size-10 place-items-center rounded-full bg-accent text-white"
                aria-label="Pause"
              >
                <Pause className="size-4" />
              </button>
              {(() => {
                const pf = (files ?? []).find((x) => x.id === playing.id);
                return pf ? <DriveThumb f={pf} cover={coverMap.get(pf.id)} className="size-10 rounded-lg" fallback={<Music2 className="size-4 text-accent" />} /> : null;
              })()}
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold">{displayName((files ?? []).find((x) => x.id === playing.id) ?? ({ name: "Playing…" } as VaultFile))}</div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-black/30">
                  <div className="h-full bg-accent transition-[width] duration-200" style={{ width: `${playProg * 100}%` }} />
                </div>
              </div>
              <Music2 className="size-4 text-accent" />
            </div>
          )}

          {/* toolbar: search + upload */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search title, artist, note, folder…"
              aria-label="Search Drive"
              className="min-w-40 flex-1 rounded-full border border-line bg-transparent px-4 py-2 text-sm outline-none focus:border-accent"
            />
            <select value={folder} onChange={(e) => { setSection("files"); setFolder(e.target.value); }} aria-label="Folder" className="rounded-full border border-line bg-side px-3 py-2 text-sm outline-none lg:hidden">
              <option value="">All folders</option>
              {folders.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
            <input
              ref={pick}
              type="file"
              multiple
              accept="*/*"
              hidden
              onChange={(e) => (e.target.files?.length && add(e.target.files), (e.target.value = ""))}
            />
            <button onClick={() => pick.current?.click()} className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-sm font-bold text-white">
              <Upload className="size-4" /> Upload files
            </button>
            <div className="relative">
              <button onClick={() => setOptsOpen((v) => !v)} className="inline-flex items-center gap-1 rounded-full bg-hover px-3 py-2 text-xs font-semibold hover:bg-active">
                Upload options <ChevronDown className="size-3.5" />
              </button>
              {optsOpen && (
                <div className="absolute top-full right-0 z-20 mt-1.5 w-72 space-y-2 rounded-2xl border border-line bg-side p-3 shadow-2xl sm:left-0 sm:right-auto">
                  <label className="block text-xs text-sub">
                    Upload as
                    <select value={uploadKind} onChange={(e) => setUploadKind(e.target.value as VaultKind | "auto")} className="mt-1 w-full rounded-lg border border-line bg-rail px-2 py-1.5 text-xs text-txt outline-none">
                      <option value="auto">Auto-detect</option>
                      {VAULT_KINDS.map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.emoji} {k.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <input
                    value={uploadArtist}
                    onChange={(e) => setUploadArtist(e.target.value.slice(0, 120))}
                    placeholder="Artist credit (optional)"
                    className="w-full rounded-lg border border-line bg-transparent px-3 py-1.5 text-xs outline-none focus:border-accent"
                  />
                  <label className="flex items-start gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={autoSort}
                      disabled={uploadKind !== "auto"}
                      onChange={(e) => setDriveSettings({ autoSort: e.target.checked })}
                      className="mt-0.5 size-4 shrink-0"
                    />
                    <span>
                      <span className="font-semibold">Auto-sort into folders</span>
                      <span className="block text-[11px] text-faint">
                        {uploadKind === "auto"
                          ? "Files added at the Drive root are filed by type: audio → Music, stems → Stems, images → Photos, video → Media, docs → Docs. A folder you're browsing in always wins."
                          : "Works with “Upload as: Auto-detect”."}
                      </span>
                    </span>
                  </label>
                  <p className="text-[11px] text-faint">Applies to the next files you add.</p>
                </div>
              )}
            </div>
            <button
              onClick={() => {
                const n = cleanFolder(window.prompt("New folder name") || "");
                if (n) {
                  setSection("files");
                  setFolder(n);
                }
              }}
              className="flex items-center gap-1 rounded-full bg-hover px-3 py-2 text-sm font-semibold hover:bg-active"
            >
              <FolderOpen className="size-4" /> New folder
            </button>
          </div>
          <p className="-mt-2 text-xs text-sub">or drop files anywhere on this page{folder && section === "files" ? ` — into “${folder}”` : autoSortOn ? " — auto-sorted by type" : ""} · any format · private share links</p>

          {visibleQ.length > 0 && (
            <div className="space-y-1.5 rounded-2xl border border-line/70 p-3">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <span>
                  {qActive ? `Uploading… ${qDone}/${qItems.length} done` : `${qDone}/${qItems.length} uploaded`}
                </span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/30">
                  <div className="h-full bg-accent transition-all" style={{ width: `${Math.round((queueRef.current?.overallProgress() ?? 0) * 100)}%` }} />
                </div>
                <span className="text-sub">{Math.round((queueRef.current?.overallProgress() ?? 0) * 100)}%</span>
              </div>
              {visibleQ.map((item) => (
                <div key={item.id} className="flex items-center gap-2 text-xs">
                  <span className="min-w-0 flex-1 truncate">
                    {item.name}
                    {destRef.current.has(item.id) && <span className="text-sub"> → {destRef.current.get(item.id) || "Drive root"}</span>}
                  </span>
                  {item.state === "uploading" && (
                    <div className="h-1.5 w-28 shrink-0 overflow-hidden rounded-full bg-black/30">
                      <div className="h-full bg-accent transition-all" style={{ width: `${item.progress * 100}%` }} />
                    </div>
                  )}
                  <span className={cn("shrink-0 font-semibold", item.state === "failed" ? "text-dnd" : "text-sub")}>
                    {item.state === "queued" && "Queued"}
                    {item.state === "uploading" && `${Math.round(item.progress * 100)}%`}
                    {item.state === "done" && "Done"}
                    {item.state === "cancelled" && "Cancelled"}
                    {item.state === "failed" && (item.error ? `Failed — ${item.error}` : "Failed")}
                  </span>
                  {(item.state === "queued" || item.state === "uploading") && (
                    <button onClick={() => queueRef.current?.cancel(item.id)} className="grid size-6 shrink-0 place-items-center rounded-full text-sub hover:bg-hover hover:text-txt" aria-label={`Cancel ${item.name}`}>
                      <X className="size-3.5" />
                    </button>
                  )}
                  {item.state === "failed" && (
                    <button onClick={() => retryItem(item.id)} className="grid size-6 shrink-0 place-items-center rounded-full text-sub hover:bg-hover hover:text-txt" aria-label={`Retry ${item.name}`}>
                      <RotateCcw className="size-3.5" />
                    </button>
                  )}
                  {(item.state === "done" || item.state === "cancelled" || item.state === "failed") && (
                    <button
                      onClick={() => setHiddenQ((s) => new Set(s).add(item.id))}
                      className="grid size-6 shrink-0 place-items-center rounded-full text-sub hover:bg-hover hover:text-txt"
                      aria-label={`Dismiss ${item.name}`}
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* filter chips + select toggle + sort-existing */}
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                className={cn("rounded-full px-3 py-1.5 text-xs font-bold transition", filter === f.id ? "bg-accent text-white" : "bg-hover text-sub hover:bg-active hover:text-txt")}
              >
                {f.label}
              </button>
            ))}
            {sortPlan.length > 0 && section === "files" && (
              <button
                onClick={() => setSortOpen(true)}
                className="flex items-center gap-1 rounded-full bg-hover px-3 py-1.5 text-xs font-semibold hover:bg-active"
                title="File the loose files at the Drive root into Music / Stems / Photos / Media / Docs by type"
              >
                🗂️ Sort {sortPlan.length} root file{sortPlan.length === 1 ? "" : "s"}
              </button>
            )}
            {shown.length > 0 && (
              <button
                onClick={() => {
                  if (selectMode) setSelected(new Set());
                  setSelectMode((v) => !v);
                }}
                className={cn("ml-auto flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold", selectMode ? "bg-accent text-white" : "text-sub hover:bg-hover hover:text-txt")}
                aria-pressed={selectMode}
              >
                {selectMode ? <CheckSquare className="size-3.5" /> : <Square className="size-3.5" />}
                {selected.size ? `${selected.size} selected` : "Select"}
              </button>
            )}
            {selectMode && shown.length > 0 && (
              <button onClick={selectAllShown} className="rounded-full px-3 py-1.5 text-xs font-semibold text-sub hover:bg-hover hover:text-txt">
                {selected.size === shown.length ? "Clear all" : "Select all"}
              </button>
            )}
          </div>

          {selected.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line/70 bg-hover/40 px-3 py-2 text-sm">
              <span className="font-semibold">{selected.size} selected</span>
              <button onClick={() => void bulkMove()} className="rounded-full bg-side px-3 py-1.5 text-xs font-bold hover:bg-active">
                Move to folder
              </button>
              <button onClick={() => void bulkDelete()} className="rounded-full bg-dnd/15 px-3 py-1.5 text-xs font-bold text-dnd">
                Delete
              </button>
              <button onClick={() => setSelected(new Set())} className="ml-auto text-xs text-sub hover:text-txt">
                Clear
              </button>
            </div>
          )}

          {files === null ? (
            <p className="text-sm text-sub">Loading…</p>
          ) : shown.length === 0 ? (
            <p className="py-10 text-center text-sm text-sub">{files.length ? "Nothing matches." : "Your vault is empty — upload your first master or stem."}</p>
          ) : view === "list" ? (
            <div className="divide-y divide-line/50">
              {/* table header (desktop) */}
              <div className="hidden items-center gap-3 px-3 py-1.5 text-[11px] font-bold tracking-wide text-faint uppercase sm:flex">
                <span className="w-7 shrink-0" />
                <span className="min-w-0 flex-1">Name</span>
                <span className="hidden w-24 shrink-0 text-right md:block">Size</span>
                <span className="hidden w-28 shrink-0 text-right lg:block">Modified</span>
                <span className="w-9 shrink-0" />
              </div>
              {shown.map((f) => {
                const live = shares.filter((s) => s.file_id === f.id && !s.revoked);
                const on = playing?.id === f.id;
                const km = kindMeta(f.kind);
                const cover = coverMap.get(f.id);
                return (
                  <div key={f.id} className={cn("group flex items-center gap-3 px-3 py-2.5 hover:bg-white/[.02]", selected.has(f.id) && "bg-accent/5")}>
                    <span className={cn("w-7 shrink-0", !selectMode && !selected.has(f.id) && "sm:opacity-0 sm:group-hover:opacity-100")}>
                      <button
                        onClick={() => toggleSelect(f.id)}
                        className={cn("grid size-6 place-items-center rounded-md border", selected.has(f.id) ? "border-accent bg-accent text-white" : "border-line text-sub")}
                        aria-label={selected.has(f.id) ? `Deselect ${displayName(f)}` : `Select ${displayName(f)}`}
                      >
                        {selected.has(f.id) ? <CheckSquare className="size-3.5" /> : <Square className="size-3.5" />}
                      </button>
                    </span>
                    {isAudio(f) ? (
                      <span className="relative shrink-0">
                        <DriveThumb f={f} cover={cover} className="size-11 rounded-xl text-xl" fallback={<span className="text-xl">🎵</span>} />
                        <button
                          onClick={() => void togglePlay(f)}
                          className={cn("absolute inset-0 grid place-items-center rounded-xl text-white transition", on ? "bg-accent/70" : "bg-black/35 opacity-0 group-hover:opacity-100 max-lg:opacity-100")}
                          aria-label={on ? `Pause ${displayName(f)}` : `Play ${displayName(f)}`}
                        >
                          {on ? <Pause className="size-4" /> : <Play className="size-4 ml-0.5" />}
                        </button>
                      </span>
                    ) : (
                      <button onClick={() => setDetailsFor(f)} className="shrink-0" aria-label={`Details for ${displayName(f)}`}>
                        <DriveThumb f={f} cover={cover} className="size-11 rounded-xl text-xl" fallback={<span className="text-xl">{icon(f)}</span>} />
                      </button>
                    )}
                    <div className="min-w-0 flex-1">
                      <button onClick={() => setDetailsFor(f)} className="block max-w-full text-left" title={displayName(f)}>
                        <span className="block text-sm font-semibold break-words [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden">{displayName(f)}</span>
                      </button>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-sub">
                        <span className="rounded-full bg-hover px-1.5 py-px text-[10px] font-bold tracking-wide uppercase">
                          {km.emoji} {km.label}
                        </span>
                        {f.artist && <span className="text-txt/80">{f.artist}</span>}
                        {f.duration_ms ? <span>{fmtDuration(f.duration_ms)}</span> : null}
                        <span className="sm:hidden">{fmtBytes(f.bytes)}</span>
                        <span className="sm:hidden">{new Date(f.created_at).toLocaleDateString([], { dateStyle: "medium" })}</span>
                        {f.folder && section === "files" && !sameFolder(f.folder, folder) && <span>📁 {f.folder}</span>}
                        {f.note && <span className="max-w-56 truncate">{f.note}</span>}
                        {live.length > 0 && (
                          <span className="font-semibold text-accent">
                            🔗 {live.length} link{live.length > 1 ? "s" : ""}
                          </span>
                        )}
                        {stars.has(f.id) && <Star className="size-3 fill-current text-amber-300" />}
                      </div>
                      {on && (
                        <div className="mt-1.5 h-1 max-w-xs overflow-hidden rounded-full bg-black/30">
                          <div className="h-full bg-accent transition-[width] duration-200" style={{ width: `${playProg * 100}%` }} />
                        </div>
                      )}
                    </div>
                    <span className="hidden w-24 shrink-0 text-right text-xs text-sub tabular-nums md:block">{fmtBytes(f.bytes)}</span>
                    <span className="hidden w-28 shrink-0 text-right text-xs text-sub lg:block">{new Date(f.created_at).toLocaleDateString([], { dateStyle: "medium" })}</span>
                    <span className="w-9 shrink-0">
                      <button
                        onClick={(e) => setMenu(menu?.f.id === f.id ? null : { f, anchor: e.currentTarget })}
                        className="grid size-9 place-items-center rounded-full text-sub hover:bg-hover hover:text-txt"
                        aria-label={`Actions for ${displayName(f)}`}
                        aria-expanded={menu?.f.id === f.id}
                        aria-haspopup="menu"
                      >
                        <MoreVertical className="size-4.5" />
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {shown.map((f) => {
                const live = shares.filter((s) => s.file_id === f.id && !s.revoked);
                const on = playing?.id === f.id;
                const cover = coverMap.get(f.id);
                return (
                  <div key={f.id} className={cn("group relative overflow-hidden rounded-2xl border border-line/60 hover:bg-white/[.02]", selected.has(f.id) && "ring-2 ring-accent")}>
                    <button onClick={() => setDetailsFor(f)} className="block w-full text-left" title={displayName(f)}>
                      <DriveThumb f={f} cover={cover} className="aspect-[4/3] w-full rounded-none text-5xl" fallback={<span className="text-5xl">{icon(f)}</span>} />
                      <span className="block px-3 pt-2.5">
                        <span className="block text-sm font-semibold break-words [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden">{displayName(f)}</span>
                        <span className="mt-1 block pb-3 text-xs text-sub">
                          {fmtBytes(f.bytes)} · {new Date(f.created_at).toLocaleDateString([], { dateStyle: "medium" })}
                          {f.duration_ms ? ` · ${fmtDuration(f.duration_ms)}` : ""}
                          {live.length > 0 ? " · 🔗 shared" : ""}
                        </span>
                      </span>
                    </button>
                    {isAudio(f) && (
                      <button
                        onClick={() => void togglePlay(f)}
                        className={cn("absolute top-2 left-2 grid size-9 place-items-center rounded-full text-white", on ? "bg-accent" : "bg-black/50 opacity-0 group-hover:opacity-100 max-lg:opacity-100")}
                        aria-label={on ? `Pause ${displayName(f)}` : `Play ${displayName(f)}`}
                      >
                        {on ? <Pause className="size-4" /> : <Play className="size-4 ml-0.5" />}
                      </button>
                    )}
                    {(selectMode || selected.has(f.id)) && (
                      <button
                        onClick={() => toggleSelect(f.id)}
                        className={cn("absolute top-2 right-12 grid size-7 place-items-center rounded-md border bg-chat/80", selected.has(f.id) ? "border-accent bg-accent text-white" : "border-line text-sub")}
                        aria-label={selected.has(f.id) ? `Deselect ${displayName(f)}` : `Select ${displayName(f)}`}
                      >
                        {selected.has(f.id) ? <CheckSquare className="size-3.5" /> : <Square className="size-3.5" />}
                      </button>
                    )}
                    <span className="absolute top-1.5 right-1.5">
                      <button
                        onClick={(e) => setMenu(menu?.f.id === f.id ? null : { f, anchor: e.currentTarget })}
                        className="grid size-9 place-items-center rounded-full bg-black/40 text-white hover:bg-black/60"
                        aria-label={`Actions for ${displayName(f)}`}
                        aria-expanded={menu?.f.id === f.id}
                        aria-haspopup="menu"
                      >
                        <MoreVertical className="size-4.5" />
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {detailsFor && (
        <DriveDetailsSheet
          f={detailsFor}
          cover={coverMap.get(detailsFor.id)}
          sharedLabel={shares.filter((s) => s.file_id === detailsFor.id && !s.revoked).length ? `${shares.filter((s) => s.file_id === detailsFor.id && !s.revoked).length} active link(s)` : "Private — no links"}
          onClose={() => setDetailsFor(null)}
        >
          <div className="mt-5 flex flex-wrap gap-2">
            <button
              onClick={() => void downloadVaultFile(detailsFor)}
              className="rounded-full bg-accent px-4 py-2 text-xs font-bold text-white"
            >
              Download
            </button>
            <button onClick={() => { setDetailsFor(null); setShareFor(detailsFor); }} className="rounded-full bg-hover px-4 py-2 text-xs font-bold hover:bg-active">
              Share link…
            </button>
            <button onClick={() => { setDetailsFor(null); setEditFor(detailsFor); }} className="rounded-full bg-hover px-4 py-2 text-xs font-bold hover:bg-active">
              Edit details
            </button>
            <button onClick={() => { setDetailsFor(null); void deleteOne(detailsFor); }} className="rounded-full bg-dnd/15 px-4 py-2 text-xs font-bold text-dnd">
              Delete
            </button>
          </div>
          {isAudio(detailsFor) && (
            <CoverEditor
              f={detailsFor}
              cover={coverMap.get(detailsFor.id)}
              images={coverImages}
              onChanged={() => void load()}
            />
          )}
        </DriveDetailsSheet>
      )}

      {sortUndo && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line/70 bg-hover/40 px-3 py-2 text-sm">
          <span>
            Sorted {sortUndo.moves.length} file{sortUndo.moves.length === 1 ? "" : "s"}: {folderSummaryText(sortUndo.moves.map((m) => ({ folder: m.to })))}
          </span>
          <button onClick={() => void undoSort()} className="rounded-full bg-side px-3 py-1.5 text-xs font-bold hover:bg-active">
            Undo
          </button>
          <button onClick={() => setSortUndo(null)} className="ml-auto text-xs text-sub hover:text-txt">
            Dismiss
          </button>
        </div>
      )}

      {sortOpen && <SortDialog moves={sortPlan} onClose={() => setSortOpen(false)} onApply={(moves) => void applySort(moves)} />}

      {editFor && (
        <EditDialog
          f={editFor}
          onClose={() => setEditFor(null)}
          onSaved={() => {
            setEditFor(null);
            void load();
          }}
        />
      )}
      {shareFor && <ShareDialog f={shareFor} shares={shares.filter((s) => s.file_id === shareFor.id)} onClose={() => setShareFor(null)} onChange={load} />}
      {preview && (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-black/85 p-4" onClick={() => setPreview(null)}>
          <div className="w-full max-w-3xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center gap-2 text-white">
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{displayName(preview.f)}</div>
                {(preview.f.artist || preview.f.duration_ms) && (
                  <div className="truncate text-xs text-white/70">
                    {[preview.f.artist, preview.f.duration_ms ? fmtDuration(preview.f.duration_ms) : "", kindMeta(preview.f.kind).label].filter(Boolean).join(" · ")}
                  </div>
                )}
              </div>
              <button onClick={() => void downloadVaultFile(preview.f)} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-2 text-sm font-semibold" aria-label={`Download ${displayName(preview.f)}`}>
                <Download className="size-4" /> Download
              </button>
              <button onClick={() => setPreview(null)} className="grid size-9 place-items-center rounded-full bg-white/10" aria-label="Close">
                <X className="size-5" />
              </button>
            </div>
            {preview.f.mime?.startsWith("audio/") || isAudio(preview.f) ? (
              <VaultAudioPreview
                url={preview.url}
                title={displayName(preview.f)}
                artist={preview.f.artist}
                art={<DriveThumb f={preview.f} cover={coverMap.get(preview.f.id)} className="size-16 rounded-2xl text-3xl" fallback={<span className="text-3xl">🎵</span>} />}
              />
            ) : preview.f.mime?.startsWith("video/") ? (
              <video src={preview.url} controls autoPlay className="max-h-[75dvh] w-full rounded-xl bg-black" />
            ) : preview.f.mime?.startsWith("image/") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview.url} alt="" className="max-h-[80dvh] w-full rounded-xl object-contain" />
            ) : (
              <iframe src={preview.url} title={preview.f.name} className="h-[80dvh] w-full rounded-xl bg-white" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** "Sort existing files" (1.56.0): propose metadata-only moves for the
 *  loose files at the Drive root, grouped by destination folder. */
function SortDialog({ moves, onClose, onApply }: { moves: SortMove[]; onClose: () => void; onApply: (moves: SortMove[]) => void }) {
  const [busy, setBusy] = useState(false);
  const groups = useMemo(() => {
    const map = new Map<string, SortMove[]>();
    for (const m of moves) map.set(m.to, [...(map.get(m.to) ?? []), m]);
    return [...map.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [moves]);
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/70 p-4" onClick={onClose}>
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl bg-chat p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <h3 className="min-w-0 flex-1 text-lg font-bold">Sort root files by type</h3>
          <button onClick={onClose} className="grid size-8 place-items-center rounded-full hover:bg-hover" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        <p className="mt-1 text-sm text-sub">
          {moves.length} file{moves.length === 1 ? "" : "s"} at the Drive root can be filed automatically. Only the folder label changes — no file is
          re-uploaded or renamed, and you can undo right after.
        </p>
        <div className="mt-4 space-y-3">
          {groups.map(([folder, list]) => (
            <div key={folder}>
              <div className="text-xs font-bold tracking-wide text-sub uppercase">
                → {folder} · {list.length}
              </div>
              <ul className="mt-1 space-y-0.5 text-sm">
                {list.slice(0, 8).map((m) => (
                  <li key={m.id} className="truncate text-sub">{m.name}</li>
                ))}
                {list.length > 8 && <li className="text-xs text-faint">…and {list.length - 8} more</li>}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-5 flex gap-2">
          <button onClick={onClose} className="flex-1 rounded-full bg-hover py-2.5 font-bold hover:bg-active">
            Cancel
          </button>
          <button
            disabled={busy || !moves.length}
            onClick={() => {
              setBusy(true);
              onApply(moves);
            }}
            className="flex-1 rounded-full bg-accent py-2.5 font-bold text-white disabled:opacity-50"
          >
            {busy ? "Sorting…" : `Sort ${moves.length} file${moves.length === 1 ? "" : "s"}`}
          </button>
        </div>
      </div>
    </div>
  );
}

function VaultAudioPreview({ url, title, artist, art }: { url: string; title: string; artist?: string | null; art?: React.ReactNode }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [rate, setRate] = useState(1);
  const [loop, setLoop] = useState(false);

  useEffect(() => {
    const a = ref.current;
    if (!a) return;
    a.playbackRate = rate;
    a.loop = loop;
  }, [rate, loop]);

  function skip(sec: number) {
    const a = ref.current;
    if (!a) return;
    a.currentTime = Math.max(0, Math.min((a.duration || 0) - 0.05, a.currentTime + sec));
  }

  return (
    <div className="rounded-2xl bg-white/5 p-5">
      <div className="mb-4 flex items-center gap-3">
        {art ?? <div className="grid size-16 place-items-center rounded-2xl bg-gradient-to-br from-[#5865f2] to-[#eb459e] text-3xl">🎵</div>}
        <div className="min-w-0">
          <div className="truncate text-lg font-bold text-white">{title}</div>
          <div className="text-sm text-white/70">{artist || "Unknown artist"}</div>
        </div>
      </div>
      <audio ref={ref} src={url} controls autoPlay className="w-full" />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => skip(-10)} className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/15">
          −10s
        </button>
        <button type="button" onClick={() => skip(10)} className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/15">
          +10s
        </button>
        <button
          type="button"
          onClick={() => setLoop((v) => !v)}
          className={cn("rounded-full px-3 py-1.5 text-xs font-bold", loop ? "bg-accent text-white" : "bg-white/10 text-white hover:bg-white/15")}
        >
          Loop {loop ? "on" : "off"}
        </button>
        {[0.75, 1, 1.25, 1.5].map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRate(r)}
            className={cn("rounded-full px-3 py-1.5 text-xs font-bold tabular-nums", rate === r ? "bg-accent text-white" : "bg-white/10 text-white hover:bg-white/15")}
          >
            {r}×
          </button>
        ))}
      </div>
    </div>
  );
}

function EditDialog({ f, onClose, onSaved }: { f: VaultFile; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(f.title || f.name.replace(/\.[^.]+$/, ""));
  const [artist, setArtist] = useState(f.artist || "");
  const [name, setName] = useState(f.name);
  const [kind, setKind] = useState<VaultKind>((f.kind as VaultKind) || guessVaultKind(new File([], f.name, { type: f.mime || "" })));
  const [note, setNote] = useState(f.note || "");
  const [folder, setFolder] = useState(f.folder || "");
  const [busy, setBusy] = useState(false);

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/70 p-4" onClick={onClose}>
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl bg-chat p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <h3 className="min-w-0 flex-1 truncate text-lg font-bold">File details</h3>
          <button onClick={onClose} className="grid size-8 place-items-center rounded-full hover:bg-hover" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        <div className="mt-4 space-y-3 text-sm">
          <label className="block">
            <span className="mb-1 block text-xs text-sub">Display title</span>
            <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 200))} className="w-full rounded-lg border border-line bg-transparent px-3 py-2 outline-none focus:border-accent" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-sub">Artist</span>
            <input value={artist} onChange={(e) => setArtist(e.target.value.slice(0, 120))} className="w-full rounded-lg border border-line bg-transparent px-3 py-2 outline-none focus:border-accent" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-sub">File name</span>
            <input value={name} onChange={(e) => setName(e.target.value.slice(0, 300))} className="w-full rounded-lg border border-line bg-transparent px-3 py-2 outline-none focus:border-accent" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-sub">Kind</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as VaultKind)} className="w-full rounded-lg border border-line bg-side px-3 py-2 outline-none">
              {VAULT_KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.emoji} {k.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-sub">Folder</span>
            <input value={folder} onChange={(e) => setFolder(e.target.value.slice(0, 100))} placeholder="e.g. Album / Singles / Stems" className="w-full rounded-lg border border-line bg-transparent px-3 py-2 outline-none focus:border-accent" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-sub">Notes / ISRC / credits</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 500))} rows={3} placeholder="ISRC, mix version, collaborator notes…" className="w-full resize-none rounded-lg border border-line bg-transparent px-3 py-2 outline-none focus:border-accent" />
          </label>
          {(f.duration_ms || f.bytes) && (
            <div className="text-xs text-sub">
              {f.duration_ms ? `Duration ${fmtDuration(f.duration_ms)} · ` : ""}
              {fmtBytes(f.bytes)} · {f.mime || "unknown type"}
            </div>
          )}
          <button
            disabled={busy || !name.trim()}
            onClick={async () => {
              setBusy(true);
              const ok = await updateVault(f.id, {
                name: name.trim().slice(0, 300),
                title: title.trim().slice(0, 200) || null,
                artist: artist.trim().slice(0, 120) || null,
                kind,
                folder: folder.trim().slice(0, 100),
                note: note.trim().slice(0, 500) || null,
              });
              setBusy(false);
              if (ok) {
                toast("Saved", "success");
                onSaved();
              }
            }}
            className="w-full rounded-full bg-accent py-2.5 font-bold text-white disabled:opacity-50"
          >
            {busy ? "Saving…" : "Save details"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ShareDialog({ f, shares, onClose, onChange }: { f: VaultFile; shares: VaultShare[]; onClose: () => void; onChange: () => void }) {
  const [exp, setExp] = useState<number | null>(168);
  const [max, setMax] = useState("");
  const [pw, setPw] = useState("");
  const [dl, setDl] = useState(true);
  const [bg, setBg] = useState<ShareBg | null>(null);
  const [bgFrom, setBgFrom] = useState("#2a1b4a");
  const [bgTo, setBgTo] = useState("#0b0b0f");
  const [bgUrl, setBgUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const copy = (t: string) => void navigator.clipboard.writeText(t).then(() => toast("Link copied", "success"));
  const now = Date.now();
  const audio = isAudio(f);
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/70 p-4" onClick={onClose}>
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl bg-chat p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-lg font-bold">Share “{displayName(f)}”</h3>
            <p className="text-xs text-sub">
              {kindMeta(f.kind).label}
              {f.artist ? ` · ${f.artist}` : ""}
              {f.duration_ms ? ` · ${fmtDuration(f.duration_ms)}` : ""}
              {audio ? " · streamable preview" : ""}
            </p>
          </div>
          <button onClick={onClose} className="grid size-8 place-items-center rounded-full hover:bg-hover" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        <div className="mt-4 space-y-3 text-sm">
          <div>
            <div className="mb-1 text-xs text-sub">Link expires after</div>
            <div className="flex flex-wrap gap-1.5">
              {EXPIRY.map(([l, h]) => (
                <button key={l} onClick={() => setExp(h)} className={cn("rounded-full px-3 py-1.5 font-semibold", exp === h ? "bg-accent text-white" : "bg-hover hover:bg-active")}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs text-sub">Max downloads (empty = unlimited)</span>
              <input value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, "").slice(0, 5))} inputMode="numeric" className="w-full rounded-lg border border-line bg-transparent px-3 py-2 outline-none focus:border-accent" />
              <button type="button" onClick={() => setMax("1")} className={cn("mt-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold", max === "1" ? "bg-accent text-white" : "bg-hover hover:bg-active")}>
                One-time link — dies after the first download
              </button>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-sub">Password (optional)</span>
              <input value={pw} onChange={(e) => setPw(e.target.value)} type="password" autoComplete="new-password" className="w-full rounded-lg border border-line bg-transparent px-3 py-2 outline-none focus:border-accent" />
            </label>
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={!dl} onChange={(e) => setDl(!e.target.checked)} className="size-4" />
            View only — people can {audio ? "stream" : "open"} it but not download
          </label>
          <div>
            <div className="mb-1 text-xs text-sub">Page background — what people see behind the file</div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button onClick={() => setBg(null)} className={cn("rounded-full px-3 py-1.5 font-semibold", bg === null ? "bg-accent text-white" : "bg-hover hover:bg-active")}>
                Default
              </button>
              {SHARE_BG_PRESETS.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setBg(p.bg)}
                  className={cn("rounded-full px-3 py-1.5 font-semibold text-white ring-2", bg?.type === "gradient" && p.bg.type === "gradient" && bg.from === p.bg.from && bg.to === p.bg.to ? "ring-white" : "ring-transparent")}
                  style={{ background: shareBgCss(p.bg) }}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs text-sub">
                From
                <input type="color" value={isHexColor(bgFrom) ? bgFrom : "#2a1b4a"} onChange={(e) => { setBgFrom(e.target.value); setBg({ type: "gradient", from: e.target.value, to: isHexColor(bgTo) ? bgTo : "#0b0b0f", angle: 160 }); }} className="h-8 w-10 cursor-pointer rounded bg-transparent" aria-label="Gradient start colour" />
              </label>
              <label className="flex items-center gap-1.5 text-xs text-sub">
                To
                <input type="color" value={isHexColor(bgTo) ? bgTo : "#0b0b0f"} onChange={(e) => { setBgTo(e.target.value); setBg({ type: "gradient", from: isHexColor(bgFrom) ? bgFrom : "#2a1b4a", to: e.target.value, angle: 160 }); }} className="h-8 w-10 cursor-pointer rounded bg-transparent" aria-label="Gradient end colour" />
              </label>
              <input
                value={bgUrl}
                onChange={(e) => {
                  setBgUrl(e.target.value);
                  if (isShareImageUrl(e.target.value.trim())) setBg({ type: "image", url: e.target.value.trim() });
                }}
                placeholder="…or an https:// image URL"
                inputMode="url"
                autoCapitalize="none"
                className="min-w-44 flex-1 rounded-lg border border-line bg-transparent px-3 py-2 text-xs outline-none focus:border-accent"
                aria-label="Background image URL"
              />
            </div>
            {bgUrl.trim() && !isShareImageUrl(bgUrl.trim()) && <p className="mt-1 text-xs text-dnd">Background images need a clean https:// link.</p>}
            {bg && (
              <div className="mt-2 h-14 rounded-xl ring-1 ring-line" style={{ background: shareBgCss(bg) }} aria-label="Background preview" />
            )}
          </div>
          <p className="rounded-xl bg-amber-400/10 px-3 py-2 text-xs text-amber-100">
            Anyone with this link can open the file until it expires or you turn it off — no Nexus account needed. The 7-day expiry is preselected; pick “Never” only if you really mean it.
          </p>
          <button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const s = await createShare(f.id, { expiresInHours: exp, maxDownloads: max ? Number(max) : null, password: pw, download: dl, bg });
                const url = shareLink(s);
                setCreated(url);
                copy(url);
                setPw("");
                onChange();
              } catch (e) {
                toast((e as Error).message, "error");
              }
              setBusy(false);
            }}
            className="w-full rounded-full bg-accent py-2.5 font-bold text-white disabled:opacity-50"
          >
            {busy ? "Creating…" : "Create link & copy"}
          </button>
          {created && (
            <div className="rounded-xl border border-accent/50 bg-accent/10 p-3">
              <div className="mb-1 text-xs font-bold text-sub uppercase">Your new link — copy it now</div>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate text-xs select-all">{created}</code>
                <button onClick={() => copy(created)} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent px-3 py-1.5 text-xs font-bold text-white">
                  <Copy className="size-3.5" /> Copy
                </button>
              </div>
              <p className="mt-1 text-[11px] text-sub">It&apos;s already on your clipboard. You can always find, copy or turn off this link later under “Links for this file”.</p>
            </div>
          )}
        </div>

        {shares.length > 0 && (
          <div className="mt-5">
            <div className="mb-2 text-xs font-bold text-sub uppercase">Links for this file</div>
            <div className="space-y-2">
              {shares.map((s) => {
                const dead = s.revoked || (s.expires_at && new Date(s.expires_at).getTime() < now) || (s.max_downloads != null && s.downloads >= s.max_downloads);
                return (
                  <div key={s.id} className={cn("rounded-xl border border-line/70 p-2.5 text-xs", dead && "opacity-50")}>
                    <div className="flex items-center gap-2">
                      <code className="min-w-0 flex-1 truncate">/s/{s.token}</code>
                      {!dead && (
                        <>
                          <button onClick={() => copy(shareLink(s))} className="grid size-7 place-items-center rounded-full bg-hover hover:bg-active" aria-label="Copy link">
                            <Copy className="size-3.5" />
                          </button>
                          <button onClick={async () => (await revokeShare(s.id)) && onChange()} className="rounded-full bg-dnd/15 px-2.5 py-1 font-semibold text-dnd">
                            Turn off
                          </button>
                        </>
                      )}
                    </div>
                    <div className="mt-1 text-sub">
                      {s.revoked ? "Turned off" : s.expires_at ? `Expires ${new Date(s.expires_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : "Never expires"}
                      {" · "}
                      {s.views} views · {s.downloads}
                      {s.max_downloads ? `/${s.max_downloads}` : ""} downloads{s.pass_hash ? " · 🔑 password" : ""}{s.bg ? " · 🎨 background" : ""}
                      {!s.allow_download ? " · view only" : ""}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
