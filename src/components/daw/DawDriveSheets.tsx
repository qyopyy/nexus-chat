"use client";

// 999 Studio and Nexus Drive (1.110.0) — the sheets: opening something from
// Drive, one song's copy there, and backing every song up.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Archive, CloudUpload, Download, FileAudio, FolderOpen, Package, RefreshCw, Search } from "lucide-react";
import type { DawProject } from "@/lib/daw";
import { type DriveSaved, fetchFromDrive, isDriveCancel, listDrive, songCopies } from "@/lib/dawDrive";
import { type DriveEntry, type StudioFile, ago, copyLine, copyState, openable } from "@/lib/dawDriveRules";
import { BACKUP_FILE_EXT, PROJECT_FILE_EXT, formatBytes, writeProjectFile } from "@/lib/dawProjectFile";
import { clipsFrom, leftOutNote } from "@/lib/dawCloud";
import { getMeta, setMeta } from "@/lib/dawStore";
import { NEXUS_RELEASE } from "@/lib/releaseNotes";
import { Sheet } from "./DawDialogs";
import { DriveProgress, DriveResult, useDriveSave } from "./DawDrive";
import { Seg, Switch } from "./Knob";

const said = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

// ---------------------------------------------------------------------------
// "Keep my songs in Drive": a choice per account, kept on the device

const autoKey = (userId: string) => `driveAuto:${userId}`;
export const loadAutoDrive = async (userId: string): Promise<boolean> => (await getMeta<boolean>(autoKey(userId))) === true;
const saveAutoDrive = (userId: string, on: boolean) => setMeta(autoKey(userId), on);

function AutoSwitch({ userId }: { userId: string }) {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let dead = false;
    void loadAutoDrive(userId).then((v) => !dead && setOn(v));
    return () => {
      dead = true;
    };
  }, [userId]);
  if (on === null) return null;
  return (
    <label className="dw-check">
      <Switch
        on={on}
        onChange={(v) => {
          setOn(v);
          void saveAutoDrive(userId, v);
        }}
        label="Keep my songs in Nexus Drive"
      />
      <span>
        Keep my songs in Nexus Drive
        <small>When you close a song you changed, its project file is saved to Drive by itself. On this device only.</small>
      </span>
    </label>
  );
}

// ---------------------------------------------------------------------------
// Opening something

const ICON: Record<StudioFile, typeof Package> = { project: Package, backup: Archive, audio: FileAudio };

export function DriveOpenSheet({ userId, only = "all", onPick, onClose }: { userId: string; only?: "all" | "audio"; onPick: (file: File, entry: DriveEntry) => void; onClose: () => void }) {
  const [files, setFiles] = useState<DriveEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<"songs" | "audio" | null>(null);
  const [getting, setGetting] = useState<{ id: string; ratio: number } | null>(null);
  const ctl = useRef<AbortController | null>(null);
  useEffect(() => () => ctl.current?.abort(), []);

  const load = useCallback(() => {
    setError(null);
    setFiles(null);
    listDrive(userId).then(setFiles, (e) => {
      setFiles([]);
      setError(said(e, "Your Nexus Drive couldn’t be read. Try again in a moment."));
    });
  }, [userId]);
  useEffect(load, [load]);

  const all = useMemo(() => openable(files ?? [], query, only), [files, query, only]);
  const songs = all.filter((x) => x.as !== "audio");
  const sounds = all.filter((x) => x.as === "audio");
  const tab = only === "audio" ? "audio" : (picked ?? (songs.length || !sounds.length ? "songs" : "audio"));
  const shown = tab === "songs" ? songs : sounds;

  const open = async (entry: DriveEntry) => {
    if (getting) return;
    const c = new AbortController();
    ctl.current = c;
    setError(null);
    setGetting({ id: entry.id, ratio: 0 });
    try {
      const file = await fetchFromDrive(entry, { signal: c.signal, onProgress: (got, total) => setGetting({ id: entry.id, ratio: total > 0 ? got / total : 0 }) });
      onPick(file, entry);
    } catch (e) {
      if (!isDriveCancel(e)) setError(said(e, "That file couldn’t be opened. Try again."));
    } finally {
      setGetting(null);
    }
  };

  return (
    <Sheet title={only === "audio" ? "Add audio from Nexus Drive" : "Open from Nexus Drive"} onClose={onClose} wide>
      <div className="dw-drive" data-drive-open>
        {only === "all" ? (
          <Seg<"songs" | "audio">
            value={tab}
            onChange={setPicked}
            label="What to show"
            options={[
              { id: "songs", label: `Songs${files ? ` (${songs.length})` : ""}` },
              { id: "audio", label: `Audio${files ? ` (${sounds.length})` : ""}` },
            ]}
          />
        ) : null}
        {files && (files.length > 8 || query) ? (
          <label className="dw-search dw-people-search">
            <Search size={15} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your Drive" aria-label="Search your Drive" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
          </label>
        ) : null}
        {files === null ? (
          <p className="dw-busy" role="status">
            <span className="dw-spinner" />
            Looking in your Nexus Drive…
          </p>
        ) : shown.length === 0 && !error ? (
          <p className="dw-dim dw-drive-empty">
            {query
              ? "Nothing in your Drive matches that."
              : tab === "songs"
                ? `No songs in your Drive yet. Save one from its ⋯ menu with Save to Nexus Drive, or upload a .${PROJECT_FILE_EXT} file in Nexus Drive.`
                : "No audio in your Drive yet. Export a song to Nexus Drive, or upload a WAV, MP3 or M4A there."}
          </p>
        ) : (
          <ul className="dw-drive-list" aria-label={tab === "songs" ? "Songs in your Drive" : "Audio in your Drive"}>
            {shown.map(({ file, as }) => {
              const Icon = ICON[as];
              const now = getting?.id === file.id;
              return (
                <li key={file.id}>
                  <button type="button" onClick={() => void open(file)} disabled={!!getting} data-drive-file={file.name}>
                    <Icon size={20} />
                    <span>
                      <strong>{file.name}</strong>
                      <small>
                        {now ? `Opening… ${Math.round(getting.ratio * 100)}%` : `${file.folder || "Drive"}, ${formatBytes(file.bytes)}, ${ago(Date.now() - file.at)}`}
                      </small>
                      {now ? (
                        <span className="dw-drive-bar">
                          <i style={{ transform: `scaleX(${getting.ratio})` }} />
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {error ? (
          <>
            <p className="dw-error">{error}</p>
            <button type="button" className="dw-btn dw-btn-sm" onClick={load}>
              <RefreshCw size={15} /> Try again
            </button>
          </>
        ) : null}
        <p className="dw-dim">{only === "audio" ? "The file is copied into your song. What you do here never changes the one in Drive." : "A song from Drive opens as a new song. What you have here is never replaced."}</p>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// One song's copy in Drive

export function DriveSongSheet({ project, userId, toPack, onClose }: { project: DawProject; userId: string; /** the song as it goes into the file, when that isn't `project`: a locked one that is open stays sealed */ toPack?: () => Promise<DawProject>; onClose: () => void }) {
  const [copy, setCopy] = useState<DriveEntry | null | undefined>(undefined);
  const [packing, setPacking] = useState(false);
  const [done, setDone] = useState<DriveSaved | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { job, save } = useDriveSave(userId);
  const busy = packing || !!job;

  useEffect(() => {
    let dead = false;
    songCopies(userId, project.id).then(
      (list) => !dead && setCopy(list[0] ?? null),
      () => !dead && setCopy(null),
    );
    return () => {
      dead = true;
    };
  }, [userId, project.id]);

  const run = async () => {
    if (busy) return;
    setError(null);
    setNote(null);
    setDone(null);
    setPacking(true);
    try {
      const written = await writeProjectFile(toPack ? await toPack() : project, { getClip: clipsFrom(userId), appVersion: NEXUS_RELEASE.version });
      setPacking(false);
      const gone = written.manifest.missing.length;
      // One that lacks a recording never takes the place of an earlier copy: that may have it.
      const beside = gone > 0 && !!copy;
      const saved = await save({ blob: written.blob, name: written.name, what: "project", title: project.name, song: beside ? undefined : { id: project.id, version: project.updatedAt } });
      if (!saved) return;
      setDone(saved);
      if (!beside) setCopy(saved.file);
      if (gone) setNote(`${leftOutNote(gone, "file")}${beside ? " Your earlier copy is still there beside it." : ""}`);
    } catch (e) {
      setError(said(e, "The song couldn’t be saved to Nexus Drive. Try again."));
    } finally {
      setPacking(false);
    }
  };

  const state = copy === undefined ? null : copyState(copy, project.updatedAt);
  return (
    <Sheet title="Save to Nexus Drive" onClose={busy ? () => undefined : onClose}>
      <div className="dw-form" data-drive-song>
        <p className="dw-dim">
          “{project.name}” with every recording in it, as one .{PROJECT_FILE_EXT} file in your Drive. Open it on any device that has 999 Studio, or keep it as a backup.
        </p>
        {!done ? <p data-drive-state>{state === null ? "Looking in your Nexus Drive…" : copyLine(copy, project.updatedAt, Date.now())}</p> : null}
        {packing ? (
          <p className="dw-busy" role="status">
            <span className="dw-spinner" />
            Packing the project…
          </p>
        ) : null}
        {job ? <DriveProgress job={job} /> : null}
        {done && !busy ? <DriveResult key={done.file.id} done={done} /> : null}
        {note ? <p className="dw-notice">{note}</p> : null}
        {error ? <p className="dw-error">{error}</p> : null}
        {!done && !busy ? (
          <button type="button" className="dw-btn dw-btn-primary dw-btn-big" onClick={() => void run()} data-drive-save>
            <CloudUpload size={17} /> {state === "changed" ? "Update the copy in Drive" : state === "current" ? "Save again" : "Save to Nexus Drive"}
          </button>
        ) : null}
        <AutoSwitch userId={userId} />
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Every song at once

export function BackupSheet({ userId, songs, onDevice, onDrive, onClose }: { userId: string; songs: number; onDevice: () => void; onDrive: () => void; onClose: () => void }) {
  return (
    <Sheet title="Back up all songs" onClose={onClose}>
      <div className="dw-form" data-backup-sheet>
        <p className="dw-dim">
          {songs === 1 ? "Your song" : `All ${songs} songs`} and every recording in one .{BACKUP_FILE_EXT} file. Opening it brings them all back.
        </p>
        <div className="dw-add-list">
          <button type="button" className="dw-add" onClick={onDevice} data-backup-to="device">
            <Download size={22} />
            <span>
              <strong>To this device</strong>
              <small>Any size. Keep the file wherever you like.</small>
            </span>
          </button>
          <button type="button" className="dw-add" onClick={onDrive} data-backup-to="drive">
            <CloudUpload size={22} />
            <span>
              <strong>To Nexus Drive</strong>
              <small>Up to 50 MB in one file. With more recordings than that, save the songs one by one.</small>
            </span>
          </button>
        </div>
        <AutoSwitch userId={userId} />
      </div>
    </Sheet>
  );
}

export { FolderOpen as DriveIcon };
