"use client";

// 999 Studio — home: start a song (empty, voice, a style starter, an
// audio file or a project bundle) and open, rename, duplicate, back up or
// delete projects. Where projects live (this device vs. the Nexus
// account) is always stated, never implied.

import { useMemo, useRef, useState } from "react";
import { ChevronRight, Cloud, CloudOff, Copy, Download, Ellipsis, FileAudio, FolderOpen, History, KeyRound, LogOut, MicVocal, Package, Palette, Pencil, Plus, RefreshCw, Search, Share2, Trash2, Users, X } from "lucide-react";
import {
  type DawProject,
  TRACK_COLORS,
  cloneRegion,
  contentEndStep,
  createAudioRegion,
  createProject,
  createTrack,
  exportProjectsBundle,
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
import { BUNDLE_EXT, buildBundle, readBundle, safeFileName } from "@/lib/dawExport";
import { LOOP_PACKS, createStarter } from "@/lib/dawLoops";
import type { SharedProject } from "@/lib/dawShare";
import { fxFromPreset } from "@/lib/dawSounds";
import { loadSnapshots, recordSnapshot, snapshotLabel } from "@/lib/dawHistory";
import { getClipBlob, putClipBlob } from "@/lib/dawStore";
import { isConfigured } from "@/lib/supabase";
import { SaveReady, Sheet } from "./DawDialogs";
import { LookSheet } from "./DawLook";
import { JoinCodeSheet } from "./DawShare";
import { type PendingFile, deliverFile } from "./dawUi";

export type CloudState = "local" | "syncing" | "synced" | "offline";

/** Something the app has to tell the person on this screen (a link that didn't work, a preset that was added…). */
export interface HomeNotice {
  text: string;
  error?: boolean;
}

interface Props {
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
  onCreate: (p: DawProject, open?: boolean) => void;
  onUpdate: (p: DawProject) => void;
  onDelete: (id: string) => void;
  onSignOut: () => void;
}

const CLOUD_TEXT: Record<CloudState, { label: string; detail: string }> = {
  local: { label: "On this device", detail: "Projects and recordings are stored on this device. Use a project bundle to move one to another device." },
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

export default function DawProjects({ projects, shared, loading, engine, userEmail, cloud, notice, opening, onDismissNotice, onSyncNow, onOpen, onOpenShared, onJoinCode, onCreate, onUpdate, onDelete, onSignOut }: Props) {
  const [query, setQuery] = useState("");
  const [joining, setJoining] = useState(false);
  const [looking, setLooking] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingFile | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const audioRef = useRef<HTMLInputElement | null>(null);
  const bundleRef = useRef<HTMLInputElement | null>(null);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = [...projects].sort((a, b) => b.updatedAt - a.updatedAt);
    return q ? list.filter((p) => p.name.toLowerCase().includes(q)) : list;
  }, [projects, query]);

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
      }
      onCreate(fitLength(p), true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That file couldn't be imported.");
    } finally {
      setBusy(null);
    }
  };

  /** Open a project bundle (.999studio.zip, with recordings) or a project file (.json, one song or many). */
  const importBundle = async (file: File) => {
    setError(null);
    setNote(null);
    setBusy("Opening the project…");
    try {
      const { projects: incoming, clips, skipped } = await readBundle(new Uint8Array(await file.arrayBuffer()));
      for (const c of clips) await putClipBlob(c.id, new Blob([c.data as BlobPart]));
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
      setError(err instanceof Error ? err.message : "That file couldn't be opened.");
    } finally {
      setBusy(null);
    }
  };

  /** Every project in one .json file (added in 1.98.0). Parts, notes and mixes travel; recordings don't. */
  const exportAll = async () => {
    if (!projects.length) return;
    setError(null);
    const blob = new Blob([exportProjectsBundle(projects)], { type: "application/json" });
    const name = "999-studio-projects.json";
    const done = (await deliverFile(blob, name)) === "saved";
    setPending(done ? null : { blob, name });
    setNote(`${projects.length} project${projects.length === 1 ? "" : "s"} in ${name}. Recordings aren't in this file. To move those, save a project bundle from a project's menu.`);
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

  const backup = async (p: DawProject) => {
    setBusy("Packing the project…");
    try {
      const clips: { id: string; data: Uint8Array }[] = [];
      for (const id of projectClipIds(p)) {
        const blob = await getClipBlob(id);
        if (blob) clips.push({ id, data: new Uint8Array(await blob.arrayBuffer()) });
      }
      const blob = new Blob([buildBundle(p, clips).buffer as ArrayBuffer], { type: "application/zip" });
      const name = `${safeFileName(p.name)}.${BUNDLE_EXT}`;
      setPending((await deliverFile(blob, name)) === "saved" ? null : { blob, name });
    } catch {
      setError("The project bundle couldn't be created.");
    } finally {
      setBusy(null);
    }
  };

  /** Share one project as a JSON file through the system share sheet (1.106.0). */
  const shareProject = async (p: DawProject) => {
    setError(null);
    const name = `${safeFileName(p.name)}.999studio.json`;
    const blob = new Blob([exportProjectsBundle([p])], { type: "application/json" });
    try {
      const file = new File([blob], name, { type: "application/json" });
      if (typeof navigator !== "undefined" && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: p.name });
        setNote(`Shared “${p.name}”. Whoever gets the file can import it in 999 Studio — recordings stay on this device, so takes travel only in a project bundle.`);
        return;
      }
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return;
      /* fall through to download */
    }
    setPending((await deliverFile(blob, name)) === "saved" ? null : { blob, name });
    setNote(`Saved “${name}”. Send it to a friend — they import it in 999 Studio. Recordings aren't in this file.`);
  };

  /** Restore a history snapshot; the current state is snapshotted first, so a restore can itself be undone. */
  const restoreSnapshot = (p: DawProject, projectJson: string) => {
    const restored = parseProject(projectJson);
    if (!restored || restored.id !== p.id) {
      setError("That history entry couldn't be read.");
      return;
    }
    recordSnapshot(p.id, p.name, JSON.stringify(p));
    onUpdate({ ...restored, updatedAt: Date.now() });
    setNote(`Restored “${p.name}” from its history. The version you just left is in the history too.`);
  };

  const menuProject = projects.find((p) => p.id === menuId) ?? null;
  const cloudText = CLOUD_TEXT[cloud];

  return (
    <div className="dw-home">
      <header className="dw-home-top">
        <div className="dw-logo" aria-label="999 Studio">
          <span className="dw-logo-999">999</span>
          <span className="dw-logo-word">Studio</span>
        </div>
        <div className="dw-home-acct">
          <button type="button" className={`dw-cloud is-${cloud}`} onClick={onSyncNow} title={cloudText.detail} disabled={cloud === "syncing"}>
            {cloud === "local" || cloud === "offline" ? <CloudOff size={15} /> : cloud === "syncing" ? <RefreshCw size={15} className="dw-spin" /> : <Cloud size={15} />}
            <span>{cloudText.label}</span>
          </button>
          <span className="dw-home-email" title={userEmail}>
            {userEmail}
          </span>
          <button type="button" className="dw-ibtn" onClick={() => setLooking(true)} aria-label="Look and motion" title="Look and motion">
            <Palette size={17} />
          </button>
          <button type="button" className="dw-ibtn" onClick={onSignOut} aria-label="Sign out" title="Sign out">
            <LogOut size={17} />
          </button>
        </div>
      </header>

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
            <span>A bundle or an exported .json</span>
          </button>
        </div>
        {/* where there is no Nexus account behind the studio there are no shared songs: no way in to offer */}
        {isConfigured ? (
          <button type="button" className="dw-join-row" onClick={() => setJoining(true)} disabled={!!opening}>
            <KeyRound size={20} />
            <span>
              <strong>Join with a code</strong>
              <small>Six digits from a friend put you on their song</small>
            </span>
            <ChevronRight size={18} />
          </button>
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
            <button type="button" className="dw-btn dw-btn-sm" onClick={() => void exportAll()} disabled={projects.length === 0 || !!busy} title="Every project in one .json file, without recordings">
              <Download size={15} /> Export all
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
              <article key={p.id} className="dw-card">
                <button type="button" className="dw-card-open" onClick={() => onOpen(p.id)} aria-label={`Open ${p.name}`}>
                  <Thumb project={p} />
                  <span className="dw-card-name">{p.name}</span>
                  <span className="dw-card-meta">
                    {p.bpm} bpm, {keyLabel(p.root, p.scale)}, {p.tracks.length} track{p.tracks.length === 1 ? "" : "s"}
                  </span>
                  <span className="dw-card-date">Edited {ago(p.updatedAt)}</span>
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
              </article>
            ))}
          </div>
        </section>
      ) : null}

      <footer className="dw-home-foot">
        <p>{cloudText.detail}</p>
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
        accept=".zip,.json,application/zip,application/json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void importBundle(file);
        }}
      />

      {joining ? <JoinCodeSheet onJoin={onJoinCode} onClose={() => setJoining(false)} /> : null}
      {looking ? <LookSheet onClose={() => setLooking(false)} /> : null}

      {menuProject ? (
        <ProjectMenu
          project={menuProject}
          onClose={() => setMenuId(null)}
          onRename={(name) => onUpdate({ ...menuProject, name, updatedAt: Date.now() })}
          onDuplicate={() => {
            duplicate(menuProject);
            setMenuId(null);
          }}
          onBackup={() => {
            void backup(menuProject);
            setMenuId(null);
          }}
          onShare={() => {
            void shareProject(menuProject);
            setMenuId(null);
          }}
          onRestore={(json) => {
            restoreSnapshot(menuProject, json);
            setMenuId(null);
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

function ProjectMenu({ project, onClose, onRename, onDuplicate, onBackup, onShare, onRestore, onDelete }: { project: DawProject; onClose: () => void; onRename: (name: string) => void; onDuplicate: () => void; onBackup: () => void; onShare: () => void; onRestore: (json: string) => void; onDelete: () => void }) {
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
        <button type="button" onClick={onShare}>
          <Share2 size={17} /> Share project file
        </button>
        <button type="button" onClick={onBackup}>
          <Package size={17} /> Save a project bundle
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
