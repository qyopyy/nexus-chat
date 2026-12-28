"use client";

// 999 Studio — home: start a song (empty, voice, a style starter, an
// audio file or a project file) and open, rename, duplicate, save as a
// file or delete projects. Where projects live (this device vs. the Nexus
// account) is always stated, never implied.
//
// 1.110.0: opens songs and sounds from Nexus Drive and saves songs and
// backups there, works without an account, and has Privacy and security.

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Cloud, CloudDownload, CloudOff, CloudUpload, Copy, Download, Ellipsis, FileAudio, FolderOpen, History, KeyRound, LockKeyhole, LogIn, LogOut, MicVocal, Package, Palette, Pencil, Plus, RefreshCw, Search, Share2, Trash2, Users, X } from "lucide-react";
import {
  type DawProject,
  TRACK_COLORS,
  cloneRegion,
  contentEndStep,
  createAudioRegion,
  createProject,
  createTrack,
  fitLength,
  keyLabel,
  parseProject,
  projectClipIds,
  regionLength,
  songSteps,
  stepsPerBar,
  uid,
} from "@/lib/daw";
import type { DawEngine } from "@/lib/dawEngine";
import { readBundle } from "@/lib/dawExport";
import { LOOP_PACKS, createStarter } from "@/lib/dawLoops";
import type { SharedProject } from "@/lib/dawShare";
import { fxFromPreset } from "@/lib/dawSounds";
import { loadSnapshots, recordSnapshot, snapshotLabel } from "@/lib/dawHistory";
import {
  type ImportedProjectFile,
  type WrittenProjectFile,
  BACKUP_FILE_EXT,
  PROJECT_FILE_EXT,
  PROJECT_FILE_MIME,
  ProjectFileError,
  formatBytes,
  importBackupFile,
  importProjectFile,
  isSafeClipId,
  kindOfPickedFile,
  writeBackupFile,
  writeProjectFile,
} from "@/lib/dawProjectFile";
import { type FileSavedMap, type SongSort, SONG_SORTS, fileSavedLine, fileSizeLine, fileState, filterSongs, markFileSaved, parseFileSaved, parseSongSort, sortSongs } from "@/lib/dawSongs";
import { NEXUS_RELEASE } from "@/lib/releaseNotes";
import { getClipBlob, getMeta, putClipBlob, setMeta } from "@/lib/dawStore";
import type { DriveSaved } from "@/lib/dawDrive";
import { isConfigured } from "@/lib/supabase";
import { SaveReady, Sheet } from "./DawDialogs";
import { type DriveJob, DriveProgress, DriveResult, SignInNote, useDriveSave } from "./DawDrive";
import { BackupSheet, DriveOpenSheet, DriveSongSheet } from "./DawDriveSheets";
import { LookSheet } from "./DawLook";
import { NewsCard } from "./DawNews";
import { PrivacyLinks, PrivacySheet } from "./DawPrivacy";
import { SafetySheet } from "./DawSafety";
import { beatSettings } from "./DawTakeTools";
import { JoinCodeSheet } from "./DawShare";
import { type PendingFile, deliverFile, isIosDevice } from "./dawUi";

export type CloudState = "local" | "syncing" | "synced" | "offline";

/** Something the app has to tell the person on this screen (a link that didn't work, a preset that was added…). */
export interface HomeNotice {
  text: string;
  error?: boolean;
}

interface Props {
  userId: string;
  /** used without an account: songs stay on this device */
  guest: boolean;
  /** how many songs were made on this device before signing in, to offer them to this account */
  waiting: number;
  onTakeWaiting: () => void;
  onLeaveWaiting: () => void;
  /** a file from Nexus Drive that was asked for by a link: opened here like a picked one */
  incoming: File | null;
  onIncoming: () => void;
  /** a song on its way to Drive by itself ("Keep my songs in Nexus Drive") */
  driveJob: DriveJob | null;
  onBlocked: (id: string) => void;
  onSyncChange: (on: boolean) => void;
  onGone: (what: "device" | "studio" | "account") => void;
  projects: DawProject[];
  /** songs other people shared with this account */
  shared: SharedProject[];
  loading: boolean;
  engine: DawEngine;
  userEmail: string;
  cloud: CloudState;
  notice: HomeNotice | null;
  /** what is being opened right now ("Joining the song…") */
  opening: string | null;
  onDismissNotice: () => void;
  onSyncNow: () => void;
  onOpen: (id: string) => void;
  onOpenShared: (ref: SharedProject) => void;
  /** Use someone's six-digit code. Answers with what to tell the person when it did not work, or null when their song is opening. */
  onJoinCode: (code: string) => Promise<string | null>;
  onCreate: (p: DawProject, open?: boolean, hello?: string) => void;
  onUpdate: (p: DawProject) => void;
  onDelete: (id: string) => void;
  onSignOut: () => void;
  /** lock a song, or change its lock (1.110.0) */
  onLock: (id: string) => void;
}

const CLOUD_TEXT: Record<CloudState, { label: string; detail: string }> = {
  local: { label: "On this device", detail: "Projects and recordings are stored on this device. Save a project file to move one to another device." },
  syncing: { label: "Syncing…", detail: "Lining this device up with your Nexus account." },
  synced: { label: "Synced", detail: "Projects are saved to your Nexus account and open on your other devices." },
  offline: { label: "Not synced", detail: "The last sync didn't finish. Your changes are safe on this device and will sync next time." },
};

function ago(ts: number): string {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 172800) return "yesterday";
  return new Date(ts).toLocaleDateString(undefined, { day: "numeric", month: "short", year: s > 86400 * 300 ? "numeric" : undefined });
}

function nextName(projects: DawProject[], base: string): string {
  const names = new Set(projects.map((p) => p.name));
  if (!names.has(base)) return base;
  for (let i = 2; i < 500; i++) if (!names.has(`${base} ${i}`)) return `${base} ${i}`;
  return base;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What to tell the person after a project file is saved. */
function savedNote(w: WrittenProjectFile): string {
  const n = w.manifest.audio.length;
  const gone = w.manifest.missing.length;
  return (
    `${w.name} (${formatBytes(w.blob.size)}) holds the song${n ? ` and its ${plural(n, "recording")}` : ""}. Open it in 999 Studio on any device.` +
    (gone ? ` ${plural(gone, "recording")} ${gone === 1 ? "wasn't" : "weren't"} on this device, so ${gone === 1 ? "it is" : "they are"} not in the file.` : "")
  );
}

/** What to tell the person after a project file is opened. */
function openedNote(name: string, got: ImportedProjectFile): string {
  const n = got.stored + got.reused;
  const list = (names: string[]) => (names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`);
  return (
    `Opened “${name}”${n ? ` with ${plural(n, "recording")}` : ""}.` +
    (got.missing.length ? ` ${plural(got.missing.length, "recording")} ${got.missing.length === 1 ? "wasn't" : "weren't"} in the file (${list(got.missing)}), so ${got.missing.length === 1 ? "that take shows" : "those takes show"} as missing.` : "") +
    (got.suspect.length ? ` ${plural(got.suspect.length, "recording")} did not pass ${got.suspect.length === 1 ? "its" : "their"} check and may click or cut off (${list(got.suspect)}).` : "")
  );
}

/** True where the system share sheet takes a project file and is something other than plain saving. */
function canShareProjectFile(): boolean {
  try {
    if (typeof navigator === "undefined" || typeof navigator.share !== "function" || typeof navigator.canShare !== "function") return false;
    return navigator.canShare({ files: [new File(["x"], `song.${PROJECT_FILE_EXT}`, { type: PROJECT_FILE_MIME })] });
  } catch {
    return false;
  }
}

const AUDIO_FILE = /\.(wav|mp3|m4a|aac|ogg|flac|aif|aiff)$/i;

export default function DawProjects({ userId, guest, waiting, onTakeWaiting, onLeaveWaiting, incoming, onIncoming, driveJob, onBlocked, onSyncChange, onGone, projects, shared, loading, engine, userEmail, cloud, notice, opening, onDismissNotice, onSyncNow, onOpen, onOpenShared, onJoinCode, onCreate, onUpdate, onDelete, onSignOut, onLock }: Props) {
  const [query, setQuery] = useState("");
  const [joining, setJoining] = useState(false);
  const [looking, setLooking] = useState(false);
  const [sheet, setSheet] = useState<"drive" | "backup" | "privacy" | "account" | null>(null);
  /** the song whose copy in Drive is being looked at */
  const [driveId, setDriveId] = useState<string | null>(null);
  const [aboutShared, setAboutShared] = useState<SharedProject | null>(null);
  const [inDrive, setInDrive] = useState<DriveSaved | null>(null);
  const drive = useDriveSave(userId);
  /** is there a Drive to save to and open from? */
  const hasDrive = isConfigured && !guest;
  const [menuId, setMenuId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingFile | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);
  // Known only in the browser: iPhone saves through the share sheet, and its file picker greys out types it has no name for.
  const [device, setDevice] = useState({ ios: false, share: false });
  const audioRef = useRef<HTMLInputElement | null>(null);
  const bundleRef = useRef<HTMLInputElement | null>(null);
  // The order of the list, and when each song was last saved as a file: both kept on the device (1.109.0).
  const [sort, setSort] = useState<SongSort>("recent");
  const [fileSaved, setFileSaved] = useState<FileSavedMap>({});
  const [menuSize, setMenuSize] = useState<string | null>(null);

  useEffect(() => {
    const ios = isIosDevice();
    setDevice({ ios, share: !ios && canShareProjectFile() });
    void getMeta<unknown>("songs.sort").then((v) => setSort(parseSongSort(v)));
    void getMeta<unknown>("songs.fileSaved").then((v) => setFileSaved(parseFileSaved(v)));
  }, []);

  const chooseSort = (next: SongSort) => {
    setSort(next);
    void setMeta("songs.sort", next);
  };

  /** Remember that these songs now have a file that holds them as they are. */
  const rememberSaved = (songs: DawProject[]) => {
    setFileSaved((map) => {
      const next = markFileSaved(map, songs, Date.now(), projects.map((p) => p.id));
      void setMeta("songs.fileSaved", next);
      return next;
    });
  };

  // How big the open menu's song would be as a file: its recordings, read where they are stored.
  useEffect(() => {
    setMenuSize(null);
    const p = menuId ? projects.find((x) => x.id === menuId) : null;
    if (!p) return;
    let live = true;
    void (async () => {
      let bytes = 0;
      let have = 0;
      let missing = 0;
      for (const id of projectClipIds(p)) {
        const blob = await getClipBlob(id).catch(() => null);
        if (blob) {
          bytes += blob.size;
          have += 1;
        } else missing += 1;
      }
      if (live) setMenuSize(fileSizeLine(have, bytes, missing, formatBytes));
    })();
    return () => {
      live = false;
    };
  }, [menuId]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => sortSongs(filterSongs(projects, query), sort), [projects, query, sort]);

  const newEmpty = () => onCreate(createProject(nextName(projects, "Untitled song"), 120, 9, "minor"), true);

  const newVoice = () => {
    const p = createProject(nextName(projects, "Voice memo"), 120, 9, "minor");
    const track = createTrack("audio", 0, "Vocals");
    track.fx = fxFromPreset("vox-clean");
    p.tracks = [track];
    p.countIn = false;
    onCreate(p, true);
  };

  const newStarter = (packId: string) => {
    const pack = LOOP_PACKS.find((x) => x.id === packId);
    onCreate(createStarter(packId, nextName(projects, `${pack?.name ?? "New"} idea`)), true);
  };

  const importAudio = async (files: File[]) => {
    if (!files.length) return;
    setError(null);
    setBusy("Reading audio…");
    try {
      const first = files[0].name.replace(/\.[^.]+$/, "").slice(0, 50) || "Imported audio";
      const p = createProject(nextName(projects, first), 120, 9, "minor");
      let heard: Awaited<ReturnType<typeof beatSettings>> = null;
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        let buffer: AudioBuffer;
        try {
          buffer = await engine.decode(await file.arrayBuffer());
        } catch {
          throw new Error(`${file.name} isn't an audio file this browser can read. Try WAV, MP3 or M4A.`);
        }
        const clipId = uid("clp");
        engine.setClip(clipId, buffer);
        await putClipBlob(clipId, file);
        const name = file.name.replace(/\.[^.]+$/, "").slice(0, 40) || "Audio";
        const track = createTrack("audio", i, name);
        track.color = TRACK_COLORS[i % TRACK_COLORS.length];
        track.regions = [createAudioRegion(0, clipId, buffer.duration, name)];
        p.tracks.push(track);
        // The song takes over the tempo and key of the beat among them, so the grid, the click and AutoPitch fit it.
        if (!heard?.sure && i < 4 && buffer.duration >= 8) {
          setBusy("Listening to the beat…");
          const got = await beatSettings(buffer);
          if (got && (!heard || got.sure)) heard = got;
          setBusy("Reading audio…");
        }
      }
      if (heard) Object.assign(p, heard.set);
      onCreate(fitLength(p), true, heard ? `The song is set to ${heard.line}, as the recording sounds.` : undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That file couldn't be imported.");
    } finally {
      setBusy(null);
    }
  };

  /**
   * Open a project file (.999studio: the song with every recording in it). Bundles from before
   * 1.109.0 (.999studio.zip) and songs exported as .json still open here too.
   */
  const openFile = async (file: File) => {
    setError(null);
    setNote(null);
    setBusy("Opening the project…");
    try {
      const kind = await kindOfPickedFile(file);
      if (kind === "backup") {
        // every song of the backup, each as if its own project file had been opened
        const got = await importBackupFile(
          file,
          { getClip: getClipBlob, putClip: putClipBlob },
          { onSong: (i, total, name) => setBusy(`Opening ${i + 1} of ${total}: ${name}…`) },
        );
        const taken = [...projects];
        for (const one of got.imported) {
          const named = { ...one.project, name: nextName(taken, one.project.name) };
          taken.push(named);
          onCreate(named, false);
        }
        const reused = got.imported.reduce((n, g) => n + g.reused, 0);
        const lost = got.imported.reduce((n, g) => n + g.missing.length + g.suspect.length, 0);
        setNote(
          `${plural(got.imported.length, "song")} opened from the backup.` +
            (reused ? ` ${plural(reused, "recording")} ${reused === 1 ? "was" : "were"} already on this device and ${reused === 1 ? "was" : "were"} not stored twice.` : "") +
            (lost ? ` ${plural(lost, "recording")} ${lost === 1 ? "was" : "were"} missing or damaged in the backup.` : "") +
            (got.failed.length ? ` ${plural(got.failed.length, "song")} could not be opened: ${got.failed.map((f) => f.name).join(", ")}.` : ""),
        );
        return;
      }
      if (kind === "project") {
        const got = await importProjectFile(
          file,
          { getClip: getClipBlob, putClip: putClipBlob },
          { onProgress: (done, total) => setBusy(total > 0 ? `Opening the project… ${Math.round((done / total) * 100)}%` : "Opening the project…") },
        );
        const named = { ...got.project, name: nextName(projects, got.project.name) };
        // A file that came across whole opens straight into the studio; one with something to say stays here to say it.
        const whole = got.missing.length === 0 && got.suspect.length === 0;
        setNote(openedNote(named.name, got));
        onCreate(named, whole);
        return;
      }
      const { projects: incoming, clips, skipped } = await readBundle(new Uint8Array(await file.arrayBuffer()));
      // Never write over a recording that is already here: in a bundle of one's own the same id is the same take.
      for (const c of clips) if (isSafeClipId(c.id) && !(await getClipBlob(c.id))) await putClipBlob(c.id, new Blob([c.data as BlobPart]));
      const taken = [...projects];
      let missingAudio = false;
      for (const p of incoming) {
        const named = { ...p, name: nextName(taken, p.name) };
        taken.push(named);
        onCreate(named, false);
        for (const id of projectClipIds(p)) if (!(await getClipBlob(id))) missingAudio = true;
      }
      setNote(
        `Imported ${incoming.length} project${incoming.length === 1 ? "" : "s"}${skipped ? ` (${skipped} couldn't be read)` : ""}.` +
          (missingAudio ? " Its recordings weren't in the file, so those takes show as missing until their audio is on this device." : ""),
      );
    } catch (err) {
      const quota = (err as { name?: string } | null)?.name === "QuotaExceededError";
      setError(quota ? "This device is out of room for the project's recordings. Free up some space and open the file again." : err instanceof Error && err.message ? err.message : "That file couldn't be opened.");
    } finally {
      setBusy(null);
    }
  };
  const openFileRef = useRef(openFile);
  openFileRef.current = openFile;

  // The installed desktop app is the handler for .999studio files: opening one from the computer lands here.
  useEffect(() => {
    type Launch = { files?: { getFile: () => Promise<File> }[] };
    const queue = (window as unknown as { launchQueue?: { setConsumer: (fn: (launch: Launch) => void) => void } }).launchQueue;
    if (!queue) return;
    queue.setConsumer((launch) => {
      const handle = launch.files?.[0];
      if (!handle) return;
      void handle
        .getFile()
        .then((file) => openFileRef.current(file))
        .catch(() => setError("That file couldn't be opened."));
    });
  }, []);

  /** One file from Nexus Drive: a sound becomes a new song, anything else is opened as a project file. */
  const openOne = (file: File) => {
    setInDrive(null);
    if (file.type.startsWith("audio/") || AUDIO_FILE.test(file.name)) void importAudio([file]);
    else void openFile(file);
  };
  const openOneRef = useRef(openOne);
  openOneRef.current = openOne;
  useEffect(() => {
    if (!incoming || loading) return; // with the songs that are here loaded first, the new one gets a free name
    onIncoming();
    openOneRef.current(incoming);
  }, [incoming, loading, onIncoming]);

  /** Files dropped onto the home screen: sounds become a new song, anything else is opened as a project file. */
  const dropFiles = (files: File[]) => {
    const sounds = files.filter((f) => f.type.startsWith("audio/") || AUDIO_FILE.test(f.name));
    const other = files.find((f) => !sounds.includes(f));
    if (other) void openFile(other);
    else if (sounds.length) void importAudio(sounds);
  };

  const duplicate = (p: DawProject) => {
    const now = Date.now();
    const copy: DawProject = {
      ...p,
      id: uid("prj"),
      name: nextName(projects, `${p.name} copy`.slice(0, 60)),
      loop: { ...p.loop },
      master: { ...p.master },
      tracks: p.tracks.map((t) => ({ ...t, id: uid("trk"), fx: { ...t.fx }, knobs: { ...t.knobs }, regions: t.regions.map((r) => cloneRegion(r)) })),
      createdAt: now,
      updatedAt: now,
    };
    onCreate(copy, false);
  };

  /** The song and every recording it uses, packed into one .999studio file. */
  const pack = (p: DawProject) =>
    writeProjectFile(p, {
      getClip: getClipBlob,
      appVersion: NEXUS_RELEASE.version,
      onProgress: (done, total) => setBusy(total > 0 ? `Packing the project… ${Math.round((done / total) * 100)}%` : "Packing the project…"),
    });

  const saveFile = async (p: DawProject) => {
    setError(null);
    setNote(null);
    setBusy("Packing the project…");
    try {
      const written = await pack(p);
      const saved = (await deliverFile(written.blob, written.name)) === "saved";
      setPending(saved ? null : { blob: written.blob, name: written.name });
      setNote(savedNote(written));
      rememberSaved([p]);
    } catch (err) {
      setError(err instanceof ProjectFileError ? err.message : "The project file couldn't be created.");
    } finally {
      setBusy(null);
    }
  };

  /** Every song, each with its recordings, in one .999backup file (1.109.0; this used to be a .json without recordings). */
  const backupAll = async (to: "device" | "drive") => {
    if (!projects.length) return;
    setError(null);
    setNote(null);
    setInDrive(null);
    setBusy("Packing the backup…");
    try {
      const written = await writeBackupFile(projects, {
        getClip: getClipBlob,
        appVersion: NEXUS_RELEASE.version,
        onSong: (i, total, name) => setBusy(`Packing ${i + 1} of ${total}: ${name}…`),
      });
      if (to === "drive") {
        setBusy(null);
        const kept = await drive.save({ blob: written.blob, name: written.name, what: "backup", title: `${plural(projects.length, "song")} from 999 Studio` });
        if (kept) setInDrive(kept);
        return;
      }
      const saved = (await deliverFile(written.blob, written.name)) === "saved";
      setPending(saved ? null : { blob: written.blob, name: written.name });
      const recordings = written.manifest.songs.reduce((n, x) => n + x.recordings, 0);
      const missing = written.manifest.songs.reduce((n, x) => n + x.missing, 0);
      setNote(
        `${written.name} (${formatBytes(written.blob.size)}) holds ${plural(projects.length, "song")}${recordings ? ` and ${plural(recordings, "recording")}` : ""}. Open it in 999 Studio on any device to bring them all back.` +
          (missing ? ` ${plural(missing, "recording")} ${missing === 1 ? "wasn't" : "weren't"} on this device, so ${missing === 1 ? "it is" : "they are"} not in the backup.` : ""),
      );
      rememberSaved(projects);
    } catch (err) {
      setError(err instanceof ProjectFileError || (to === "drive" && err instanceof Error && err.message) ? (err as Error).message : "The backup couldn't be created.");
    } finally {
      setBusy(null);
    }
  };

  /** Send the project file through the system share sheet (only offered where that is not the same as saving). */
  const shareProject = async (p: DawProject) => {
    setError(null);
    setNote(null);
    setBusy("Packing the project…");
    try {
      const written = await pack(p);
      try {
        const file = new File([written.blob], written.name, { type: written.blob.type });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: p.name });
          setNote(`Shared ${written.name}, recordings included. Whoever gets it opens it in 999 Studio.`);
          return;
        }
      } catch (e) {
        if ((e as Error)?.name === "AbortError") return;
        /* the sheet would not open: save the file instead */
      }
      const saved = (await deliverFile(written.blob, written.name)) === "saved";
      setPending(saved ? null : { blob: written.blob, name: written.name });
      setNote(savedNote(written));
      // Only this path counts as "saved as a file": a file sent through the share sheet may have gone to someone else.
      rememberSaved([p]);
    } catch (err) {
      setError(err instanceof ProjectFileError ? err.message : "The project file couldn't be created.");
    } finally {
      setBusy(null);
    }
  };

  /** Restore a history snapshot; the current state is snapshotted first, so a restore can itself be undone. */
  const restoreSnapshot = (p: DawProject, projectJson: string) => {
    const restored = parseProject(projectJson);
    if (!restored || restored.id !== p.id || restored.lock?.tag !== p.lock?.tag) {
      setError("That history entry couldn't be read.");
      return;
    }
    recordSnapshot(p.id, p.name, JSON.stringify(p));
    // an earlier version of a locked song still opens with the PIN or password it has now
    const lock = restored.lock && p.lock ? { ...restored.lock, kind: p.lock.kind, kdf: p.lock.kdf, wrapped: p.lock.wrapped } : undefined;
    onUpdate({ ...restored, ...(lock ? { lock } : {}), updatedAt: Date.now() });
    setNote(`Restored “${p.name}” from its history. The version you just left is in the history too.`);
  };

  const menuProject = projects.find((p) => p.id === menuId) ?? null;
  const driveProject = projects.find((p) => p.id === driveId) ?? null;
  const cloudText = CLOUD_TEXT[cloud];

  return (
    <div
      className={`dw-home${dropping ? " is-dropping" : ""}`}
      onDragOver={(e) => {
        if (!Array.from(e.dataTransfer.types).includes("Files")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        if (!dropping) setDropping(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDropping(false);
      }}
      onDrop={(e) => {
        if (!Array.from(e.dataTransfer.types).includes("Files")) return;
        e.preventDefault();
        setDropping(false);
        if (!busy) dropFiles(Array.from(e.dataTransfer.files));
      }}
    >
      <header className="dw-home-top">
        <div className="dw-logo" aria-label="999 Studio">
          <span className="dw-logo-999">999</span>
          <span className="dw-logo-word">Studio</span>
        </div>
        <div className="dw-home-acct">
          {guest ? null : (
            <button type="button" className={`dw-cloud is-${cloud}`} onClick={onSyncNow} title={cloudText.detail} disabled={cloud === "syncing"}>
              {cloud === "local" || cloud === "offline" ? <CloudOff size={15} /> : cloud === "syncing" ? <RefreshCw size={15} className="dw-spin" /> : <Cloud size={15} />}
              <span>{cloudText.label}</span>
            </button>
          )}
          <span className="dw-home-email" title={userEmail}>
            {guest ? "Without an account" : userEmail}
          </span>
          <button type="button" className="dw-ibtn" onClick={() => setLooking(true)} aria-label="Look and motion" title="Look and motion">
            <Palette size={17} />
          </button>
          {guest ? (
            <button type="button" className="dw-btn dw-btn-sm" onClick={onSignOut} data-sign-in>
              <LogIn size={15} /> Sign in
            </button>
          ) : (
            <button type="button" className="dw-ibtn" onClick={onSignOut} aria-label="Sign out" title="Sign out">
              <LogOut size={17} />
            </button>
          )}
        </div>
      </header>

      {waiting > 0 ? (
        <div className="dw-privacy-row dw-home-waiting" data-waiting>
          <p>
            {waiting === 1 ? "A song was" : `${waiting} songs were`} made on this device before you signed in. Bring {waiting === 1 ? "it" : "them"} into this account?
          </p>
          <div className="dw-drive-acts">
            <button type="button" className="dw-btn dw-btn-primary dw-btn-sm" onClick={onTakeWaiting}>
              Bring {waiting === 1 ? "it" : "them"} in
            </button>
            <button type="button" className="dw-btn dw-btn-sm" onClick={onLeaveWaiting}>
              Not now
            </button>
          </div>
        </div>
      ) : null}
      {driveJob ? <DriveProgress job={driveJob} /> : null}

      {notice || opening ? (
        <div className="dw-home-notice" role="status">
          {opening ? (
            <p className="dw-busy">
              <span className="dw-spinner" />
              {opening}
            </p>
          ) : notice ? (
            <>
              <p className={notice.error ? "dw-error" : "dw-notice"}>{notice.text}</p>
              <button type="button" className="dw-ibtn dw-ibtn-sm" onClick={onDismissNotice} aria-label="Dismiss">
                <X size={16} />
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      {loading ? null : <NewsCard hasSongs={projects.length > 0} guest={guest} />}
      <section className="dw-start" aria-label="Start a song">
        <h1>What are you making today?</h1>
        <div className="dw-start-row">
          <button type="button" className="dw-start-card is-primary" onClick={newEmpty}>
            <Plus size={22} />
            <strong>New song</strong>
            <span>An empty studio</span>
          </button>
          <button type="button" className="dw-start-card" onClick={newVoice}>
            <MicVocal size={22} />
            <strong>Record my voice</strong>
            <span>Mic track, ready to roll</span>
          </button>
          <button type="button" className="dw-start-card" onClick={() => audioRef.current?.click()}>
            <FileAudio size={22} />
            <strong>Import audio</strong>
            <span>A beat, stems or a memo</span>
          </button>
          <button type="button" className="dw-start-card" onClick={() => bundleRef.current?.click()}>
            <FolderOpen size={22} />
            <strong>Open a project file</strong>
            <span>A .{PROJECT_FILE_EXT} file, recordings and all</span>
          </button>
        </div>
        {/* where there is no Nexus account behind the studio there are no shared songs: no way in to offer */}
        {isConfigured ? (
          <div className="dw-ways">
            <button type="button" className="dw-join-row" onClick={() => setSheet(guest ? "account" : "drive")} disabled={!!opening || !!busy} data-open-drive>
              <CloudDownload size={20} />
              <span>
                <strong>Open from Nexus Drive</strong>
                <small>Songs, backups and audio in your Drive</small>
              </span>
              <ChevronRight size={18} />
            </button>
            <button type="button" className="dw-join-row" onClick={() => (guest ? setSheet("account") : setJoining(true))} disabled={!!opening}>
              <KeyRound size={20} />
              <span>
                <strong>Join with a code</strong>
                <small>Six digits from a friend put you on their song</small>
              </span>
              <ChevronRight size={18} />
            </button>
          </div>
        ) : null}
        <div className="dw-styles">
          <p>Or start from a 16-bar sketch in a style</p>
          <div className="dw-chips">
            {LOOP_PACKS.map((pack) => (
              <button key={pack.id} type="button" className="dw-chip" onClick={() => newStarter(pack.id)} title={pack.blurb}>
                {pack.name}
                <small>{pack.bpm}</small>
              </button>
            ))}
          </div>
        </div>
        {busy ? (
          <p className="dw-busy" role="status">
            <span className="dw-spinner" />
            {busy}
          </p>
        ) : null}
        {error ? <p className="dw-error">{error}</p> : null}
        {note && !busy ? (
          <p className="dw-notice" role="status">
            {note}
          </p>
        ) : null}
        {pending && !busy ? <SaveReady file={pending} onSaved={() => setPending(null)} /> : null}
        {drive.job ? <DriveProgress job={drive.job} /> : null}
        {inDrive && !drive.job ? <DriveResult key={inDrive.file.id} done={inDrive} onDismiss={() => setInDrive(null)} /> : null}
      </section>

      <section className="dw-lib" aria-label="Your projects">
        <div className="dw-lib-head">
          <h2>
            Projects <span>{projects.length}</span>
          </h2>
          <div className="dw-lib-tools">
            {projects.length > 5 ? (
              <label className="dw-search">
                <Search size={15} />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search projects" aria-label="Search projects" />
              </label>
            ) : null}
            {projects.length > 1 ? (
              <label className="dw-sort">
                <span className="dw-sr">Sort the projects</span>
                <select value={sort} onChange={(e) => chooseSort(e.target.value as SongSort)} data-daw-sort>
                  {SONG_SORTS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <button type="button" className="dw-btn dw-btn-sm" onClick={() => (hasDrive ? setSheet("backup") : void backupAll("device"))} disabled={projects.length === 0 || !!busy || !!drive.job} title={`Every song and its recordings in one .${BACKUP_FILE_EXT} file`} data-daw-backup>
              <Download size={15} /> Back up all
            </button>
          </div>
        </div>
        {loading ? (
          <p className="dw-dim">Loading your projects…</p>
        ) : shown.length === 0 ? (
          <p className="dw-dim">{projects.length === 0 ? "No projects yet. Start one above." : "No project matches that search."}</p>
        ) : (
          <div className="dw-grid">
            {shown.map((p) => (
              <article key={p.id} className="dw-card" data-locked={p.lock ? "" : undefined}>
                <button type="button" className="dw-card-open" onClick={() => onOpen(p.id)} aria-label={`Open ${p.name}`}>
                  <Thumb project={p} />
                  <span className="dw-card-name">{p.name}</span>
                  <span className="dw-card-meta">
                    {p.bpm} bpm, {keyLabel(p.root, p.scale)}, {p.lock ? "locked" : `${p.tracks.length} track${p.tracks.length === 1 ? "" : "s"}`}
                  </span>
                  <span className="dw-card-date">
                    Edited {ago(p.updatedAt)}
                    {fileState(p, fileSaved[p.id]) === "changed" ? <em className="dw-card-stale" data-daw-stale> · changed since its file</em> : null}
                  </span>
                </button>
                <button type="button" className="dw-card-more" onClick={() => setMenuId(p.id)} aria-label={`${p.name} options`}>
                  <Ellipsis size={18} />
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      {shared.length > 0 ? (
        <section className="dw-lib dw-lib-shared" aria-label="Songs shared with you">
          <div className="dw-lib-head">
            <h2>
              Shared with you <span>{shared.length}</span>
            </h2>
          </div>
          <div className="dw-grid">
            {shared.map((s) => (
              <article key={`${s.ownerId}:${s.id}`} className="dw-card dw-card-shared">
                <button type="button" className="dw-card-open" onClick={() => onOpenShared(s)} disabled={!!opening} aria-label={`Open ${s.name}, shared by ${s.ownerName}`}>
                  <span className="dw-shared-badge">
                    <Users size={15} /> {s.ownerName}
                  </span>
                  <span className="dw-card-name">{s.name}</span>
                  <span className="dw-card-meta">You work on this song together. It lives in {s.ownerName}’s account.</span>
                  <span className="dw-card-date">Edited {ago(s.updatedMs)}</span>
                </button>
                <button type="button" className="dw-card-more" onClick={() => setAboutShared(s)} aria-label={`${s.name}: report or block`} data-shared-more={s.name}>
                  <Ellipsis size={18} />
                </button>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      <footer className="dw-home-foot">
        <p>{guest ? "You are using the studio without an account: songs and recordings stay on this device. Sign in to have them on your others." : cloudText.detail}</p>
        <PrivacyLinks onOpen={() => setSheet("privacy")} />
        <p className="dw-credit">Made with love by Nexus Project Team</p>
      </footer>

      <input
        ref={audioRef}
        type="file"
        accept="audio/*,.wav,.mp3,.m4a,.aac,.ogg,.flac,.aif,.aiff"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          void importAudio(files);
        }}
      />
      <input
        ref={bundleRef}
        type="file"
        accept={device.ios ? undefined : `.${PROJECT_FILE_EXT},.${BACKUP_FILE_EXT},.zip,.json,application/zip,application/json`}
        hidden
        data-daw-open-file
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void openFile(file);
        }}
      />

      {joining ? <JoinCodeSheet onJoin={onJoinCode} onClose={() => setJoining(false)} /> : null}
      {looking ? <LookSheet onClose={() => setLooking(false)} /> : null}
      {sheet === "drive" ? (
        <DriveOpenSheet
          userId={userId}
          onClose={() => setSheet(null)}
          onPick={(file) => {
            setSheet(null);
            openOne(file);
          }}
        />
      ) : null}
      {sheet === "backup" ? (
        <BackupSheet
          userId={userId}
          songs={projects.length}
          onClose={() => setSheet(null)}
          onDevice={() => {
            setSheet(null);
            void backupAll("device");
          }}
          onDrive={() => {
            setSheet(null);
            void backupAll("drive");
          }}
        />
      ) : null}
      {sheet === "privacy" ? <PrivacySheet userId={userId} guest={guest} manage onSyncChange={onSyncChange} onGone={onGone} onClose={() => setSheet(null)} /> : null}
      {sheet === "account" ? (
        <Sheet title="With a Nexus account" onClose={() => setSheet(null)}>
          <SignInNote what="Nexus Drive, working on songs together, presets from other people and your songs on every device need a Nexus account." onSignIn={onSignOut} />
        </Sheet>
      ) : null}
      {driveProject ? <DriveSongSheet project={driveProject} userId={userId} onClose={() => setDriveId(null)} /> : null}
      {aboutShared ? (
        <SafetySheet
          target={{ kind: "song", ref: `${aboutShared.ownerId}/${aboutShared.id}`, name: aboutShared.name, ownerId: aboutShared.ownerId, ownerName: aboutShared.ownerName }}
          userId={userId}
          onBlocked={(id) => {
            onBlocked(id);
            setNote(`${aboutShared.ownerName} is blocked, and you are off their songs.`);
          }}
          onClose={() => setAboutShared(null)}
        />
      ) : null}

      {menuProject ? (
        <ProjectMenu
          project={menuProject}
          onClose={() => setMenuId(null)}
          onRename={(name) => onUpdate({ ...menuProject, name, updatedAt: Date.now() })}
          onDuplicate={() => {
            duplicate(menuProject);
            setMenuId(null);
          }}
          saveLabel={device.ios ? "Save or share project file" : "Save project file"}
          fileLine={`${fileSavedLine(menuProject, fileSaved[menuProject.id], Date.now())}${menuSize ? ` ${menuSize}` : ""}`}
          onSaveFile={() => {
            void saveFile(menuProject);
            setMenuId(null);
          }}
          onShare={
            device.share
              ? () => {
                  void shareProject(menuProject);
                  setMenuId(null);
                }
              : null
          }
          onDrive={
            hasDrive
              ? () => {
                  setDriveId(menuProject.id);
                  setMenuId(null);
                }
              : null
          }
          onRestore={(json) => {
            restoreSnapshot(menuProject, json);
            setMenuId(null);
          }}
          onLock={() => {
            setMenuId(null);
            onLock(menuProject.id);
          }}
          onDelete={() => {
            onDelete(menuProject.id);
            setMenuId(null);
          }}
        />
      ) : null}
    </div>
  );
}

/** Miniature of the arrangement: each track a row, each region a block in the track colour. */
function Thumb({ project }: { project: DawProject }) {
  if (project.lock)
    return (
      <span className="dw-thumb" aria-hidden="true">
        <span className="dw-thumb-locked">
          <LockKeyhole size={26} />
        </span>
      </span>
    );
  const total = Math.max(contentEndStep(project), stepsPerBar(project) * 8, 1);
  const tracks = project.tracks.slice(0, 6);
  return (
    <span className="dw-thumb" aria-hidden="true">
      {tracks.length === 0 ? <span className="dw-thumb-empty">Empty</span> : null}
      {tracks.map((t) => (
        <span key={t.id} className="dw-thumb-row">
          {t.regions.slice(0, 40).map((r) => (
            <i key={r.id} style={{ left: `${(r.start / total) * 100}%`, width: `${Math.max(1.5, (regionLength(project, r) / total) * 100)}%`, background: t.color }} />
          ))}
        </span>
      ))}
      <span className="dw-thumb-len">{Math.ceil(Math.min(songSteps(project), contentEndStep(project)) / stepsPerBar(project))} bars</span>
    </span>
  );
}

function ProjectMenu({
  project,
  onClose,
  onRename,
  onDuplicate,
  saveLabel,
  fileLine,
  onSaveFile,
  onShare,
  onDrive,
  onRestore,
  onLock,
  onDelete,
}: {
  project: DawProject;
  onClose: () => void;
  onRename: (name: string) => void;
  onDuplicate: () => void;
  /** "Save project file", or "Save or share project file" where saving goes through the share sheet */
  saveLabel: string;
  /** When the song was last saved as a file, whether it changed since, and how big the file will be. */
  fileLine: string;
  onSaveFile: () => void;
  /** null where sharing would be the same thing as saving, or the device cannot share such a file */
  onShare: (() => void) | null;
  /** null where there is no Nexus Drive to save to */
  onDrive: (() => void) | null;
  onRestore: (json: string) => void;
  /** lock the song, or change its lock */
  onLock: () => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(project.name);
  const [confirm, setConfirm] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const snapshots = showHistory ? loadSnapshots(project.id) : [];
  const commit = () => {
    const next = name.trim().slice(0, 60);
    if (next && next !== project.name) onRename(next);
  };
  return (
    <Sheet title="Project" onClose={onClose}>
      <label className="dw-field">
        <span>
          <Pencil size={13} /> Name
        </span>
        <input
          className="dw-input"
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              commit();
              onClose();
            }
          }}
        />
      </label>
      <div className="dw-menu-list">
        <button type="button" onClick={onDuplicate}>
          <Copy size={17} /> Duplicate
        </button>
        <button type="button" onClick={onSaveFile} data-daw-save-file>
          <Package size={17} /> {saveLabel}
        </button>
        <p className="dw-menu-hint" data-daw-file-line>
          {fileLine}
        </p>
        {onShare ? (
          <button type="button" onClick={onShare}>
            <Share2 size={17} /> Share project file
          </button>
        ) : null}
        {onDrive ? (
          <button type="button" onClick={onDrive} data-daw-to-drive>
            <CloudUpload size={17} /> Save to Nexus Drive…
          </button>
        ) : null}
        <button type="button" onClick={onLock} data-daw-lock>
          <LockKeyhole size={17} /> {project.lock ? "Change or remove the lock…" : "Lock this song…"}
        </button>
        <button type="button" onClick={() => setShowHistory((v) => !v)} aria-expanded={showHistory}>
          <History size={17} /> History (last 10 saves)
        </button>
        {showHistory ? (
          <div className="dw-history">
            {snapshots.length === 0 ? (
              <p className="dw-dim">No earlier saves yet — history starts with the next autosave.</p>
            ) : (
              snapshots
                .slice()
                .reverse()
                .map((s) => (
                  <div key={s.at} className="dw-history-row">
                    <span>
                      {snapshotLabel(s.at)} · {s.name}
                    </span>
                    <button type="button" className="dw-btn dw-btn-sm" onClick={() => onRestore(s.project)}>
                      Restore
                    </button>
                  </div>
                ))
            )}
            <p className="dw-dim">History holds the project's notes, parts and mix. Recordings live on this device and are shared by every version.</p>
          </div>
        ) : null}
        {confirm ? (
          <div className="dw-confirm">
            <p>Delete “{project.name}” and its recordings? This can’t be undone.</p>
            <button type="button" className="dw-btn dw-btn-danger" onClick={onDelete}>
              Delete project
            </button>
            <button type="button" className="dw-btn" onClick={() => setConfirm(false)}>
              Keep it
            </button>
          </div>
        ) : (
          <button type="button" className="is-danger" onClick={() => setConfirm(true)}>
            <Trash2 size={17} /> Delete…
          </button>
        )}
      </div>
    </Sheet>
  );
}
