"use client";

// 999 Studio — the studio screen: transport, track list + timeline,
// bottom panel switcher (Pads / Keys / Editor / Mixer / Effects / Rec).
// Playback runs on the DawEngine lookahead scheduler; this component
// owns the project state and persists every edit to device storage.

import { useCallback, useEffect, useRef, useState } from "react";
import {
  NOTE_NAMES,
  SCALES,
  STEPS_PER_BAR,
  type DawProject,
  type DawTrack,
  type TrackKind,
  clampBpm,
  createTrack,
  resizeProject,
  stepDurSec,
  stepToBarBeat,
  totalSteps,
  uid,
  waveformPeaks,
} from "@/lib/daw";
import type { DawEngine } from "@/lib/dawEngine";
import { deleteClipBlob, getClipBlob, putClipBlob } from "@/lib/dawStore";
import { AudioPanel, FxPanel, KeysPanel, MixerPanel, PadsPanel, PianoRoll, type PanelProps } from "./DawPanels";

type Tab = "pads" | "keys" | "editor" | "mixer" | "fx" | "audio";
const STEP_PX = 18;

interface Props {
  project: DawProject;
  engine: DawEngine;
  onSave: (p: DawProject) => void;
  onExit: () => void;
  userEmail: string;
  onSignOut: () => void;
}

const KIND_TAB: Record<TrackKind, Tab> = { drums: "pads", keys: "editor", audio: "audio" };
const KIND_LABEL: Record<TrackKind, string> = { drums: "DRUMS", keys: "KEYS", audio: "AUDIO" };

export default function DawStudio({ project: initial, engine, onSave, onExit, userEmail, onSignOut }: Props) {
  const [project, setProject] = useState<DawProject>(initial);
  const [selectedId, setSelectedId] = useState<string>(initial.tracks[0]?.id ?? "");
  const [tab, setTab] = useState<Tab>(initial.tracks[0] ? KIND_TAB[initial.tracks[0].kind] : "pads");
  const [playing, setPlaying] = useState(false);
  const [playStep, setPlayStep] = useState(0);
  const [pausedStep, setPausedStep] = useState(0);
  const [recording, setRecording] = useState(false);
  const [recError, setRecError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [buffersReady, setBuffersReady] = useState(0);
  const [masterVol, setMasterVol] = useState(0.9);
  const recStartStep = useRef(0);
  const tapsRef = useRef<number[]>([]);
  const projectRef = useRef(project);
  projectRef.current = project;

  const steps = totalSteps(project);
  const selected = project.tracks.find((t) => t.id === selectedId) ?? project.tracks[0];

  const update = useCallback(
    (fn: (p: DawProject) => DawProject) => {
      setProject((prev) => {
        const next = { ...fn(prev), updatedAt: Date.now() };
        onSave(next);
        return next;
      });
    },
    [onSave],
  );

  const updateTrack = useCallback(
    (trackId: string, fn: (t: DawTrack) => DawTrack) => {
      update((p) => ({ ...p, tracks: p.tracks.map((t) => (t.id === trackId ? fn(t) : t)) }));
    },
    [update],
  );

  // Engine wiring
  useEffect(() => {
    engine.setProject(project);
  }, [engine, project]);

  useEffect(() => {
    engine.onStep = (s) => setPlayStep(s);
    return () => {
      engine.onStep = null;
      engine.stop();
    };
  }, [engine]);

  // Load recorded clip buffers from IndexedDB so the timeline + playback have them.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const t of initial.tracks) {
        for (const c of t.clips ?? []) {
          if (engine.buffers.has(c.id)) continue;
          const blob = await getClipBlob(c.id);
          if (blob && !cancelled) {
            try {
              await engine.loadClipBuffer(c.id, blob);
            } catch {
              /* undecodable take — clip stays silent, waveform shows the name */
            }
          }
        }
      }
      if (!cancelled) setBuffersReady((n) => n + 1);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine]);

  const togglePlay = useCallback(() => {
    if (playing) {
      engine.stop();
      setPausedStep(Math.floor(engine.positionSteps()));
      setPlaying(false);
    } else {
      engine.start(pausedStep);
      setPlaying(true);
    }
  }, [engine, playing, pausedStep]);

  const stopAll = useCallback(() => {
    engine.stop();
    setPlaying(false);
    setPausedStep(0);
    setPlayStep(0);
  }, [engine]);

  const seek = (step: number) => {
    setPausedStep(step);
    setPlayStep(step);
    if (playing) engine.start(step);
  };

  const tapTempo = () => {
    const now = performance.now();
    const taps = [...tapsRef.current.filter((t) => now - t < 2200), now];
    tapsRef.current = taps;
    if (taps.length >= 3) {
      const intervals: number[] = [];
      for (let i = 1; i < taps.length; i++) intervals.push(taps[i] - taps[i - 1]);
      const avg = intervals.reduce((a, b) => a + b, 0) / intervals.length;
      update((p) => ({ ...p, bpm: clampBpm(60000 / avg) }));
    }
  };

  const toggleRecord = useCallback(async () => {
    if (!selected || selected.kind !== "audio") return;
    if (recording) {
      try {
        const { blob, buffer, durationSec } = await engine.stopRecording();
        const clipId = uid("clp");
        await putClipBlob(clipId, blob);
        engine.buffers.set(clipId, buffer);
        const takeNo = (selected.clips?.length ?? 0) + 1;
        updateTrack(selected.id, (t) => ({
          ...t,
          clips: [
            ...(t.clips ?? []),
            { id: clipId, name: `Take ${takeNo}`, startStep: recStartStep.current, durationSec, transpose: 0 },
          ],
        }));
        setBuffersReady((n) => n + 1);
      } catch (err) {
        setRecError(err instanceof Error ? err.message : "Recording failed");
      }
      setRecording(false);
      return;
    }
    setRecError(null);
    try {
      recStartStep.current = playing ? Math.floor(engine.positionSteps()) : Math.floor(pausedStep);
      await engine.startRecording();
      setRecording(true);
      if (!playing) {
        engine.start(recStartStep.current);
        setPlaying(true);
      }
    } catch {
      setRecError("Microphone unavailable — check the browser/app mic permission for Nexus.");
    }
  }, [engine, playing, pausedStep, recording, selected, updateTrack]);

  const exportWav = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const blob = await engine.exportWav(projectRef.current);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${projectRef.current.name.replace(/[^\w\- ]+/g, "").trim() || "999-studio"}.wav`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    } finally {
      setExporting(false);
      setShowMenu(false);
    }
  };

  const addTrack = (kind: TrackKind) => {
    const t = createTrack(kind, steps, project.tracks.length);
    update((p) => ({ ...p, tracks: [...p.tracks, t] }));
    setSelectedId(t.id);
    setTab(KIND_TAB[kind]);
    setShowAdd(false);
  };

  const deleteTrack = (id: string) => {
    const track = project.tracks.find((t) => t.id === id);
    for (const c of track?.clips ?? []) {
      engine.buffers.delete(c.id);
      void deleteClipBlob(c.id);
    }
    update((p) => ({ ...p, tracks: p.tracks.filter((t) => t.id !== id) }));
    if (selectedId === id) setSelectedId(project.tracks.find((t) => t.id !== id)?.id ?? "");
  };

  const selectTrack = (t: DawTrack) => {
    setSelectedId(t.id);
    if (selected && KIND_TAB[t.kind] !== tab && (tab === "pads" || tab === "editor" || tab === "audio")) {
      setTab(KIND_TAB[t.kind]);
    } else if (!selected) {
      setTab(KIND_TAB[t.kind]);
    }
  };

  const pos = stepToBarBeat(playing || recording ? playStep : pausedStep);
  const panelProps: PanelProps | null = selected
    ? {
        project,
        track: selected,
        engine,
        updateTrack,
        playStep: playing ? playStep : pausedStep,
        playing,
        recording,
        onToggleRecord: toggleRecord,
      }
    : null;

  const tabs: { id: Tab; label: string; enabled: boolean }[] = [
    { id: "pads", label: "Pads", enabled: selected?.kind === "drums" },
    { id: "keys", label: "Keys", enabled: selected?.kind === "keys" },
    { id: "editor", label: "Editor", enabled: selected?.kind === "keys" },
    { id: "mixer", label: "Mixer", enabled: true },
    { id: "fx", label: "Effects", enabled: !!selected },
    { id: "audio", label: "Rec ●", enabled: selected?.kind === "audio" },
  ];

  return (
    <div className="daw-studio">
      {/* Transport */}
      <header className="daw-transport">
        <button className="daw-btn daw-btn-ghost" onClick={onExit} aria-label="Back to projects">
          ←
        </button>
        <div className="daw-transport-title">
          <input
            className="daw-project-name-input"
            value={project.name}
            maxLength={60}
            onChange={(e) => update((p) => ({ ...p, name: e.target.value }))}
            aria-label="Project name"
          />
          <span className="daw-dim daw-transport-meta">
            {NOTE_NAMES[project.root]} {SCALES[project.scale].label} · {project.bars} bars
          </span>
        </div>
        <div className="daw-transport-controls">
          <button className={`daw-tbtn${playing ? " daw-tbtn-on" : ""}`} onClick={togglePlay} aria-label={playing ? "Pause" : "Play"}>
            {playing ? "❚❚" : "▶"}
          </button>
          <button className="daw-tbtn" onClick={stopAll} aria-label="Stop">
            ■
          </button>
          <button
            className={`daw-tbtn${recording ? " daw-tbtn-rec" : ""}`}
            onClick={() => void toggleRecord()}
            disabled={!selected || selected.kind !== "audio"}
            aria-label="Record on the selected audio track"
            title={selected?.kind === "audio" ? "Record a take on this track" : "Select an audio track to record"}
          >
            ●
          </button>
          <span className="daw-position">
            {pos.bar}.{pos.beat}
          </span>
        </div>
        <div className="daw-bpm">
          <button className="daw-btn daw-btn-ghost daw-bpm-tap" onClick={tapTempo}>
            TAP
          </button>
          <input
            className="daw-bpm-input"
            type="number"
            min={40}
            max={240}
            value={project.bpm}
            onChange={(e) => update((p) => ({ ...p, bpm: clampBpm(Number(e.target.value) || 120) }))}
            aria-label="BPM"
          />
          <span className="daw-dim">BPM</span>
        </div>
        <label className="daw-bars-select">
          <span className="daw-dim">Bars</span>
          <select
            className="daw-input daw-input-sm"
            value={project.bars}
            onChange={(e) => update((p) => resizeProject(p, Number(e.target.value)))}
          >
            {[1, 2, 3, 4, 6, 8].map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
        <label className="daw-master-vol">
          <span className="daw-dim">Master</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(masterVol * 100)}
            onChange={(e) => {
              const v = Number(e.target.value) / 100;
              setMasterVol(v);
              engine.setMasterVolume(v);
            }}
            className="daw-range"
          />
        </label>
        <div className="daw-menu-wrap">
          <button className="daw-btn daw-btn-ghost" onClick={() => setShowMenu((s) => !s)} aria-label="Studio menu">
            ☰
          </button>
          {showMenu ? (
            <div className="daw-menu">
              <button onClick={() => void exportWav()}>{exporting ? "Rendering…" : "Export WAV (loop)"}</button>
              <button
                onClick={() => {
                  setShowMenu(false);
                  onExit();
                }}
              >
                Projects
              </button>
              <div className="daw-menu-sep" />
              <span className="daw-dim daw-menu-user">{userEmail}</span>
              <span className="daw-dim daw-menu-about">999 Studio · Made with love by Nexus Project Team</span>
              <button onClick={onSignOut}>Sign out</button>
            </div>
          ) : null}
        </div>
      </header>

      {recError ? <p className="daw-error daw-rec-error">{recError}</p> : null}
      {recording ? <p className="daw-rec-banner">● Recording on {selected?.name} — the take lands at bar {Math.floor(recStartStep.current / STEPS_PER_BAR) + 1}</p> : null}

      {/* Timeline */}
      <section className="daw-timeline-wrap">
        <div className="daw-timeline-scroll">
          <div className="daw-timeline" style={{ width: 118 + steps * STEP_PX }}>
            <div className="daw-ruler">
              <span className="daw-ruler-corner">TRACKS</span>
              {Array.from({ length: steps }, (_, s) =>
                s % STEPS_PER_BAR === 0 ? (
                  <button
                    key={s}
                    className="daw-ruler-bar"
                    style={{ left: 118 + s * STEP_PX, width: STEPS_PER_BAR * STEP_PX }}
                    onClick={() => seek(s)}
                  >
                    {s / STEPS_PER_BAR + 1}
                  </button>
                ) : null,
              )}
            </div>
            {project.tracks.map((t) => (
              <div key={t.id} className={`daw-track-row${selected?.id === t.id ? " daw-track-sel" : ""}`}>
                <div className="daw-track-head" style={{ borderLeftColor: t.color }} onClick={() => selectTrack(t)}>
                  <span className="daw-track-name">{t.name}</span>
                  <span className="daw-track-kind">{KIND_LABEL[t.kind]}</span>
                  <span className="daw-track-btns">
                    <button
                      className={`daw-ms${t.mute ? " daw-ms-mute" : ""}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        updateTrack(t.id, (x) => ({ ...x, mute: !x.mute }));
                      }}
                    >
                      M
                    </button>
                    <button
                      className={`daw-ms${t.solo ? " daw-ms-solo" : ""}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        updateTrack(t.id, (x) => ({ ...x, solo: !x.solo }));
                      }}
                    >
                      S
                    </button>
                    <button
                      className="daw-ms daw-track-del"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteTrack(t.id);
                      }}
                      aria-label={`Delete ${t.name}`}
                    >
                      ×
                    </button>
                  </span>
                </div>
                <div className="daw-lane" onClick={() => selectTrack(t)}>
                  <LaneContent track={t} project={project} engine={engine} buffersReady={buffersReady} />
                </div>
              </div>
            ))}
            <div
              className="daw-playhead"
              style={{ left: 118 + (playing || recording ? playStep : pausedStep) * STEP_PX, display: project.tracks.length ? undefined : "none" }}
            />
          </div>
        </div>
        <div className="daw-add-track">
          {showAdd ? (
            <>
              <button className="daw-btn daw-btn-dark" onClick={() => addTrack("drums")}>
                + Drums
              </button>
              <button className="daw-btn daw-btn-dark" onClick={() => addTrack("keys")}>
                + Keys
              </button>
              <button className="daw-btn daw-btn-dark" onClick={() => addTrack("audio")}>
                + Audio
              </button>
              <button className="daw-btn daw-btn-ghost" onClick={() => setShowAdd(false)}>
                Cancel
              </button>
            </>
          ) : (
            <button className="daw-btn daw-btn-ghost" onClick={() => setShowAdd(true)}>
              + Add track
            </button>
          )}
        </div>
      </section>

      {/* Bottom panel */}
      <section className="daw-panel">
        <nav className="daw-tabs">
          {tabs.map((t) => (
            <button
              key={t.id}
              className={`daw-tab${tab === t.id ? " daw-tab-on" : ""}`}
              disabled={!t.enabled}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
          {selected ? <span className="daw-tab-track">{selected.name}</span> : null}
        </nav>
        <div className="daw-panel-body">
          {panelProps ? (
            tab === "pads" && selected?.kind === "drums" ? (
              <PadsPanel {...panelProps} />
            ) : tab === "keys" && selected?.kind === "keys" ? (
              <KeysPanel {...panelProps} />
            ) : tab === "editor" && selected?.kind === "keys" ? (
              <PianoRoll {...panelProps} />
            ) : tab === "mixer" ? (
              <MixerPanel {...panelProps} />
            ) : tab === "fx" ? (
              <FxPanel {...panelProps} />
            ) : tab === "audio" && selected?.kind === "audio" ? (
              <AudioPanel {...panelProps} />
            ) : (
              <div className="daw-panel-empty">
                <p className="daw-dim">
                  {selected
                    ? `The ${tab} panel works with ${selected.kind === "audio" ? "an audio" : selected.kind} track — pick a track above or add one.`
                    : "Add a track to get started."}
                </p>
              </div>
            )
          ) : (
            <div className="daw-panel-empty">
              <p className="daw-dim">No tracks yet — add a Drums, Keys or Audio track to start making something.</p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------

function LaneContent({
  track,
  project,
  engine,
  buffersReady,
}: {
  track: DawTrack;
  project: DawProject;
  engine: DawEngine;
  buffersReady: number;
}) {
  const steps = totalSteps(project);
  if (track.kind === "drums" && track.steps) {
    return (
      <div className="daw-lane-drums">
        {Array.from({ length: steps }, (_, s) => {
          const hits = Object.values(track.steps!).filter((row) => row[s]).length;
          return (
            <span
              key={s}
              className={`daw-lane-step${hits ? " daw-lane-step-on" : ""}${s % STEPS_PER_BAR === 0 ? " daw-lane-bar" : ""}`}
              style={hits ? { background: track.color, opacity: 0.35 + Math.min(0.65, hits * 0.22) } : undefined}
            />
          );
        })}
      </div>
    );
  }
  if (track.kind === "keys" && track.notes) {
    const pitches = track.notes.map((n) => n.pitch);
    const lo = pitches.length ? Math.min(...pitches) : 45;
    const hi = pitches.length ? Math.max(...pitches) : 69;
    const span = Math.max(1, hi - lo);
    return (
      <div className="daw-lane-notes">
        {track.notes.map((n) => (
          <span
            key={n.id}
            className="daw-lane-note"
            style={{
              left: n.start * STEP_PX,
              width: Math.max(6, n.length * STEP_PX - 2),
              top: `${((hi - n.pitch) / span) * 70 + 8}%`,
              background: track.color,
            }}
          />
        ))}
      </div>
    );
  }
  if (track.kind === "audio" && track.clips) {
    const stepDur = stepDurSec(project.bpm);
    return (
      <div className="daw-lane-clips">
        {track.clips.map((c) => (
          <ClipBlock key={`${c.id}-${buffersReady}`} clip={c} engine={engine} stepDur={stepDur} color={track.color} />
        ))}
      </div>
    );
  }
  return null;
}

function ClipBlock({
  clip,
  engine,
  stepDur,
  color,
}: {
  clip: NonNullable<DawTrack["clips"]>[number];
  engine: DawEngine;
  stepDur: number;
  color: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const widthSteps = Math.max(2, clip.durationSec / stepDur);
  const width = widthSteps * STEP_PX;

  useEffect(() => {
    const canvas = canvasRef.current;
    const buf = engine.buffers.get(clip.id);
    if (!canvas || !buf) return;
    const w = Math.floor(width);
    const h = 44;
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext("2d");
    if (!g) return;
    const peaks = waveformPeaks(buf.getChannelData(0), Math.max(8, Math.floor(w / 3)));
    g.clearRect(0, 0, w, h);
    g.fillStyle = color;
    const buckets = peaks.length / 2;
    for (let i = 0; i < buckets; i++) {
      const lo = peaks[i * 2];
      const hi = peaks[i * 2 + 1];
      const x = (i / buckets) * w;
      const y1 = (1 - hi) * (h / 2);
      const y2 = (1 - lo) * (h / 2);
      g.fillRect(x, y1, Math.max(1, w / buckets - 0.5), Math.max(1, y2 - y1));
    }
  }, [clip.id, engine, width, color]);

  const loaded = engine.buffers.has(clip.id);
  return (
    <div className="daw-lane-clip" style={{ left: clip.startStep * STEP_PX, width }}>
      {loaded ? <canvas ref={canvasRef} className="daw-clip-wave" /> : <span className="daw-clip-name">{clip.name}</span>}
      <span className="daw-clip-tag">
        {clip.name}
        {clip.transpose ? ` · ${clip.transpose > 0 ? "+" : ""}${clip.transpose} st` : ""}
      </span>
    </div>
  );
}
