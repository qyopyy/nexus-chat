"use client";

// 999 Studio — projects home: create, open, rename, duplicate, delete.
// Projects are stored on this device (see dawStore.ts) and the screen
// says so — nothing here pretends to be cloud storage.

import { useRef, useState } from "react";
import {
  NOTE_NAMES,
  SCALES,
  SCALE_IDS,
  type DawProject,
  type ScaleId,
  clampBpm,
  createProject,
  exportProjectsBundle,
  loopDurSec,
  parseProjectsBundle,
  totalSteps,
  uid,
} from "@/lib/daw";

function downloadJson(filename: string, text: string) {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface Props {
  projects: DawProject[];
  userEmail: string;
  onOpen: (id: string) => void;
  onCreate: (p: DawProject) => void;
  onReplace: (projects: DawProject[]) => void;
  onSignOut: () => void;
}

export default function DawProjects({ projects, userEmail, onOpen, onCreate, onReplace, onSignOut }: Props) {
  const [name, setName] = useState("");
  const [bpm, setBpm] = useState(140);
  const [root, setRoot] = useState(9); // A
  const [scale, setScale] = useState<ScaleId>("minor");
  const [bars, setBars] = useState(4);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  // 1.98.0: export / import project bundles as JSON. Patterns, notes
  // and mixer settings travel; recorded audio takes stay on the device
  // that recorded them (their blobs are in that device's storage).
  const exportOne = (p: DawProject) => downloadJson(`${p.name.replace(/[^\w-]+/g, "-").slice(0, 40) || "999-project"}.999.json`, exportProjectsBundle([p]));
  const exportAll = () => downloadJson("999-studio-projects.json", exportProjectsBundle(projects));
  const importFile = (file: File) => {
    if (file.size > 8 * 1024 * 1024) {
      setImportMsg("That file is too big (8 MB max).");
      return;
    }
    void file.text().then((text) => {
      const res = parseProjectsBundle(text);
      if (!res || res.projects.length === 0) {
        setImportMsg("Couldn't read any 999 Studio projects from that file.");
        return;
      }
      onReplace([...res.projects, ...projects]);
      setImportMsg(
        `Imported ${res.projects.length} project${res.projects.length === 1 ? "" : "s"}${res.skipped ? ` (${res.skipped} skipped)` : ""}. Recorded audio takes don't travel in the file — they stay on the device that recorded them.`,
      );
    });
  };

  const create = () => {
    const p = createProject(name || "Untitled 999", bpm, root, scale, bars);
    setName("");
    onCreate(p);
  };

  const duplicate = (p: DawProject) => {
    const copy: DawProject = {
      ...JSON.parse(JSON.stringify(p)),
      id: uid("prj"),
      name: `${p.name} (copy)`.slice(0, 60),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    onReplace([copy, ...projects]);
  };

  const remove = (p: DawProject) => {
    onReplace(projects.filter((x) => x.id !== p.id));
    setConfirmDeleteId(null);
  };

  const commitRename = (p: DawProject) => {
    const next = renameText.trim();
    if (next) {
      onReplace(projects.map((x) => (x.id === p.id ? { ...x, name: next.slice(0, 60), updatedAt: Date.now() } : x)));
    }
    setRenamingId(null);
  };

  return (
    <div className="daw-home">
      <header className="daw-home-head">
        <div className="daw-logo-lockup daw-logo-left">
          <span className="daw-logo-999">999</span>
          <span className="daw-logo-word">STUDIO</span>
        </div>
        <div className="daw-home-user">
          <span className="daw-dim">{userEmail}</span>
          <button className="daw-btn daw-btn-ghost" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </header>

      <section className="daw-card daw-new-card">
        <h2 className="daw-h2">New Project</h2>
        <div className="daw-new-grid">
          <label className="daw-field daw-field-wide">
            <span>Project name</span>
            <input
              className="daw-input"
              placeholder="Midnight freestyle"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
            />
          </label>
          <label className="daw-field">
            <span>BPM — {bpm}</span>
            <input type="range" min={40} max={240} value={bpm} onChange={(e) => setBpm(clampBpm(Number(e.target.value)))} className="daw-range" />
          </label>
          <label className="daw-field">
            <span>Key</span>
            <select className="daw-input" value={root} onChange={(e) => setRoot(Number(e.target.value))}>
              {NOTE_NAMES.map((n, i) => (
                <option key={n} value={i}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="daw-field">
            <span>Scale</span>
            <select className="daw-input" value={scale} onChange={(e) => setScale(e.target.value as ScaleId)}>
              {SCALE_IDS.map((id) => (
                <option key={id} value={id}>
                  {SCALES[id].label}
                </option>
              ))}
            </select>
          </label>
          <label className="daw-field">
            <span>Loop bars</span>
            <select className="daw-input" value={bars} onChange={(e) => setBars(Number(e.target.value))}>
              {[1, 2, 3, 4, 6, 8].map((b) => (
                <option key={b} value={b}>
                  {b} {b === 1 ? "bar" : "bars"}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button className="daw-btn daw-btn-red daw-btn-big" onClick={create}>
          + New Project
        </button>
      </section>

      <h2 className="daw-h2 daw-projects-title">Your projects</h2>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 12 }}>
        <button className="daw-btn daw-btn-ghost" onClick={exportAll} disabled={projects.length === 0}>
          Export all (.json)
        </button>
        <button className="daw-btn daw-btn-ghost" onClick={() => importRef.current?.click()}>
          Import projects
        </button>
        <input
          ref={importRef}
          type="file"
          hidden
          accept=".json,application/json"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) importFile(f);
          }}
        />
        <span className="daw-dim">Move beats between devices or share them — patterns and mixer travel; recorded takes stay on the device that recorded them.</span>
      </div>
      {importMsg && (
        <p className="daw-dim" role="status" style={{ marginBottom: 12 }}>
          {importMsg}
        </p>
      )}
      {projects.length === 0 ? (
        <p className="daw-dim">No projects yet — create your first one above.</p>
      ) : (
        <div className="daw-project-list">
          {projects.map((p) => (
            <article key={p.id} className="daw-card daw-project-card">
              <button className="daw-project-main" onClick={() => onOpen(p.id)}>
                <span className="daw-project-name">{p.name}</span>
                <span className="daw-dim">
                  {p.bpm} BPM · {NOTE_NAMES[p.root]} {SCALES[p.scale].label} · {p.bars} bars · {p.tracks.length} tracks ·{" "}
                  {loopDurSec(p).toFixed(1)}s loop · {totalSteps(p)} steps
                </span>
                <span className="daw-dim daw-project-date">
                  Edited {new Date(p.updatedAt).toLocaleDateString()} {new Date(p.updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </span>
              </button>
              <div className="daw-project-actions">
                {renamingId === p.id ? (
                  <>
                    <input
                      className="daw-input daw-rename-input"
                      value={renameText}
                      onChange={(e) => setRenameText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") commitRename(p);
                        if (e.key === "Escape") setRenamingId(null);
                      }}
                      autoFocus
                      maxLength={60}
                    />
                    <button className="daw-btn daw-btn-red" onClick={() => commitRename(p)}>
                      Save
                    </button>
                    <button className="daw-btn daw-btn-ghost" onClick={() => setRenamingId(null)}>
                      Cancel
                    </button>
                  </>
                ) : confirmDeleteId === p.id ? (
                  <>
                    <span className="daw-error">Delete “{p.name}”?</span>
                    <button className="daw-btn daw-btn-red" onClick={() => remove(p)}>
                      Delete
                    </button>
                    <button className="daw-btn daw-btn-ghost" onClick={() => setConfirmDeleteId(null)}>
                      Keep
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      className="daw-btn daw-btn-ghost"
                      onClick={() => {
                        setRenamingId(p.id);
                        setRenameText(p.name);
                      }}
                    >
                      Rename
                    </button>
                    <button className="daw-btn daw-btn-ghost" onClick={() => duplicate(p)}>
                      Duplicate
                    </button>
                    <button className="daw-btn daw-btn-ghost" onClick={() => exportOne(p)}>
                      Export
                    </button>
                    <button className="daw-btn daw-btn-ghost" onClick={() => setConfirmDeleteId(p.id)}>
                      Delete
                    </button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <footer className="daw-home-foot">
        <p className="daw-credit">Made with love by Nexus Project Team</p>
        <p className="daw-dim">Projects and recordings are stored on this device only.</p>
      </footer>
    </div>
  );
}
