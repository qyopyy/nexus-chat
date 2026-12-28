"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Archive,
  BarChart3,
  Briefcase,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  CloudDownload,
  CloudOff,
  Download,
  FileAudio,
  FileText,
  FileVideo,
  Folder,
  FolderInput,
  FolderPlus,
  FolderSync,
  HardDrive,
  History,
  Image as ImageIcon,
  ImagePlus,
  Info,
  Keyboard,
  LayoutGrid,
  Link2,
  List as ListIcon,
  Lock,
  Mail,
  MoreVertical,
  Music2,
  Palette,
  Pin,
  Star,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  SlidersVertical,
  Share2,
  Tag,
  Trash2,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { CoverEditor, DriveDetailsSheet, DriveMenu, DriveThumb, type DriveMenuItem } from "@/components/drive/DrivePieces";
import EmptyState from "@/components/ui/EmptyState";
import DriveSettingsPanel from "@/components/drive/DriveSettingsPanel";
import { ActivityTab, BulkBar, InsightsTab, MoveSheet, SharesTab, ShortcutsSheet, TrashTab, VaultSheet, moveFolderSubtree } from "@/components/drive/DriveRound2";
import { DATE_BUCKETS, DRIVE_SORTS, SIZE_BUCKETS, groupByFolder, parseRecentSearches, pushRecentSearch, searchDriveFiles, sortDriveFiles, offlineCapNote, type DateBucket, type DriveSortKey, type KindFilter, type SearchFilters, type SizeBucket } from "@/lib/driveRound2";

const RECENT_SEARCH_KEY = "nexus.drive.recentSearches.v1";
const loadRecents = (): string[] => {
  try {
    return parseRecentSearches(localStorage.getItem(RECENT_SEARCH_KEY));
  } catch {
    return [];
  }
};
const saveRecents = (list: string[]) => {
  try {
    localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
};
import { driveLink, studioOpens } from "@/lib/dawDriveRules";
import { recordLocalActivity } from "@/lib/driveActivity";
import { buildCoverMap, isHiddenDriveFile } from "@/lib/driveCovers";
import { deleteCoverFor } from "@/lib/driveCoverActions";
import { getDriveSettings, setDriveSettings, useDriveSettings } from "@/lib/driveSettingsStore";
import { driveCalm, driveThemeAttr } from "@/lib/driveSettings";
import { blockedSummary, effectiveLimit, planUploads, quotaMeter } from "@/lib/driveQuota";
import { useVaultRealtime } from "@/lib/driveRealtime";
import { roleRank } from "@/lib/theme";
import { effectiveDataSaver, connectionHints } from "@/lib/dataSaver";
import { useAppearance } from "@/store/appearance";
import { toast, useApp } from "@/store/app";
import { cn } from "@/lib/utils";
import { createShare, fmtBytes, fmtDuration, listShares, listVault, removeVault, setVaultTrashed, shareLink, trashSupported, updateVault, uploadVault, vaultUrl, VAULT_UNLIMITED_BYTES, vaultUsageFull, type VaultFile, type VaultShare } from "@/lib/protect";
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
import {
  BulkRenameSheet, CsvSheet, FileDetailsExtras, FolderShareSheet, FolderStyleSheet, FolderTreeNav,
  HomeShelves, ImageEditorSheet, LyricsEditSheet, MetadataEditSheet, MoreTab, OrganizeRulesSheet,
  RequestFilesSheet, SmartChips, TemplatesSheet, TextEditSheet, VersionsPanel, ZipSheet,
  extractAudioToDrive, makeWatermarkedCopy,
} from "@/components/drive/DriveMega";
import {
  folderGradient, isVersionFile, loadFolderStyles, loadOrganizeRules, loadPins, organizeFolderFor,
  savePins, smartCollectionFiles, togglePin as togglePinInList, versionsOf, versionsToPrune,
  versionFolderFor, type FolderStyle, type SmartId,
} from "@/lib/driveMega";
import { DriveLabTab, TagEditor } from "@/components/drive/DriveTrio";
import {
  applySmartQuery, buildStoredZip, filesWithTag, loadDriveTrioSettings, loadFileTags, loadPinnedSearches,
  loadRecentOpens, loadSeenMap, loadTransferLog, markFolderSeen, parseSmartQuery, pushRecentOpen,
  pushTransferLog, saveFileTags, savePinnedSearches, saveRecentOpens, saveSeenMap, saveTransferLog,
  shareLinksText, smartQueryActive, tagCounts, toggleFileTag, togglePinnedSearch, unseenCounts, zipNameFor,
  type FileTags,
} from "@/lib/driveTrio";
import { lockVault, vaultUnlocked } from "@/lib/driveVaultKey";

const input = "w-full rounded-xl bg-menu px-3 py-2.5 text-sm outline-none ring-1 ring-black/20 placeholder:text-sub focus:ring-accent";
const btn = "rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-50";
const primary = `${btn} bg-accent text-white`;
const quiet = `${btn} bg-hover`;

type Tab = "files" | "transfers" | "offline" | "stream" | "sync" | "activity" | "shares" | "insights" | "trash" | "more" | "lab";
type Sort = DriveSortKey;
/** Vibely filter pills (1.68.0): the DriveFilter kinds plus two global views. */
type Pill = DriveFilter | "folders" | "shared" | "docs";

/** Everything a Vibely folder card needs, computed over the folder's subtree. */
type FolderInfo = { name: string; path: string; count: number; bytes: number; durationMs: number; coverFile: VaultFile | null; audios: VaultFile[]; style?: FolderStyle };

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

// ------------------------------------------------------------------ Vibely folder card
/**
 * A folder as a big rounded cover card (1.68.0): cover art from inside the
 * folder, bold name, item count + size, a ⋯ menu, and — for folders holding
 * audio — the violet play button overlaid on the cover's bottom-right,
 * which plays the folder's tracks through the Drive player.
 */
function FolderCard({ info, coverSidecar, onOpen, onPlay, onMenu, dropActive, onDragOver, onDragLeave, onDrop, unseen }: { info: FolderInfo; coverSidecar?: VaultFile | null; onOpen: () => void; onPlay: () => void; onMenu: (anchor: HTMLElement) => void; dropActive?: boolean; onDragOver?: () => void; onDragLeave?: () => void; onDrop?: (fileId: string) => void; unseen?: number }) {
  const cover = info.coverFile;
  const FolderGlyph =
    info.style?.icon === "music" ? Music2
    : info.style?.icon === "image" ? ImageIcon
    : info.style?.icon === "video" ? FileVideo
    : info.style?.icon === "doc" ? FileText
    : info.style?.icon === "star" ? Star
    : info.style?.icon === "briefcase" ? Briefcase
    : info.style?.icon === "archive" ? Archive
    : Folder;
  const gradient = (
    <span className="grid size-full place-items-center" style={{ background: folderGradient(info.style) }}>
      <FolderGlyph className="size-12 text-white/70" />
    </span>
  );
  return (
    <div
      className={cn("relative overflow-hidden rounded-3xl bg-panel", dropActive && "ring-2 ring-accent")}
      data-testid="folder-row"
      onDragOver={(e) => {
        if (!onDrop || !e.dataTransfer.types.includes("text/nexus-drive-file")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        onDragOver?.();
      }}
      onDragLeave={onDragLeave}
      onDrop={(e) => {
        if (!onDrop) return;
        const id = e.dataTransfer.getData("text/nexus-drive-file");
        if (!id) return;
        e.preventDefault();
        onDrop(id);
      }}
    >
      <span className="relative block aspect-[4/3] w-full cursor-pointer" onClick={onOpen} role="button" tabIndex={0} aria-label={`Open folder ${info.name}`} onKeyDown={(e) => e.key === "Enter" && onOpen()}>
        {cover ? (
          <DriveThumb f={cover} cover={coverSidecar} className="absolute inset-0 size-full rounded-none" fallback={gradient} />
        ) : (
          gradient
        )}
        <span className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/45 to-transparent" aria-hidden />
        {info.audios.length > 0 && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onPlay();
            }}
            className="absolute right-2.5 bottom-2.5 grid size-10 place-items-center rounded-full bg-accent text-white shadow-xl transition-transform hover:scale-105"
            aria-label={`Play ${info.name}`}
          >
            <Play className="ml-0.5 size-4 fill-current" />
          </button>
        )}
      </span>
      <button
        onClick={(e) => onMenu(e.currentTarget)}
        className="absolute top-2 right-2 z-10 grid size-9 place-items-center rounded-full bg-black/45 text-white hover:bg-black/65"
        aria-label={`Actions for folder ${info.name}`}
        aria-haspopup="menu"
      >
        <MoreVertical className="size-4" />
      </button>
      {!!unseen && (
        <span className="absolute top-2 left-2 z-10 rounded-full bg-accent px-2 py-0.5 text-[11px] font-black text-white shadow" aria-label={`${unseen} new files`}>
          {unseen} new
        </span>
      )}
      <button onClick={onOpen} className="block w-full px-3.5 pt-2.5 pb-3.5 text-left" aria-label={`Open folder ${info.name}`}>
        <b className="block truncate text-[15px] font-bold">{info.name}</b>
        <span className="mt-0.5 block text-xs text-sub">
          {info.count} item{info.count === 1 ? "" : "s"} · {fmtBytes(info.bytes)}
        </span>
      </button>
    </div>
  );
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
  // Sort (1.69.0): widened to the full sort set and persisted in the Drive settings store.
  const [sort, setSortState] = useState<Sort>(() => getDriveSettings().sort as Sort);
  const setSort = (s: Sort) => {
    setSortState(s);
    setDriveSettings({ sort: s });
  };
  const [pill, setPill] = useState<Pill>("all");
  /** The DriveFilter the file matcher sees; docs/folders/shared are handled in the list memo. */
  const filter: DriveFilter = pill === "audio" || pill === "video" || pill === "image" || pill === "starred" ? pill : "all";
  const [sharedIds, setSharedIds] = useState<ReadonlySet<string>>(new Set());
  const [createOpen, setCreateOpen] = useState(false);
  const [playQueue, setPlayQueue] = useState<VaultFile[]>([]);
  const [stars, setStars] = useState<Set<string>>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("nexus.drive.stars.v1") ?? "[]") as unknown;
      return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);
    } catch {
      return new Set();
    }
  });
  const [made, setMade] = useState<string[]>([]);
  // ---- Drive ×50 (v1.72.0) state ----
  const [folderStyles, setFolderStyles] = useState<Record<string, FolderStyle>>(() => loadFolderStyles());
  const refreshFolderStyles = useCallback(() => setFolderStyles(loadFolderStyles()), []);
  const [smart, setSmart] = useState<SmartId | null>(null);
  const [pins, setPins] = useState<string[]>(() => loadPins());
  const togglePinFile = (f: VaultFile) =>
    setPins((prev) => {
      const next = togglePinInList(prev, f.id);
      savePins(next);
      toast(next.includes(f.id) ? "Pinned to Drive Home" : "Unpinned", "success");
      return next;
    });
  const [styleFor, setStyleFor] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [renameFor, setRenameFor] = useState<VaultFile[] | null>(null);
  const [lyricsFor, setLyricsFor] = useState<VaultFile | null>(null);
  const [metaFor, setMetaFor] = useState<VaultFile | null>(null);
  const [textFor, setTextFor] = useState<VaultFile | null>(null);
  const [csvFor, setCsvFor] = useState<VaultFile | null>(null);
  const [zipFor, setZipFor] = useState<VaultFile | null>(null);
  const [imgEditFor, setImgEditFor] = useState<VaultFile | null>(null);
  const [folderShareFor, setFolderShareFor] = useState<FolderInfo | null>(null);
  const [requestOpen, setRequestOpen] = useState(false);
  // Auto-sort (1.56.0): loose files added at the Drive root are filed by
  // type (Music / Stems / Photos / Media / Docs). Shared with Studio Drive;
  // since 1.58.0 it lives in the Drive settings store.
  const autoSort = settings.autoSort;
  const [sortUndo, setSortUndo] = useState<SortMove[] | null>(null);
  const [play, setPlay] = useState<PlayItem | null>(null);
  const [shareFor, setShareFor] = useState<VaultFile | null>(null);
  const [shares, setShares] = useState<VaultShare[]>([]);
  const [allShares, setAllShares] = useState<VaultShare[]>([]);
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
    // Private Vault blobs (1.69.0) live in the hidden ".vault" folder — kept
    // out of the normal lists, surfaced only inside the Vault sheet.
    setVaultRows(f.filter((x) => cleanFolder(x.folder) === ".vault"));
    // Archived versions (v1.72.0) live under ".versions/<fileId>" — hidden
    // from lists, surfaced only in a file's Versions panel.
    setVersionRows(f.filter((x) => isVersionFile(x)));
    setFiles(f.filter((x) => !isHiddenDriveFile(x)));
    setUsage(u);
  }, []);
  useEffect(() => {
    if (userId) void load();
  }, [userId, load, landed]);
  /** Files with a live share link — feeds the "Shared" pill. */
  const loadSharedIds = useCallback(async () => {
    const sh = await listShares();
    setSharedIds(new Set(sh.filter((x) => !x.revoked).map((x) => x.file_id)));
    setAllShares(sh);
  }, []);
  useEffect(() => {
    if (userId) void loadSharedIds();
  }, [userId, loadSharedIds, landed]);
  // live updates: changes from other Nexus surfaces (1.58.0)
  useVaultRealtime(userId, () => void load());
  useEffect(() => guardUnload(), []);

  // Duplicate warning (v1.66.0): a file with the same name AND size already
  // in the target folder pauses the batch until you choose.
  const [dupPrompt, setDupPrompt] = useState<{ list: { file: File; folder: string }[]; dups: { name: string; key: string; existing: VaultFile }[] } | null>(null);

  // ---- round 2 (1.69.0): search facets + recents, bulk select, move, vault ----
  const [facets, setFacets] = useState<SearchFilters>({ kind: "any", size: "any", date: "any" });
  const [recents, setRecents] = useState<string[]>(() => loadRecents());
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [moveTarget, setMoveTarget] = useState<{ files: VaultFile[] } | { folderPath: string } | null>(null);
  const [vaultRows, setVaultRows] = useState<VaultFile[]>([]);
  const [versionRows, setVersionRows] = useState<VaultFile[]>([]);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [bulkLinks, setBulkLinks] = useState<string[] | null>(null);
  const [bulkLinkItems, setBulkLinkItems] = useState<{ name: string; url: string }[] | null>(null);
  // ---- trio (1.84.0): file tags, smart query, recents, folder seen, lab ----
  const [fileTags, setFileTags] = useState<FileTags>(() => loadFileTags());
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [tagFor, setTagFor] = useState<VaultFile | null>(null);
  const [seenMap, setSeenMap] = useState(() => loadSeenMap());
  const [recentOpens, setRecentOpens] = useState(() => loadRecentOpens());
  const saveTags = (next: FileTags) => {
    saveFileTags(next);
    setFileTags(next);
  };
  const logTransfer = (name: string, bytes: number, kind: "upload" | "download", ok: boolean) =>
    saveTransferLog(pushTransferLog(loadTransferLog(), { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name, bytes, kind, at: Date.now(), ok }));
  // Transfer history: watch the upload queue for finished/failed items.
  useEffect(() => {
    const seen = new Set<string>();
    return useDrive.subscribe((s) => {
      for (const t of s.items) {
        if ((t.state === "done" || t.state === "error") && !seen.has(t.key)) {
          seen.add(t.key);
          logTransfer(t.name, t.size, "upload", t.state === "done");
        }
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Lock-on-hide: re-lock the Private Vault when the tab goes hidden (opt-in).
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "hidden" && loadDriveTrioSettings().lockOnHide && vaultUnlocked()) lockVault();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
  // Opening a folder marks its current contents as seen (unseen badges).
  useEffect(() => {
    setSeenMap((prev) => {
      const next = markFolderSeen(prev, path);
      saveSeenMap(next);
      return next;
    });
  }, [path]);
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null);
  const [trashOk, setTrashOk] = useState(false);
  useEffect(() => {
    void trashSupported().then(setTrashOk);
  }, []);
  const toggleSelect = (f: VaultFile) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(f.id)) next.delete(f.id);
      else next.add(f.id);
      return next;
    });
  const commitSearch = () => {
    const v = q.trim();
    if (v.length < 2) return;
    setRecents((prev) => {
      const next = pushRecentSearch(prev, v);
      saveRecents(next);
      return next;
    });
  };
  const exitSelect = () => {
    setSelectMode(false);
    setSelected(new Set());
  };

  const upload = (list: { file: File; folder: string }[], dupMode: "ask" | "keep" | "replace" | "skip" = "ask") => {
    // Resolve destinations first so duplicates can be detected honestly.
    // Custom organize rules (v1.72.0) run ahead of auto-sort for uploads
    // aimed at the root; uploads aimed at a specific folder stay put.
    const orgRules = loadOrganizeRules();
    const routed = list.map(({ file, folder }) => {
      const routedDest = routeUploadFolder({ name: file.name, mime: file.type }, { targetFolder: folder || settings.defaultFolder, autoSort });
      const dest = cleanFolder(folder) === "" ? (organizeFolderFor(file.name, orgRules) ?? routedDest) : routedDest;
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
      // Replace archives the old copy as a restorable version first (v1.72.0).
      void Promise.all(dups.map((d) => archiveVersionOf(d.existing, versionRows))).then(() => void load());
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

  /** Archive a file's current bytes as a restorable version, then remove the original (v1.72.0). */
  const archiveVersionOf = async (existing: VaultFile, all: VaultFile[]) => {
    try {
      const url = await vaultUrl(existing);
      if (url) {
        const blob = await (await fetch(url)).blob();
        for (const old of versionsToPrune(versionsOf(all, existing.id))) await removeVault(old);
        const stamp = new Date().toISOString().replace(/[:.]/g, "-");
        await uploadVault(new File([blob], `${stamp} — ${existing.name}`, { type: existing.mime || "application/octet-stream" }), versionFolderFor(existing.id));
      }
    } catch {
      /* archiving is best-effort; the replace still proceeds */
    }
    await removeVault(existing);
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

  /** Desktop drag-and-drop (1.69.0): drop a file row onto a folder card to move it. */
  const dropFileInto = async (fileId: string, folderPath: string) => {
    setDragOverFolder(null);
    const f = (files ?? []).find((x) => x.id === fileId);
    if (!f || sameFolder(f.folder, folderPath)) return;
    if (await updateVault(f.id, { folder: folderPath })) {
      toast(`Moved to ${folderPath || "Drive"}`, "success");
      void load();
    }
  };

  // ---- round 2 bulk actions + moves + shortcuts ----
  const selectedFiles = useMemo(() => (files ?? []).filter((f) => selected.has(f.id)), [files, selected]);
  const doMoveFiles = async (list: VaultFile[], dest: string) => {
    let moved = 0;
    for (const f of list) if (!sameFolder(f.folder, dest) && (await updateVault(f.id, { folder: dest }))) moved++;
    if (moved) toast(`Moved ${moved} file${moved === 1 ? "" : "s"} to ${dest || "Drive"}`, "success");
    exitSelect();
    void load();
  };
  const doMoveFolder = async (from: string, parent: string) => {
    const dest = joinPath(parent, baseName(from));
    if (dest === from) return;
    const moved = await moveFolderSubtree(files ?? [], from, dest);
    setMade((m) => m.map((p) => (p === from ? dest : p.startsWith(`${from}/`) ? dest + p.slice(from.length) : p)));
    if (path === from || path.startsWith(`${from}/`)) setPath(dest + path.slice(from.length));
    toast(moved ? `Folder moved to ${dest}` : "Folder moved", "success");
    void load();
  };
  // Trio (1.84.0): real ZIP downloads — one stored-method archive built in
  // the browser from the original bytes (no re-encoding), replacing the old
  // one-by-one downloads.
  const downloadZip = async (list: VaultFile[], label: string, nameFor?: (f: VaultFile) => string) => {
    if (!list.length) return;
    if (list.length === 1) {
      const { downloadVaultFile } = await import("@/lib/protect");
      await downloadVaultFile(list[0]);
      logTransfer(list[0].title || list[0].name, list[0].bytes, "download", true);
      return;
    }
    toast(`Building a ZIP of ${list.length} files…`, "info");
    const entries: { name: string; data: Uint8Array }[] = [];
    const usedNames = new Set<string>();
    for (const f of list) {
      try {
        const u = await vaultUrl(f);
        if (!u) continue;
        const r = await fetch(u);
        if (!r.ok) continue;
        let name = nameFor ? nameFor(f) : f.name;
        let n = 2;
        while (usedNames.has(name.toLowerCase())) name = (nameFor ? nameFor(f) : f.name).replace(/(\.[a-z0-9]+)?$/i, ` (${n++})$1`);
        usedNames.add(name.toLowerCase());
        entries.push({ name, data: new Uint8Array(await r.arrayBuffer()) });
      } catch {
        /* skip unreadable files; the toast below reports the count */
      }
    }
    if (!entries.length) return toast("Couldn't read those files to zip them", "error");
    const zip = buildStoredZip(entries);
    const name = zipNameFor(label, entries.length);
    const { saveBlob, saveResultMessage } = await import("@/lib/saveFile");
    const res = await saveBlob(new Blob([zip as BlobPart], { type: "application/zip" }), name);
    toast(saveResultMessage(res), res === "cancelled" ? "info" : "success");
    logTransfer(name, zip.length, "download", res !== "cancelled");
    if (entries.length < list.length) toast(`${list.length - entries.length} file(s) couldn't be read and were left out`, "info");
  };
  const bulkDownload = async () => {
    await downloadZip(selectedFiles, "nexus-drive-selection");
    exitSelect();
  };
  const bulkShare = async () => {
    const links: string[] = [];
    const items: { name: string; url: string }[] = [];
    for (const f of selectedFiles) {
      try {
        const s = await createShare(f.id, { expiresInHours: 168, maxDownloads: null, password: "", download: true });
        links.push(`${f.title || f.name}: ${shareLink(s)}`);
        items.push({ name: f.title || f.name, url: shareLink(s) });
      } catch {
        /* skip the ones that fail; the sheet lists what was created */
      }
    }
    if (links.length) {
      setBulkLinks(links);
      setBulkLinkItems(items);
      void loadSharedIds();
    } else toast("Could not create share links", "error");
    exitSelect();
  };
  const bulkStar = () => {
    for (const f of selectedFiles) if (!stars.has(f.id)) toggleStar(f);
    toast("Starred", "success");
    exitSelect();
  };
  const bulkDelete = async () => {
    const n = selectedFiles.length;
    for (const f of selectedFiles) {
      if (trashOk) await setVaultTrashed(f, true);
      else await doDelete(f);
    }
    if (trashOk) for (const f of selectedFiles) recordLocalActivity("trash", f.title || f.name);
    toast(trashOk ? `${n} file${n === 1 ? "" : "s"} moved to trash` : `${n} file${n === 1 ? "" : "s"} deleted`, "success");
    exitSelect();
    void load();
  };

  /** Round 2 delete: soft-delete to Trash when the trash column is live, else the permanent flow. */
  const doTrashOrDelete = async (f: VaultFile) => {
    if (trashOk && (await setVaultTrashed(f, true))) {
      recordLocalActivity("trash", f.title || f.name);
      toast("Moved to trash — 30 days to restore it", "success");
      void load();
      return;
    }
    await doDelete(f);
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
    // Trio (1.84.0): smart query operators (type:, >100mb, after:, "last week"…)
    // take over the text match when present; the plain text part still applies.
    const sq = parseSmartQuery(q);
    const sqActive = smartQueryActive(sq);
    const s = (sqActive ? sq.text : q).trim().toLowerCase();
    const globalScope = !!q.trim() || pill === "starred" || pill === "shared" || pill === "folders" || !!smart || !!tagFilter;
    let base = globalScope ? (files ?? []).filter((f) => `${f.name} ${f.title ?? ""} ${f.folder}`.toLowerCase().includes(s)) : filesIn(files ?? [], path);
    if (pill === "shared") base = base.filter((f) => sharedIds.has(f.id));
    let matched = base.filter((f) => {
      if (pill === "folders") return false;
      if (pill === "docs") {
        const k = playableKind(f.name, f.mime);
        return k === "pdf" || k === "other";
      }
      return matchDriveFile(f, filter, stars);
    });
    // Search facets (1.69.0): type / size / date narrowing on top of the text match.
    if (s) matched = searchDriveFiles(matched, "", facets);
    if (sqActive) matched = applySmartQuery(matched, sq);
    // Trio: tag filter (device-local tags).
    if (tagFilter) matched = filesWithTag(matched, fileTags, tagFilter);
    // Smart collections (v1.72.0): a global view over the whole Drive.
    if (smart) matched = smartCollectionFiles(matched, smart);
    return sortDriveFiles(matched, sort);
  }, [files, path, q, sort, filter, pill, sharedIds, stars, facets, smart, tagFilter, fileTags]);
  // Desktop keyboard shortcuts (1.69.0): files tab only, never while typing.
  useEffect(() => {
    if (tab !== "files") return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (menu || shareFor || editFor || delFor || detailsFor || moveTarget || vaultOpen || createOpen) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a" && selectMode) {
        e.preventDefault();
        setSelected(new Set(here.map((f) => f.id)));
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/") {
        e.preventDefault();
        document.querySelector<HTMLInputElement>("[data-drive-search]")?.focus();
      } else if (e.key === "u") pick.current?.click();
      else if (e.key === "n") setNewFolder("");
      else if (e.key === "?") setShortcutsOpen(true);
      else if ((e.key === "Delete" || e.key === "Backspace") && selectMode && selected.size) {
        e.preventDefault();
        void bulkDelete();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, selectMode, selected, here, menu, shareFor, editFor, delFor, detailsFor, moveTarget, vaultOpen, createOpen, trashOk, files, stars]);

  const queue = useMemo(() => here.filter((f) => ["audio", "video"].includes(playableKind(f.name, f.mime))), [here]);

  /** Start playing a file (cover resolution shared by every entry point). */
  const startPlay = (f: VaultFile) => {
    setPlay({ kind: "file", f });
    const cover = coverMap.get(f.id);
    if (cover) void import("@/lib/driveCoverActions").then(({ coverUrl }) => coverUrl(cover)).then((u) => setPlayCover(u));
    else setPlayCover(null);
  };
  const openFile = (f: VaultFile) => {
    // a song from 999 Studio has nothing to show here: it opens where it was made
    if (/\.999(studio|backup)$/i.test(f.name)) return window.location.assign(driveLink(f.id));
    // Trio: remember the open for the Jump-back-in shelf (device-local).
    const next = pushRecentOpen(loadRecentOpens(), f.id);
    saveRecentOpens(next);
    setRecentOpens(next);
    setPlayQueue(queue);
    startPlay(f);
  };
  /** Player prev/next: switch inside the queue the user started from. */
  const pickFromPlayer = (f: VaultFile) => startPlay(f);
  /** Play a whole folder's audio (Vibely card play button). */
  const playAudios = (audios: VaultFile[]) => {
    if (!audios.length) return;
    setPlayQueue(audios);
    startPlay(audios[0]!);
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
    // 999 Studio opens its own project files and backups, and any recording as a new song (1.111.0)
    const studio = studioOpens(f.name, f.mime);
    const inStudio: DriveMenuItem = { icon: <SlidersVertical className="size-4" />, label: studio === "audio" ? "Use in 999 Studio" : "Open in 999 Studio", onClick: () => window.location.assign(driveLink(f.id)) };
    const items: DriveMenuItem[] = [
      ...(studio && studio !== "audio" ? [inStudio] : []),
      { icon: <Play className="size-4" />, label: "Open / play", onClick: () => openFile(f) },
      ...(studio === "audio" ? [inStudio] : []),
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
      { icon: <FolderInput className="size-4" />, label: "Move to…", onClick: () => setMoveTarget({ files: [f] }) },
      {
        icon: <Tag className="size-4" />,
        label: (fileTags[f.id]?.length ?? 0) > 0 ? `Tags (${fileTags[f.id].length})…` : "Add tags…",
        onClick: () => setTagFor(f),
      },
    ];
    if (playableKind(f.name, f.mime) === "audio")
      items.push({ icon: <ImagePlus className="size-4" />, label: coverMap.has(f.id) ? "Cover art…" : "Add cover art…", onClick: () => setDetailsFor(f) });
    // ---- Drive ×50 (v1.72.0) menu additions ----
    items.push({
      icon: <Pin className={cn("size-4", pins.includes(f.id) && "fill-current text-accent")} />,
      label: pins.includes(f.id) ? "Unpin from Home" : "Pin to Home",
      onClick: () => togglePinFile(f),
    });
    const kind50 = playableKind(f.name, f.mime);
    if (kind50 === "audio") {
      items.push({ icon: <FileText className="size-4" />, label: "Lyrics editor…", onClick: () => setLyricsFor(f) });
      items.push({ icon: <FileAudio className="size-4" />, label: "Metadata editor…", onClick: () => setMetaFor(f) });
    }
    if (kind50 === "image") {
      items.push({ icon: <ImageIcon className="size-4" />, label: "Edit image / convert…", onClick: () => setImgEditFor(f) });
      items.push({
        icon: <Share2 className="size-4" />,
        label: "Share watermarked copy…",
        onClick: () => {
          toast("Preparing the watermarked copy…", "info");
          void makeWatermarkedCopy(f)
            .then((copy) => {
              void load();
              void openShare(copy);
            })
            .catch((e) => toast((e as Error).message || "Could not make the watermarked copy", "error"));
        },
      });
    }
    if (kind50 === "video")
      items.push({
        icon: <FileAudio className="size-4" />,
        label: "Extract audio to Drive",
        onClick: () => {
          toast("Extracting audio — this can take a moment…", "info");
          void extractAudioToDrive(f)
            .then(() => {
              toast("Audio track saved to Drive", "success");
              void load();
            })
            .catch((e) => toast((e as Error).message || "Could not extract the audio", "error"));
        },
      });
    if (/\.txt$|\.md$/i.test(f.name)) items.push({ icon: <FileText className="size-4" />, label: "Edit text…", onClick: () => setTextFor(f) });
    if (/\.csv$/i.test(f.name)) items.push({ icon: <FileText className="size-4" />, label: "View as table…", onClick: () => setCsvFor(f) });
    if (/\.zip$/i.test(f.name)) items.push({ icon: <Archive className="size-4" />, label: "View contents…", onClick: () => setZipFor(f) });
    items.push({ icon: <Pencil className="size-4" />, label: "Bulk rename…", onClick: () => setRenameFor([f]) });
    items.push({
      icon: <Trash2 className="size-4" />,
      label: trashOk ? "Move to trash" : "Delete",
      danger: true,
      onClick: () => (settings.confirmDelete ? setDelFor(f) : void doTrashOrDelete(f)),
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

  // Vibely folder cards (1.68.0): the cover is the first media inside the
  // folder's whole subtree; stats cover the subtree too.
  const infoFor = useCallback(
    (d: { name: string; path: string; count: number }): FolderInfo => {
      const sub = (files ?? []).filter((f) => {
        const fo = cleanFolder(f.folder);
        return fo === d.path || fo.startsWith(`${d.path}/`);
      });
      const audios = sub.filter((f) => playableKind(f.name, f.mime) === "audio").sort((a, b) => (a.title || a.name).localeCompare(b.title || b.name, undefined, { numeric: true }));
      const style = folderStyles[cleanFolder(d.path)];
      const styledCover = style?.coverFileId ? sub.find((f) => f.id === style.coverFileId) : undefined;
      const coverFile = styledCover ?? sub.find((f) => playableKind(f.name, f.mime) === "image") ?? audios[0] ?? sub[0] ?? null;
      return {
        name: d.name,
        path: d.path,
        count: d.count,
        bytes: sub.reduce((n, f) => n + f.bytes, 0),
        durationMs: sub.reduce((n, f) => n + (f.duration_ms ?? 0), 0),
        coverFile,
        audios,
        style,
      };
    },
    [files, folderStyles],
  );
  const folderInfos = useMemo(() => folders.map(infoFor), [folders, infoFor]);
  const allFolderInfos = useMemo(() => childFolders(files ?? [], "", made).map(infoFor), [files, made, infoFor]);
  /** Every folder path at any depth (made folders + file folder ancestors) — feeds the folder tree (v1.72.0). */
  const allFolderPaths = useMemo(() => {
    const set = new Set<string>(made.map((p) => cleanFolder(p)).filter(Boolean));
    for (const f of files ?? []) {
      let p = cleanFolder(f.folder);
      while (p) {
        set.add(p);
        const i = p.lastIndexOf("/");
        p = i > 0 ? p.slice(0, i) : "";
      }
    }
    return [...set].sort();
  }, [files, made]);
  const visibleFolderInfos = pill === "folders" ? allFolderInfos : folderInfos;
  const showFolders = files !== null && !q.trim() && !smart && (pill === "all" || pill === "folders") && visibleFolderInfos.length > 0;
  const unseenPerFolder = useMemo(() => unseenCounts(files ?? [], seenMap).perFolder, [files, seenMap]);
  const [folderMenu, setFolderMenu] = useState<{ info: FolderInfo; anchor: HTMLElement } | null>(null);
  const folderMenuItems = (info: FolderInfo): DriveMenuItem[] => {
    const items: DriveMenuItem[] = [{ icon: <Folder className="size-4" />, label: "Open", onClick: () => (setPath(info.path), setPill("all")) }];
    if (info.audios.length)
      items.push({ icon: <Play className="size-4" />, label: `Play ${info.audios.length} track${info.audios.length === 1 ? "" : "s"}`, onClick: () => playAudios(info.audios) });
    items.push({
      icon: <Upload className="size-4" />,
      label: "Upload here",
      onClick: () => {
        setPath(info.path);
        setPill("all");
        pick.current?.click();
      },
    });
    items.push({ icon: <FolderInput className="size-4" />, label: "Move folder…", onClick: () => setMoveTarget({ folderPath: info.path }) });
    // ---- Drive ×50 (v1.72.0) folder actions ----
    items.push({ icon: <Palette className="size-4" />, label: "Folder style…", onClick: () => setStyleFor(info.path) });
    items.push({ icon: <Share2 className="size-4" />, label: "Share folder…", onClick: () => setFolderShareFor(info) });
    items.push({
      icon: <Download className="size-4" />,
      label: "Download folder as ZIP",
      onClick: () => {
        const sub = (files ?? []).filter((f) => {
          const fo = cleanFolder(f.folder);
          return fo === info.path || fo.startsWith(`${info.path}/`);
        });
        void downloadZip(sub, info.name || "folder", (f) => {
          const fo = cleanFolder(f.folder);
          const rel = fo === info.path ? "" : fo.startsWith(`${info.path}/`) ? fo.slice(info.path.length + 1) : fo;
          return rel ? `${rel}/${f.name}` : f.name;
        });
      },
    });
    items.push({
      icon: <Pencil className="size-4" />,
      label: "Bulk rename in folder…",
      onClick: () => setRenameFor((files ?? []).filter((f) => cleanFolder(f.folder) === cleanFolder(info.path))),
    });
    return items;
  };
  const currentFolderInfo = useMemo(() => {
    if (!path) return null;
    const count = (files ?? []).filter((f) => {
      const fo = cleanFolder(f.folder);
      return fo === path || fo.startsWith(`${path}/`);
    }).length;
    return infoFor({ name: baseName(path), path, count });
  }, [path, files, infoFor]);

  // Vibely storage card: my own usage split by kind, from the real file list.
  const kindBytes = useMemo(() => {
    const kinds = { audio: 0, image: 0, video: 0, other: 0 };
    for (const f of files ?? []) {
      const k = playableKind(f.name, f.mime);
      if (k === "audio") kinds.audio += f.bytes;
      else if (k === "image") kinds.image += f.bytes;
      else if (k === "video") kinds.video += f.bytes;
      else kinds.other += f.bytes;
    }
    return kinds;
  }, [files]);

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
      <header className={cn("flex shrink-0 items-center gap-2.5 px-3", mobile ? "pt-safe-3 pb-2" : "h-14")}>
        <button onClick={onBack} className="grid size-10 shrink-0 place-items-center rounded-full bg-panel hover:bg-hover" aria-label="Back to apps">
          <ChevronLeft className="size-5" />
        </button>
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-accent text-white shadow-lg" aria-hidden>
          <HardDrive className="size-5" />
        </span>
        <span className="min-w-0 flex-1 truncate text-xl font-extrabold lowercase tracking-tight">
          drive<span className="ml-1.5 align-middle text-[10px] font-bold uppercase tracking-widest text-faint">nexus</span>
        </span>
        <button onClick={() => setSettingsOpen(true)} className="grid size-10 shrink-0 place-items-center rounded-full bg-panel hover:bg-hover" aria-label="Drive settings" title="Drive settings">
          <Settings2 className="size-5" />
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
        {tab === "files" && (
          <div className="rounded-3xl bg-panel p-3.5" data-testid="usage">
            <div className="flex items-baseline gap-2">
              <span className="text-lg font-extrabold tracking-tight">{fmtBytes(usage.used)}</span>
              <span className="text-xs text-sub">used</span>
              <span className="ml-auto text-xs font-bold">{meter.unlimited ? <span className="text-accent">Unlimited storage</span> : <>of {meter.limit != null ? fmtBytes(meter.limit) : "—"}</>}</span>
            </div>
            {(() => {
              const total = kindBytes.audio + kindBytes.image + kindBytes.video + kindBytes.other;
              const segs = [
                { key: "audio", label: "Audio", bytes: kindBytes.audio, color: "#7c5cff" },
                { key: "image", label: "Images", bytes: kindBytes.image, color: "#a78bfa" },
                { key: "video", label: "Video", bytes: kindBytes.video, color: "#5a3ee0" },
                { key: "other", label: "Other", bytes: kindBytes.other, color: "#52525b" },
              ].filter((s) => s.bytes > 0);
              return (
                <>
                  <div className="mt-2.5 flex h-2 gap-0.5 overflow-hidden rounded-full bg-hover" role="img" aria-label={meter.label}>
                    {total > 0 ? (
                      segs.map((s) => <span key={s.key} className="h-full rounded-full" style={{ width: `${Math.max(1.5, (s.bytes / total) * 100)}%`, backgroundColor: s.color }} />)
                    ) : (
                      <span className="h-full rounded-full bg-accent" style={{ width: meter.unlimited ? "2%" : `${Math.min(100, meter.ratio * 100)}%` }} />
                    )}
                  </div>
                  {total > 0 && (
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-sub">
                      {segs.map((s) => (
                        <span key={s.key} className="inline-flex items-center gap-1.5">
                          <span className="size-2 rounded-full" style={{ backgroundColor: s.color }} />
                          {s.label} · {fmtBytes(s.bytes)}
                        </span>
                      ))}
                    </div>
                  )}
                </>
              );
            })()}
            <div className="mt-1.5 text-[11px] text-faint">
              {usage.files} file{usage.files === 1 ? "" : "s"}
              {files ? ` · ${fmtBytes(folderBytes(files, path))} in ${path || "Drive"}` : ""}
            </div>
          </div>
        )}
        <nav className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Drive sections">
          {(
            [
              ["files", "Files"],
              ["transfers", active ? `Transfers (${active})` : "Transfers"],
              ["offline", "Offline"],
              ["activity", "Activity"],
              ["shares", "Shared by me"],
              ["insights", "Insights"],
              ["lab", "Lab"],
              ["more", "More"],
              ["trash", "Trash"],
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

      <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5" data-drive-scroll>
        <div className={cn("mx-auto space-y-3", tab === "files" ? "flex max-w-5xl items-start gap-4 pb-20 max-lg:block" : "max-w-3xl")}>
          {tab === "files" && <FolderTreeNav folders={allFolderPaths} path={path} onGo={(p) => (setPath(p), setPill("all"), setSmart(null))} />}
          <div className={cn(tab === "files" && "min-w-0 flex-1 space-y-3")}>
          {tab === "files" && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[8rem] flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-sub" />
                  <input
                    className={cn(input, "pl-9")}
                    placeholder="Search your Drive"
                    aria-label="Search your Drive"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitSearch();
                    }}
                    onBlur={commitSearch}
                    data-drive-search
                  />
                </div>
                <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort" className="rounded-xl bg-menu px-3 py-2.5 text-sm outline-none">
                  {DRIVE_SORTS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => (selectMode ? exitSelect() : setSelectMode(true))}
                  aria-pressed={selectMode}
                  className={cn("inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-semibold", selectMode ? "bg-accent text-white" : "bg-menu")}
                  title="Select multiple files"
                >
                  <CheckSquare className="size-4" /> Select
                </button>
                <button onClick={() => setShortcutsOpen(true)} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)" className="grid size-10 place-items-center rounded-xl bg-menu">
                  <Keyboard className="size-4" />
                </button>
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

              {(q.trim() || tagCounts(fileTags).length > 0 || tagFilter) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {q.trim() && (
                    <button
                      onClick={() => {
                        const next = togglePinnedSearch(loadPinnedSearches(), q.trim());
                        savePinnedSearches(next);
                        toast(loadPinnedSearches().includes(q.trim()) ? "Search pinned — find it in the Lab tab" : "Search unpinned", "success");
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-menu px-3 py-1.5 text-xs font-bold"
                    >
                      <Pin className="size-3" /> {loadPinnedSearches().includes(q.trim()) ? "Pinned" : "Pin search"}
                    </button>
                  )}
                  {smartQueryActive(parseSmartQuery(q)) && <span className="rounded-full bg-accent/15 px-3 py-1.5 text-xs font-semibold text-accent">Smart search on — try type:audio, &gt;100mb, after:2026-01-01, “last week”</span>}
                  {tagCounts(fileTags).slice(0, 10).map((c) => (
                    <button
                      key={c.tag}
                      onClick={() => setTagFilter((cur) => (cur === c.tag ? null : c.tag))}
                      aria-pressed={tagFilter === c.tag}
                      className={cn("inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold", tagFilter === c.tag ? "bg-accent text-white" : "bg-menu")}
                    >
                      <Tag className="size-3" /> {c.tag} · {c.count}
                    </button>
                  ))}
                  {tagFilter && (
                    <button onClick={() => setTagFilter(null)} className="rounded-full bg-hover px-3 py-1.5 text-xs font-bold">
                      Clear tag ✕
                    </button>
                  )}
                </div>
              )}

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

              {!!q.trim() && (
                <div className="space-y-2" data-testid="search-facets">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        ["any", "Any type"],
                        ["audio", "Audio"],
                        ["image", "Images"],
                        ["video", "Video"],
                        ["pdf", "PDF"],
                        ["other", "Other"],
                      ] as [KindFilter, string][]
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        onClick={() => setFacets((f) => ({ ...f, kind: id }))}
                        aria-pressed={facets.kind === id}
                        className={cn("rounded-full px-3 py-1.5 text-xs font-bold", facets.kind === id ? "bg-accent text-white" : "bg-panel text-sub hover:text-txt")}
                      >
                        {label}
                      </button>
                    ))}
                    <select value={facets.size} onChange={(e) => setFacets((f) => ({ ...f, size: e.target.value as SizeBucket }))} aria-label="Size filter" className="rounded-full bg-panel px-3 py-1.5 text-xs font-bold outline-none">
                      {SIZE_BUCKETS.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.label}
                        </option>
                      ))}
                    </select>
                    <select value={facets.date} onChange={(e) => setFacets((f) => ({ ...f, date: e.target.value as DateBucket }))} aria-label="Date filter" className="rounded-full bg-panel px-3 py-1.5 text-xs font-bold outline-none">
                      {DATE_BUCKETS.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.label}
                        </option>
                      ))}
                    </select>
                    {(facets.kind !== "any" || facets.size !== "any" || facets.date !== "any") && (
                      <button onClick={() => setFacets({ kind: "any", size: "any", date: "any" })} className="text-xs font-bold text-accent">
                        Clear filters
                      </button>
                    )}
                  </div>
                  {recents.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-sub">
                      <History className="size-3.5" /> Recent:
                      {recents.map((r) => (
                        <button key={r} onClick={() => setQ(r)} className="rounded-full bg-panel px-2.5 py-1 font-semibold hover:text-txt">
                          {r}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex gap-1.5 overflow-x-auto pb-0.5" role="tablist" aria-label="Filter files">
                {(
                  [
                    ["all", "All"],
                    ["folders", "Folders"],
                    ["audio", "Audio"],
                    ["image", "Images"],
                    ["video", "Videos"],
                    ["docs", "Documents"],
                    ["shared", "Shared"],
                    ["starred", "Starred"],
                  ] as [Pill, string][]
                ).map(([id, label]) => (
                  <button key={id} role="tab" aria-selected={pill === id} onClick={() => setPill(id)} className={cn("shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors", pill === id ? "bg-accent text-white" : "bg-panel text-sub hover:text-txt")}>
                    {label}
                  </button>
                ))}
              </div>

              <SmartChips
                active={smart}
                onPick={(id) => {
                  setSmart((cur) => (cur === id ? null : id));
                  if (id) setPill("all");
                }}
              />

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

              {path && currentFolderInfo && files !== null && (
                <div className="overflow-hidden rounded-3xl bg-panel" data-testid="folder-header">
                  <div className="relative h-32 sm:h-40">
                    {currentFolderInfo.coverFile ? (
                      <DriveThumb f={currentFolderInfo.coverFile} cover={coverMap.get(currentFolderInfo.coverFile.id)} className="absolute inset-0 size-full rounded-none" fallback={<span className="grid size-full place-items-center bg-gradient-to-br from-[#7c5cff]/50 via-[#2c1a5e]/60 to-black text-5xl">📁</span>} />
                    ) : (
                      <span className="grid size-full place-items-center bg-gradient-to-br from-[#7c5cff]/50 via-[#2c1a5e]/60 to-black text-5xl">📁</span>
                    )}
                    <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" aria-hidden />
                  </div>
                  <div className="p-4">
                    <div className="truncate text-xl font-extrabold tracking-tight">{currentFolderInfo.name}</div>
                    <div className="mt-0.5 text-xs text-sub">
                      {currentFolderInfo.count} item{currentFolderInfo.count === 1 ? "" : "s"} · {fmtBytes(currentFolderInfo.bytes)}
                      {currentFolderInfo.durationMs > 0 ? ` · ${fmtDuration(currentFolderInfo.durationMs)} of media` : ""}
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {currentFolderInfo.audios.length > 0 ? (
                        <button onClick={() => playAudios(currentFolderInfo.audios)} className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-bold text-black">
                          <Play className="size-4 fill-current" /> Play all
                        </button>
                      ) : (
                        <button onClick={() => pick.current?.click()} className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-bold text-black">
                          <Upload className="size-4" /> Upload here
                        </button>
                      )}
                      <button onClick={() => setNewFolder("")} className="inline-flex items-center gap-1.5 rounded-full bg-hover px-4 py-2 text-sm font-bold">
                        <FolderPlus className="size-4" /> New subfolder
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {!path && !q.trim() && pill === "all" && !smart && files !== null && <HomeShelves files={files ?? []} pins={pins} onOpen={openFile} />}

              {!path && !q.trim() && pill === "all" && !smart && files !== null && recentOpens.length > 0 && (
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 px-1 text-sm font-bold">
                    <RefreshCw className="size-4 text-accent" /> Jump back in
                    <span className="text-[11px] font-normal text-sub">recently opened, on this device</span>
                  </div>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {recentOpens
                      .map((r) => (files ?? []).find((f) => f.id === r.id))
                      .filter((f): f is VaultFile => !!f)
                      .slice(0, 8)
                      .map((f) => (
                        <button key={f.id} onClick={() => openFile(f)} className="flex w-44 shrink-0 items-center gap-2 rounded-2xl bg-menu px-3 py-2 text-left">
                          <DriveThumb f={f} cover={coverMap.get(f.id)} fallback={<KindIcon f={f} className="size-5 text-sky-300" />} />
                          <span className="min-w-0">
                            <span className="block truncate text-xs font-bold">{f.title || f.name}</span>
                            <span className="block text-[10px] text-sub">{fmtBytes(f.bytes)}</span>
                          </span>
                        </button>
                      ))}
                  </div>
                </div>
              )}

              {!path && !q.trim() && pill === "all" && files !== null && (
                <>
                  {(files ?? []).some((f) => stars.has(f.id)) && (
                    <div data-testid="starred-section">
                      <div className="mb-1.5 flex items-center gap-1.5 px-1 text-sm font-bold">
                        <Star className="size-4 fill-current text-amber-300" /> Starred
                      </div>
                      <ul className="space-y-1.5">
                        {(files ?? [])
                          .filter((f) => stars.has(f.id))
                          .slice(0, 6)
                          .map((f) => (
                            <li key={f.id} className="relative flex items-center gap-2 rounded-2xl bg-menu px-3 py-2">
                              <button onClick={() => (selectMode ? toggleSelect(f) : openFile(f))} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-label={`Open ${f.title || f.name}`}>
                                <DriveThumb f={f} cover={coverMap.get(f.id)} fallback={<KindIcon f={f} className="size-5 text-sky-300" />} />
                                <span className="min-w-0 flex-1">
                                  <b className="block truncate text-sm">{f.title || f.name}</b>
                                  <span className="text-[11px] text-sub">
                                    {fmtBytes(f.bytes)}
                                    {f.folder ? ` · in ${f.folder}` : ""}
                                  </span>
                                </span>
                              </button>
                              <button onClick={(e) => setMenu(menu?.f.id === f.id ? null : { f, anchor: e.currentTarget })} className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-hover" aria-label={`Actions for ${f.title || f.name}`} aria-expanded={menu?.f.id === f.id} aria-haspopup="menu">
                                <MoreVertical className="size-4" />
                              </button>
                            </li>
                          ))}
                      </ul>
                    </div>
                  )}
                  <button
                    onClick={() => setVaultOpen(true)}
                    className="flex w-full items-center gap-3 rounded-3xl bg-panel p-4 text-left ring-1 ring-violet-400/30"
                    data-testid="vault-card"
                  >
                    <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#7c5cff]/20 text-violet-300">
                      <Lock className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <b className="block text-sm">Private Vault</b>
                      <span className="block text-xs text-sub">End-to-end encrypted on this device — Nexus can&apos;t read these files. {vaultRows.length ? `${vaultRows.length} encrypted file${vaultRows.length === 1 ? "" : "s"}.` : "Set a passphrase to start."}</span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-sub" />
                  </button>
                </>
              )}

              {showFolders && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="folder-grid">
                  {visibleFolderInfos.map((info) => (
                    <FolderCard
                      key={info.path}
                      info={info}
                      unseen={unseenPerFolder[info.path] ?? 0}
                      coverSidecar={info.coverFile ? coverMap.get(info.coverFile.id) : undefined}
                      onOpen={() => (setPath(info.path), setPill("all"))}
                      onPlay={() => playAudios(info.audios)}
                      onMenu={(anchor) => setFolderMenu({ info, anchor })}
                      dropActive={dragOverFolder === info.path}
                      onDragOver={() => setDragOverFolder(info.path)}
                      onDragLeave={() => setDragOverFolder((cur) => (cur === info.path ? null : cur))}
                      onDrop={(fileId) => void dropFileInto(fileId, info.path)}
                    />
                  ))}
                </div>
              )}

              {files === null ? (
                <p className="py-10 text-center text-sm text-sub">Loading…</p>
              ) : q.trim() ? (
                <div className="space-y-4" data-testid="search-groups">
                  {groupByFolder(here).map((g) => (
                    <div key={g.folder || "__root"}>
                      <div className="mb-1.5 flex items-baseline gap-2 px-1">
                        <b className="text-sm">{g.folder || "Drive"}</b>
                        <span className="text-[11px] text-sub">
                          {g.files.length} result{g.files.length === 1 ? "" : "s"}
                        </span>
                      </div>
                      <ul className="space-y-1.5">
                        {g.files.map((f) => (
                          <li key={f.id} className="relative flex items-center gap-2 rounded-2xl bg-menu px-3 py-2">
                            {selectMode && (
                              <input type="checkbox" checked={selected.has(f.id)} onChange={() => toggleSelect(f)} aria-label={`Select ${f.title || f.name}`} className="size-4 shrink-0 accent-[#7c5cff]" />
                            )}
                            <button onClick={() => (selectMode ? toggleSelect(f) : openFile(f))} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-label={`Open ${f.title || f.name}`}>
                              <DriveThumb f={f} cover={coverMap.get(f.id)} fallback={<KindIcon f={f} className="size-5 text-sky-300" />} />
                              <span className="min-w-0 flex-1">
                                <b className="block text-sm break-words [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden">{f.title || f.name}</b>
                                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-sub">
                                  <span>{fmtBytes(f.bytes)}</span>
                                  <span>{new Date(f.created_at).toLocaleDateString([], { dateStyle: "medium" })}</span>
                                  {stars.has(f.id) && <Star className="size-3 fill-current text-amber-300" />}
                                  {isOffline(f.id) && <span className="font-semibold text-emerald-400">Offline</span>}
                                </span>
                              </span>
                            </button>
                            <button onClick={(e) => setMenu(menu?.f.id === f.id ? null : { f, anchor: e.currentTarget })} className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-hover" aria-label={`Actions for ${f.title || f.name}`} aria-expanded={menu?.f.id === f.id} aria-haspopup="menu">
                              <MoreVertical className="size-4" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                  {!here.length && <p className="rounded-3xl bg-panel p-8 text-center text-sm text-sub">Nothing matches that search.</p>}
                </div>
              ) : view === "list" ? (
                <ul className="space-y-1.5" data-testid="file-list">
                  {here.map((f) => (
                    <li
                      key={f.id}
                      className={cn("relative flex items-center gap-2 rounded-2xl bg-menu px-3 py-2", selectMode && selected.has(f.id) && "ring-2 ring-accent")}
                      data-testid="file-row"
                      draggable={!selectMode}
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/nexus-drive-file", f.id);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                    >
                      {selectMode && <input type="checkbox" checked={selected.has(f.id)} onChange={() => toggleSelect(f)} aria-label={`Select ${f.title || f.name}`} className="size-4 shrink-0 accent-[#7c5cff]" />}
                      <button onClick={() => (selectMode ? toggleSelect(f) : openFile(f))} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-label={`Open ${f.title || f.name}`}>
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
                  {!here.length && !showFolders && (
                    <li className="rounded-3xl bg-panel">
                      <EmptyState
                        className="py-8"
                        icon={pill === "folders" ? "📁" : pill === "shared" ? "🔗" : "☁️"}
                        title={q ? "No matches" : pill === "folders" ? "No folders yet" : pill === "shared" ? "Nothing shared yet" : "Nothing here yet"}
                        body={q ? "Nothing matches that search." : pill === "folders" ? "Create one with the + button." : pill === "shared" ? "Open a file's ⋯ menu and choose “Share link…”." : "Tap the + button, or drop files and folders anywhere on this page."}
                      />
                    </li>
                  )}
                </ul>
              ) : (
                <div data-testid="file-grid">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {here.map((f) => (
                      <div
                        key={f.id}
                        className={cn("relative overflow-hidden rounded-3xl bg-panel", selectMode && selected.has(f.id) && "ring-2 ring-accent")}
                        data-testid="file-row"
                        draggable={!selectMode}
                        onDragStart={(e) => {
                          e.dataTransfer.setData("text/nexus-drive-file", f.id);
                          e.dataTransfer.effectAllowed = "move";
                        }}
                      >
                        {selectMode && (
                          <span className="absolute top-1.5 left-1.5 z-10 rounded-full bg-black/55 p-1">
                            <input type="checkbox" checked={selected.has(f.id)} onChange={() => toggleSelect(f)} aria-label={`Select ${f.title || f.name}`} className="block size-4 accent-[#7c5cff]" />
                          </span>
                        )}
                        <button onClick={() => (selectMode ? toggleSelect(f) : openFile(f))} className="block w-full text-left" aria-label={`Open ${f.title || f.name}`}>
                          <DriveThumb f={f} cover={coverMap.get(f.id)} className="aspect-[4/3] w-full rounded-none" fallback={<KindIcon f={f} className="size-10 text-sky-300" />} />
                          <span className="block px-3 pt-2.5 pb-3">
                            <b className="block text-sm break-words [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden">{f.title || f.name}</b>
                            <span className="mt-1 block text-[11px] text-sub">
                              {fmtBytes(f.bytes)} · {new Date(f.created_at).toLocaleDateString([], { dateStyle: "medium" })}
                              {f.duration_ms ? ` · ${fmtDuration(f.duration_ms)}` : ""}
                              {isOffline(f.id) && <span className="font-semibold text-emerald-400"> · Offline</span>}
                              {stars.has(f.id) && <Star className="ml-1 inline size-3 fill-current text-amber-300" />}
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
                  {!here.length && !showFolders && (
                    <div className="rounded-3xl bg-panel">
                      <EmptyState
                        className="py-8"
                        icon={pill === "folders" ? "📁" : pill === "shared" ? "🔗" : "☁️"}
                        title={q ? "No matches" : pill === "folders" ? "No folders yet" : pill === "shared" ? "Nothing shared yet" : "Nothing here yet"}
                        body={q ? "Nothing matches that search." : pill === "folders" ? "Create one with the + button." : pill === "shared" ? "Open a file's ⋯ menu and choose “Share link…”." : "Tap the + button, or drop files and folders anywhere on this page."}
                      />
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {tab === "transfers" && <Transfers />}
          {tab === "offline" && <OfflineTab files={files ?? []} onOpen={openFile} onChange={() => tick((n) => n + 1)} />}
          {tab === "stream" && <StreamTab onPlay={(p) => setPlay(p)} />}
          {tab === "sync" && <SyncTab remote={files ?? []} onUploadFolder={() => pickDir.current?.click()} />}
          {tab === "activity" && <ActivityTab files={files ?? []} />}
          {tab === "shares" && <SharesTab files={files ?? []} onChanged={() => void loadSharedIds()} />}
          {tab === "insights" && <InsightsTab files={files ?? []} onOpen={openFile} onDetails={(f) => setDetailsFor(f)} onDelete={(f) => void doDelete(f)} />}
          {tab === "more" && <MoreTab files={files ?? []} shares={allShares} usedBytes={usage.used} onOpen={openFile} onDelete={(f) => void doDelete(f)} onChanged={() => void load()} />}
          {tab === "lab" && (
            <DriveLabTab
              files={files ?? []}
              usedBytes={usage.used}
              sharesCount={allShares.length}
              onRunSearch={(query) => {
                setQ(query);
                setTab("files");
              }}
              onOpenFile={openFile}
            />
          )}
          {tab === "trash" && <TrashTab onChanged={() => void load()} />}
          </div>
        </div>
      </div>

      {tab === "files" && (
        <>
          <button
            onClick={() => setCreateOpen(true)}
            className="absolute bottom-5 left-5 z-40 grid size-14 place-items-center rounded-full bg-accent text-white shadow-2xl transition-transform hover:scale-105"
            aria-label="Create or upload"
          >
            <Plus className="size-7" />
          </button>
          <button
            onClick={() => setTab("transfers")}
            className="absolute right-5 bottom-5 z-40 grid size-12 place-items-center rounded-full bg-panel text-txt shadow-2xl ring-1 ring-line"
            aria-label={active ? `Transfers, ${active} active` : "Transfers"}
          >
            <RefreshCw className={cn("size-5", active > 0 && "animate-spin")} />
            {active > 0 && <span className="absolute -top-1 -right-1 grid size-5 place-items-center rounded-full bg-accent text-[10px] font-bold text-white">{active}</span>}
          </button>
        </>
      )}

      {createOpen && (
        <Sheet title="Add to Drive" onClose={() => setCreateOpen(false)}>
          {(
            [
              { icon: <FolderPlus className="size-5" />, label: "New Folder", sub: path ? `Inside ${path}` : "At the Drive root", run: () => setNewFolder("") },
              { icon: <Upload className="size-5" />, label: "Upload Files", sub: "Photos, music, documents — anything", run: () => pick.current?.click() },
              { icon: <FolderSync className="size-5" />, label: "Upload Folder", sub: "Keep its folder structure", run: () => pickDir.current?.click() },
              { icon: <LayoutGrid className="size-5" />, label: "New Folder from Template", sub: "Music project, photo set or docs pack, pre-structured", run: () => setTemplatesOpen(true) },
              { icon: <Wand2 className="size-5" />, label: "Auto-Organize Rules", sub: "File uploads by extension or keyword automatically", run: () => setRulesOpen(true) },
              { icon: <Mail className="size-5" />, label: "Request Files", sub: "A ready-to-send message asking someone to send you files", run: () => setRequestOpen(true) },
              { icon: <Link2 className="size-5" />, label: "Stream a Link", sub: "Play a direct media URL", run: () => setTab("stream") },
            ] as { icon: React.ReactNode; label: string; sub: string; run: () => void }[]
          ).map((row) => (
            <button
              key={row.label}
              onClick={() => {
                setCreateOpen(false);
                row.run();
              }}
              className="flex w-full items-center gap-3 rounded-2xl bg-panel px-3.5 py-3 text-left hover:bg-hover"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent/20 text-accent">{row.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold">{row.label}</span>
                <span className="block truncate text-xs text-sub">{row.sub}</span>
              </span>
            </button>
          ))}
          <div className="flex items-center gap-3 rounded-2xl bg-panel px-3.5 py-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent/20 text-accent">🗂️</span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold">Auto-sort uploads</span>
              <span className="block text-xs text-sub">Loose root uploads are filed by type — audio → Music, images → Photos, video → Media, docs → Docs.</span>
            </span>
            <button
              role="switch"
              aria-checked={autoSort}
              aria-label="Auto-sort uploads"
              onClick={() => setDriveSettings({ autoSort: !autoSort })}
              className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", autoSort ? "bg-accent" : "bg-white/20")}
            >
              <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-all", autoSort ? "left-[22px]" : "left-0.5")} />
            </button>
          </div>
        </Sheet>
      )}

      {drag && <div className="pointer-events-none absolute inset-0 z-50 grid place-items-center border-4 border-dashed border-accent bg-black/60 text-lg font-bold">Drop to upload to {path || "Drive"}</div>}

      {play && <DrivePlayer key={play.kind === "file" ? play.f.id : play.url} onSavedCopy={() => void load()} item={play} list={playQueue.length ? playQueue : queue} onPick={pickFromPlayer} onClose={() => setPlay(null)} onShare={(f) => void openShare(f)} coverUrl={playCover} allFiles={files ?? []} />}
      {detailsFor && (
        <DriveDetailsSheet f={detailsFor} cover={coverMap.get(detailsFor.id)} onClose={() => setDetailsFor(null)}>
          <FileDetailsExtras f={detailsFor} shares={allShares.filter((s) => s.file_id === detailsFor.id)} />
          <VersionsPanel f={detailsFor} files={versionRows} onChanged={() => void load()} />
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
          onChange={async () => {
            setShares(await listShares([shareFor.id]));
            void loadSharedIds();
          }}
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
      {folderMenu && <DriveMenu anchor={folderMenu.anchor} items={folderMenuItems(folderMenu.info)} onClose={() => setFolderMenu(null)} />}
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

      {selectMode && (
        <BulkBar
          count={selected.size}
          onDownload={() => void bulkDownload()}
          onMove={() => selectedFiles.length && setMoveTarget({ files: selectedFiles })}
          onShare={() => void bulkShare()}
          onStar={bulkStar}
          onDelete={() => void bulkDelete()}
          onDone={exitSelect}
        />
      )}

      {moveTarget && "files" in moveTarget && (
        <MoveSheet
          title={moveTarget.files.length === 1 ? `Move “${moveTarget.files[0]!.title || moveTarget.files[0]!.name}”` : `Move ${moveTarget.files.length} files`}
          folders={allFolders}
          current={moveTarget.files[0]?.folder}
          onClose={() => setMoveTarget(null)}
          onPick={(dest) => {
            const list = moveTarget.files;
            setMoveTarget(null);
            void doMoveFiles(list, dest);
          }}
        />
      )}
      {moveTarget && "folderPath" in moveTarget && (
        <MoveSheet
          title={`Move folder “${baseName(moveTarget.folderPath)}” into…`}
          folders={allFolders.filter((f) => f !== moveTarget.folderPath && !f.startsWith(`${moveTarget.folderPath}/`))}
          onClose={() => setMoveTarget(null)}
          onPick={(parent) => {
            const from = moveTarget.folderPath;
            setMoveTarget(null);
            void doMoveFolder(from, parent);
          }}
        />
      )}

      {vaultOpen && (
        <VaultSheet
          rows={vaultRows}
          onClose={() => setVaultOpen(false)}
          onChanged={() => void load()}
          onPlayUrl={(url, name, media) => {
            setVaultOpen(false);
            setPlay({ kind: "url", url, name, media });
          }}
          onShareCopy={(copy) => {
            setVaultOpen(false);
            void openShare(copy);
          }}
        />
      )}

      {shortcutsOpen && <ShortcutsSheet onClose={() => setShortcutsOpen(false)} />}

      {/* ---- Drive ×50 (v1.72.0) sheets ---- */}
      {styleFor !== null && (
        <FolderStyleSheet
          path={styleFor}
          files={(files ?? []).filter((f) => {
            const fo = cleanFolder(f.folder);
            return fo === cleanFolder(styleFor) || fo.startsWith(`${cleanFolder(styleFor)}/`);
          })}
          onClose={() => setStyleFor(null)}
          onChanged={() => {
            refreshFolderStyles();
            setStyleFor(null);
          }}
        />
      )}
      {rulesOpen && <OrganizeRulesSheet onClose={() => setRulesOpen(false)} />}
      {templatesOpen && (
        <TemplatesSheet
          base={path}
          onClose={() => setTemplatesOpen(false)}
          onCreate={(paths) => {
            setMade((m) => [...m, ...paths.filter((p) => !m.includes(p))]);
            setTemplatesOpen(false);
            if (paths[0]) setPath(paths[0]);
          }}
        />
      )}
      {renameFor && <BulkRenameSheet files={renameFor} onClose={() => setRenameFor(null)} onChanged={() => { setRenameFor(null); void load(); }} />}
      {lyricsFor && <LyricsEditSheet f={lyricsFor} files={files ?? []} onClose={() => setLyricsFor(null)} onChanged={() => { setLyricsFor(null); void load(); }} />}
      {metaFor && <MetadataEditSheet f={metaFor} onClose={() => setMetaFor(null)} onChanged={() => { setMetaFor(null); void load(); }} />}
      {textFor && <TextEditSheet f={textFor} onClose={() => setTextFor(null)} onChanged={() => { setTextFor(null); void load(); }} />}
      {csvFor && <CsvSheet f={csvFor} onClose={() => setCsvFor(null)} />}
      {zipFor && <ZipSheet f={zipFor} onClose={() => setZipFor(null)} />}
      {tagFor && (
        <Sheet title={`Tags — ${tagFor.title || tagFor.name}`} onClose={() => setTagFor(null)}>
          <TagEditor file={tagFor} all={fileTags} onSave={saveTags} />
        </Sheet>
      )}
      {imgEditFor && <ImageEditorSheet f={imgEditFor} onClose={() => setImgEditFor(null)} onChanged={() => { setImgEditFor(null); void load(); }} />}
      {folderShareFor && <FolderShareSheet info={folderShareFor} files={files ?? []} onClose={() => setFolderShareFor(null)} />}
      {requestOpen && <RequestFilesSheet folders={allFolderPaths} onClose={() => setRequestOpen(false)} />}

      {bulkLinks && (
        <Sheet title="Share links created" onClose={() => setBulkLinks(null)}>
          <p className="text-sm text-sub">One link per file, each good for 7 days. Anyone with a link can open that file until it expires or you revoke it in “Shared by me”.</p>
          <ul className="max-h-64 space-y-1.5 overflow-y-auto">
            {bulkLinks.map((l) => (
              <li key={l} className="rounded-xl bg-menu px-3 py-2 text-xs break-all select-all">
                {l}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["plain", "Copy plain"],
                ["markdown", "Copy Markdown"],
                ["html", "Copy HTML"],
              ] as const
            ).map(([format, label]) => (
              <button
                key={format}
                className={cn(btn, "flex-1 bg-accent font-bold text-white")}
                onClick={() => {
                  const text = bulkLinkItems ? shareLinksText(bulkLinkItems, format) : bulkLinks.join("\n");
                  void navigator.clipboard.writeText(text).then(() => toast(`Links copied as ${format}`, "success"));
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </Sheet>
      )}

      {delFor && (
        <Sheet title={trashOk ? "Move to trash?" : "Delete this file?"} onClose={() => setDelFor(null)}>
          <p className="text-sm">
            {trashOk ? (
              <>“{delFor.title || delFor.name}” goes to the trash. You have 30 days to restore it from the Trash tab; after that it&apos;s gone for good.</>
            ) : (
              <>“{delFor.title || delFor.name}” will be deleted for good, and its share links stop working.</>
            )}
          </p>
          <div className="flex gap-2">
            <button
              className={cn(btn, "bg-dnd text-white")}
              onClick={() => {
                void (trashOk ? doTrashOrDelete(delFor) : doDelete(delFor));
                setDelFor(null);
              }}
            >
              {trashOk ? "Move to trash" : "Delete forever"}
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
  const { downloadVaultFile } = await import("@/lib/protect");
  const res = await downloadVaultFile(f);
  // Trio transfer history (device-local).
  saveTransferLog(pushTransferLog(loadTransferLog(), { id: `${Date.now()}-${f.id.slice(0, 6)}`, name: f.title || f.name, bytes: f.bytes, kind: "download", at: Date.now(), ok: res !== "cancelled" }));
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
  const cap = offlineCapNote(f.bytes);
  if (cap) return toast(cap, "error");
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


