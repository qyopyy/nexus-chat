"use client";

// 999 Studio — bottom-panel surfaces: Pads (drum machine + step
// sequencer), Keys (playable synth piano), Editor (piano roll),
// Mixer, Effects and the Audio/Tune panel.

import { useEffect, useRef, useState } from "react";
import {
  DRUMS,
  NOTE_NAMES,
  SCALES,
  STEPS_PER_BAR,
  type DawNote,
  type DawProject,
  type DawTrack,
  type DrumId,
  clamp,
  isInScale,
  noteName,
  totalSteps,
  uid,
} from "@/lib/daw";
import { SYNTH_PRESETS, type DawEngine } from "@/lib/dawEngine";
import { Knob, Fader } from "./Knob";

export interface PanelProps {
  project: DawProject;
  track: DawTrack;
  engine: DawEngine;
  updateTrack: (trackId: string, fn: (t: DawTrack) => DawTrack) => void;
  playStep: number;
  playing: boolean;
  recording?: boolean;
  onToggleRecord?: () => void;
}

// ---------------------------------------------------------------------------
// Pads + step sequencer

export function PadsPanel({ project, track, engine, updateTrack, playStep, playing }: PanelProps) {
  const [hit, setHit] = useState<DrumId | null>(null);
  const steps = totalSteps(project);
  const cur = playing ? Math.floor(playStep) % steps : -1;

  const hitPad = (drum: DrumId) => {
    engine.playDrumNow(track, drum);
    setHit(drum);
    window.setTimeout(() => setHit((h) => (h === drum ? null : h)), 130);
  };

  const toggleStep = (drum: DrumId, step: number) => {
    updateTrack(track.id, (t) => {
      if (!t.steps) return t;
      const rows = { ...t.steps, [drum]: [...t.steps[drum]] };
      rows[drum][step] = !rows[drum][step];
      return { ...t, steps: rows };
    });
  };

  return (
    <div className="daw-panel-scroll">
      <div className="daw-pads">
        {DRUMS.map((d) => (
          <button
            key={d.id}
            className={`daw-pad${hit === d.id ? " daw-pad-hit" : ""}`}
            onPointerDown={() => hitPad(d.id)}
          >
            <span className="daw-pad-name">{d.label}</span>
            <span className="daw-pad-short">{d.short}</span>
          </button>
        ))}
      </div>
      <div className="daw-seq-wrap">
        <div className="daw-seq" style={{ minWidth: steps * 22 + 64 }}>
          <div className="daw-seq-row daw-seq-head">
            <span className="daw-seq-label" />
            {Array.from({ length: steps }, (_, s) => (
              <span key={s} className={`daw-seq-cell daw-seq-num${s === cur ? " daw-seq-now" : ""}${s % STEPS_PER_BAR === 0 ? " daw-seq-bar" : ""}`}>
                {s % 4 === 0 ? (s % STEPS_PER_BAR) / 4 + 1 : ""}
              </span>
            ))}
          </div>
          {DRUMS.map((d) => (
            <div key={d.id} className="daw-seq-row">
              <span className="daw-seq-label">{d.short}</span>
              {Array.from({ length: steps }, (_, s) => {
                const on = track.steps?.[d.id][s] ?? false;
                return (
                  <button
                    key={s}
                    className={`daw-seq-cell${on ? " daw-seq-on" : ""}${s === cur ? " daw-seq-now" : ""}${s % STEPS_PER_BAR === 0 ? " daw-seq-bar" : ""}`}
                    onClick={() => toggleStep(d.id, s)}
                    aria-label={`${d.label} step ${s + 1}`}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <p className="daw-dim daw-panel-hint">Tap pads to play live. Tap the grid to write the pattern — it loops with the track.</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Keys — playable piano + synth controls

const WHITE_OFFSETS = [0, 2, 4, 5, 7, 9, 11];
const BLACK_AFTER: Record<number, number> = { 0: 1, 1: 3, 3: 6, 4: 8, 5: 10 }; // white index → semitone

export function KeysPanel({ project, track, engine, updateTrack }: PanelProps) {
  const knobs = track.knobs ?? { tone: 0.7, attack: 0, release: 0.3, detune: 0 };
  const setKnob = (patch: Partial<typeof knobs>) =>
    updateTrack(track.id, (t) => ({ ...t, knobs: { ...(t.knobs ?? knobs), ...patch } }));

  const octaves = [36, 48, 60, 72]; // C2..B5
  return (
    <div className="daw-panel-scroll">
      <div className="daw-keys-top">
        <div className="daw-presets">
          {SYNTH_PRESETS.map((p) => (
            <button
              key={p.id}
              className={`daw-chip${track.preset === p.id ? " daw-chip-on" : ""}`}
              onClick={() => updateTrack(track.id, (t) => ({ ...t, preset: p.id }))}
            >
              {p.name}
            </button>
          ))}
        </div>
        <div className="daw-knobs">
          <Knob label="Tone" value={knobs.tone} onChange={(v) => setKnob({ tone: v })} format={(v) => `${Math.round(v * 100)}`} />
          <Knob label="Attack" value={knobs.attack} max={0.4} onChange={(v) => setKnob({ attack: v })} format={(v) => `${Math.round(v * 1000)}ms`} />
          <Knob label="Release" value={knobs.release} min={0.05} max={2} onChange={(v) => setKnob({ release: v })} format={(v) => `${v.toFixed(2)}s`} />
          <Knob label="Detune" value={knobs.detune} min={-50} max={50} onChange={(v) => setKnob({ detune: Math.round(v) })} format={(v) => `${Math.round(v)}¢`} />
        </div>
      </div>
      <div className="daw-piano-scroll">
        <div className="daw-piano">
          {octaves.map((base) => (
            <div key={base} className="daw-octave">
              {WHITE_OFFSETS.map((off) => {
                const midi = base + off;
                const inScale = isInScale(midi, project.root, project.scale);
                const isRoot = midi % 12 === project.root;
                return (
                  <button
                    key={midi}
                    className={`daw-key-white${isRoot ? " daw-key-root" : ""}`}
                    onPointerDown={(e) => {
                      (e.target as HTMLElement).setPointerCapture(e.pointerId);
                      engine.noteOn(track, midi);
                    }}
                    onPointerUp={() => engine.noteOff(track, midi)}
                    onPointerCancel={() => engine.noteOff(track, midi)}
                    onPointerEnter={(e) => {
                      if (e.buttons & 1) engine.noteOn(track, midi);
                    }}
                    onPointerLeave={(e) => {
                      if (e.buttons & 1) engine.noteOff(track, midi);
                    }}
                  >
                    {off === 0 ? <span className="daw-key-name">{noteName(midi)}</span> : null}
                    {inScale && off !== 0 ? <span className="daw-key-dot" /> : null}
                  </button>
                );
              })}
              {Object.entries(BLACK_AFTER).map(([wi, semi]) => {
                const midi = base + semi;
                return (
                  <button
                    key={midi}
                    className="daw-key-black"
                    style={{ left: `calc(${(Number(wi) + 1) * (100 / 7)}% - 11px)` }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      (e.target as HTMLElement).setPointerCapture(e.pointerId);
                      engine.noteOn(track, midi);
                    }}
                    onPointerUp={() => engine.noteOff(track, midi)}
                    onPointerCancel={() => engine.noteOff(track, midi)}
                    onPointerEnter={(e) => {
                      if (e.buttons & 1) engine.noteOn(track, midi);
                    }}
                    onPointerLeave={(e) => {
                      if (e.buttons & 1) engine.noteOff(track, midi);
                    }}
                    aria-label={noteName(midi)}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <p className="daw-dim daw-panel-hint">
        Playing in {NOTE_NAMES[project.root]} {SCALES[project.scale].label} — red keys are the root, dotted keys are in scale. Hold and slide for glissando. Write parts in the Editor tab.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Piano roll editor

const CELL_W = 26;
const ROW_H = 18;

export function PianoRoll({ project, track, updateTrack }: PanelProps) {
  const steps = totalSteps(project);
  const notes = track.notes ?? [];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    id: string;
    mode: "move" | "resize";
    startX: number;
    startY: number;
    orig: DawNote;
    moved: boolean;
  } | null>(null);

  const pitches = notes.map((n) => n.pitch);
  const hi = Math.min(96, Math.max(72, ...(pitches.length ? pitches : [60])) + 3);
  const lo = Math.max(24, Math.min(48, ...(pitches.length ? pitches : [60])) - 3);
  const rows = hi - lo + 1;
  const selected = notes.find((n) => n.id === selectedId) ?? null;

  const patchNote = (id: string, patch: Partial<DawNote>) =>
    updateTrack(track.id, (t) => ({
      ...t,
      notes: (t.notes ?? []).map((n) => (n.id === id ? { ...n, ...patch } : n)),
    }));

  const posFromEvent = (e: React.PointerEvent) => {
    const rect = gridRef.current!.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    return { step: clamp(Math.floor(x / CELL_W), 0, steps - 1), pitch: clamp(hi - Math.floor(y / ROW_H), lo, hi) };
  };

  const onGridPointerDown = (e: React.PointerEvent) => {
    if (e.target !== e.currentTarget && !(e.target as HTMLElement).classList.contains("daw-roll-rowshade")) return;
    const { step, pitch } = posFromEvent(e);
    const note: DawNote = { id: uid("nte"), pitch, start: step, length: 2, velocity: 0.9 };
    updateTrack(track.id, (t) => ({ ...t, notes: [...(t.notes ?? []), note] }));
    setSelectedId(note.id);
  };

  const onNotePointerDown = (e: React.PointerEvent, note: DawNote) => {
    e.stopPropagation();
    setSelectedId(note.id);
    const target = e.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    const mode = e.clientX > rect.right - 12 ? "resize" : "move";
    dragRef.current = { id: note.id, mode, startX: e.clientX, startY: e.clientY, orig: { ...note }, moved: false };
    target.setPointerCapture(e.pointerId);
  };

  const onNotePointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dSteps = Math.round((e.clientX - drag.startX) / CELL_W);
    const dPitch = -Math.round((e.clientY - drag.startY) / ROW_H);
    if (dSteps === 0 && dPitch === 0 && drag.mode === "move") return;
    drag.moved = true;
    if (drag.mode === "move") {
      patchNote(drag.id, {
        start: clamp(drag.orig.start + dSteps, 0, steps - 1),
        pitch: clamp(drag.orig.pitch + dPitch, 0, 127),
      });
    } else {
      patchNote(drag.id, { length: clamp(drag.orig.length + dSteps, 1, steps - drag.orig.start) });
    }
  };

  const onNotePointerUp = () => {
    dragRef.current = null;
  };

  const deleteSelected = () => {
    if (!selected) return;
    updateTrack(track.id, (t) => ({ ...t, notes: (t.notes ?? []).filter((n) => n.id !== selected.id) }));
    setSelectedId(null);
  };

  return (
    <div className="daw-panel-scroll">
      <div className="daw-roll-tools">
        <span className="daw-dim">
          {selected
            ? `${noteName(selected.pitch)} · step ${selected.start + 1} · ${selected.length} steps`
            : "Tap an empty cell to add a note. Drag notes to move, drag the right edge to stretch."}
        </span>
        {selected ? (
          <>
            <label className="daw-roll-vel">
              Velocity
              <input
                type="range"
                min={10}
                max={100}
                value={Math.round(selected.velocity * 100)}
                onChange={(e) => patchNote(selected.id, { velocity: Number(e.target.value) / 100 })}
                className="daw-range"
              />
            </label>
            <button className="daw-btn daw-btn-ghost" onClick={deleteSelected}>
              Delete note
            </button>
          </>
        ) : null}
      </div>
      <div className="daw-roll-scroll">
        <div
          ref={gridRef}
          className="daw-roll-grid"
          style={{ width: steps * CELL_W, height: rows * ROW_H }}
          onPointerDown={onGridPointerDown}
        >
          {Array.from({ length: rows }, (_, i) => {
            const pitch = hi - i;
            const inScale = isInScale(pitch, project.root, project.scale);
            const isRoot = pitch % 12 === project.root;
            return (
              <div
                key={pitch}
                className={`daw-roll-rowshade${inScale ? "" : " daw-roll-out"}${isRoot ? " daw-roll-root" : ""}`}
                style={{ top: i * ROW_H, height: ROW_H }}
              >
                {pitch % 12 === 0 ? <span className="daw-roll-pitch">{noteName(pitch)}</span> : null}
              </div>
            );
          })}
          {notes.map((n) => (
            <div
              key={n.id}
              className={`daw-roll-note${n.id === selectedId ? " daw-roll-note-sel" : ""}`}
              style={{
                left: n.start * CELL_W,
                top: (hi - n.pitch) * ROW_H + 1,
                width: Math.max(10, n.length * CELL_W - 2),
                height: ROW_H - 2,
                opacity: 0.45 + n.velocity * 0.55,
              }}
              onPointerDown={(e) => onNotePointerDown(e, n)}
              onPointerMove={onNotePointerMove}
              onPointerUp={onNotePointerUp}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Mixer

export function MixerPanel({ project, engine, updateTrack }: PanelProps) {
  const meterRefs = useRef(new Map<string, HTMLDivElement>());

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      for (const t of project.tracks) {
        const el = meterRefs.current.get(t.id);
        if (el) el.style.width = `${Math.round(engine.getLevel(t.id) * 100)}%`;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, project.tracks.length]);

  return (
    <div className="daw-panel-scroll">
      <div className="daw-mixer">
        {project.tracks.map((t) => (
          <div key={t.id} className="daw-strip">
            <div className="daw-strip-name" style={{ borderColor: t.color }}>
              {t.name}
            </div>
            <div className="daw-meter">
              <div
                className="daw-meter-fill"
                ref={(el) => {
                  if (el) meterRefs.current.set(t.id, el);
                  else meterRefs.current.delete(t.id);
                }}
              />
            </div>
            <Fader value={t.volume} onChange={(v) => updateTrack(t.id, (x) => ({ ...x, volume: v }))} />
            <div className="daw-strip-vol">{Math.round(t.volume * 100)}</div>
            <Knob
              label="Pan"
              size={40}
              value={t.pan}
              min={-1}
              max={1}
              onChange={(v) => updateTrack(t.id, (x) => ({ ...x, pan: v }))}
              format={(v) => (Math.abs(v) < 0.05 ? "C" : v < 0 ? `L${Math.round(-v * 100)}` : `R${Math.round(v * 100)}`)}
            />
            <div className="daw-strip-ms">
              <button
                className={`daw-ms${t.mute ? " daw-ms-mute" : ""}`}
                onClick={() => updateTrack(t.id, (x) => ({ ...x, mute: !x.mute }))}
              >
                M
              </button>
              <button
                className={`daw-ms${t.solo ? " daw-ms-solo" : ""}`}
                onClick={() => updateTrack(t.id, (x) => ({ ...x, solo: !x.solo }))}
              >
                S
              </button>
            </div>
          </div>
        ))}
      </div>
      <p className="daw-dim daw-panel-hint">Meters show the live post-fader level of each track while the loop plays.</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Effects

interface FxDef {
  key: "delay" | "reverb" | "drive" | "chorus";
  title: string;
  blurb: string;
}

const FX_DEFS: FxDef[] = [
  { key: "delay", title: "Delay", blurb: "Dotted-8th echoes, synced to the project BPM." },
  { key: "reverb", title: "Reverb", blurb: "Generated-impulse room — no samples, pure math." },
  { key: "drive", title: "Drive", blurb: "Waveshaper grit. A little goes a long way." },
  { key: "chorus", title: "Chorus", blurb: "LFO-wobbled doubling for width and sheen." },
];

export function FxPanel({ track, updateTrack }: PanelProps) {
  const fx = track.fx;
  const setFx = (patch: Partial<typeof fx>) => updateTrack(track.id, (t) => ({ ...t, fx: { ...t.fx, ...patch } }));
  const fields: Record<FxDef["key"], { on: boolean; amt: number; onKey: string; amtKey: string }> = {
    delay: { on: fx.delayOn, amt: fx.delayAmt, onKey: "delayOn", amtKey: "delayAmt" },
    reverb: { on: fx.reverbOn, amt: fx.reverbAmt, onKey: "reverbOn", amtKey: "reverbAmt" },
    drive: { on: fx.driveOn, amt: fx.driveAmt, onKey: "driveOn", amtKey: "driveAmt" },
    chorus: { on: fx.chorusOn, amt: fx.chorusAmt, onKey: "chorusOn", amtKey: "chorusAmt" },
  };

  return (
    <div className="daw-panel-scroll">
      <div className="daw-fx-grid">
        <div className="daw-fx-card">
          <div className="daw-fx-head">
            <span className="daw-fx-title">Filter</span>
            <span className="daw-fx-state">Always on</span>
          </div>
          <p className="daw-dim">Lowpass cutoff sweep for {track.name}.</p>
          <Knob label="Cutoff" value={fx.cutoff} onChange={(v) => setFx({ cutoff: v })} />
        </div>
        {FX_DEFS.map((def) => {
          const f = fields[def.key];
          return (
            <div key={def.key} className={`daw-fx-card${f.on ? "" : " daw-fx-off"}`}>
              <div className="daw-fx-head">
                <span className="daw-fx-title">{def.title}</span>
                <button
                  className={`daw-toggle${f.on ? " daw-toggle-on" : ""}`}
                  onClick={() => setFx({ [f.onKey]: !f.on } as Partial<typeof fx>)}
                  aria-pressed={f.on}
                >
                  {f.on ? "On" : "Off"}
                </button>
              </div>
              <p className="daw-dim">{def.blurb}</p>
              <Knob
                label={def.key === "drive" ? "Amount" : "Send"}
                value={f.amt}
                onChange={(v) => setFx({ [f.amtKey]: v } as Partial<typeof fx>)}
              />
            </div>
          );
        })}
      </div>
      <p className="daw-dim daw-panel-hint">Effects are per-track and save with the project. Delay and reverb are shared buses — the knob sets how much of this track you send.</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Audio: record + Tune

export function AudioPanel(props: PanelProps) {
  const { project, track, updateTrack, recording, onToggleRecord } = props;
  const clips = track.clips ?? [];
  const polish = track.polish ?? 0;

  const setTranspose = (clipId: string, semi: number) =>
    updateTrack(track.id, (t) => ({
      ...t,
      clips: (t.clips ?? []).map((c) => (c.id === clipId ? { ...c, transpose: clamp(Math.round(semi), -12, 12) } : c)),
    }));

  const deleteClip = (clipId: string) =>
    updateTrack(track.id, (t) => ({ ...t, clips: (t.clips ?? []).filter((c) => c.id !== clipId) }));

  return (
    <div className="daw-panel-scroll">
      <div className="daw-audio-grid">
        <div className="daw-fx-card">
          <div className="daw-fx-head">
            <span className="daw-fx-title">Record vocals</span>
            <span className={`daw-rec-dot${recording ? " daw-rec-live" : ""}`} />
          </div>
          <p className="daw-dim">
            Press record — the loop starts and your take lands on this track at the bar where you started. Headphones recommended (the mic hears the speakers).
          </p>
          <button className={`daw-btn daw-btn-big${recording ? " daw-btn-red" : " daw-btn-dark"}`} onClick={onToggleRecord}>
            {recording ? "■ Stop & keep take" : "● Record a take"}
          </button>
          {clips.length === 0 ? <p className="daw-dim">No takes yet on {track.name}.</p> : null}
          {clips.map((c) => (
            <div key={c.id} className="daw-clip-row">
              <div className="daw-clip-info">
                <span>{c.name}</span>
                <span className="daw-dim">
                  {c.durationSec.toFixed(1)}s · starts bar {Math.floor(c.startStep / STEPS_PER_BAR) + 1}
                </span>
              </div>
              <div className="daw-clip-transpose">
                <button className="daw-btn daw-btn-ghost" onClick={() => setTranspose(c.id, c.transpose - 1)}>
                  −
                </button>
                <span className="daw-clip-semi">{c.transpose > 0 ? `+${c.transpose}` : c.transpose} st</span>
                <button className="daw-btn daw-btn-ghost" onClick={() => setTranspose(c.id, c.transpose + 1)}>
                  +
                </button>
              </div>
              <button className="daw-btn daw-btn-ghost" onClick={() => deleteClip(c.id)}>
                Delete
              </button>
            </div>
          ))}
        </div>
        <div className="daw-fx-card">
          <div className="daw-fx-head">
            <span className="daw-fx-title">Tune — vocal polish</span>
          </div>
          <p className="daw-dim">
            Project key: {NOTE_NAMES[project.root]} {SCALES[project.scale].label}. The polish below is a presence-EQ lift plus a
            chorus sheen — it makes a take sit in the mix and feel “tuned”. It is <strong>not</strong> pitch correction: for a
            real pitch change, use each take’s transpose stepper (that one genuinely re-pitches the recording).
          </p>
          <Knob label="Polish" value={polish} onChange={(v) => updateTrack(track.id, (t) => ({ ...t, polish: v }))} />
        </div>
      </div>
    </div>
  );
}
