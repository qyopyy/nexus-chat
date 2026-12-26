"use client";

// 999 Studio — producer tools UI (1.99.0): groove starters and the
// Euclidean generator for the Pads panel, chord progressions and note
// tools for the Editor, and audio-file import for the Rec panel. All of
// the music logic lives in src/lib/dawPro.ts (pure + unit tested); these
// components only call it and hand the result to the studio's update
// path, so every action here is one undo step.

import { useRef, useState } from "react";
import { DRUMS, NOTE_NAMES, SCALES, type DawNote, type DawProject, type DawTrack, type DrumId, totalSteps, uid } from "@/lib/daw";
import {
  CHORD_STYLES,
  DRUM_GROOVES,
  PROGRESSIONS,
  type ChordStyle,
  applyEuclid,
  applyGroove,
  buildProgressionNotes,
  chordName,
  clearDrums,
  clipNameFromFile,
  fillFromFirstBar,
  humanizeNotes,
  progressionChords,
  quantizeNotes,
  shiftDrumRow,
  snapNotesToScale,
  transposeNotes,
} from "@/lib/dawPro";
import type { DawEngine } from "@/lib/dawEngine";
import { putClipBlob } from "@/lib/dawStore";

type UpdateTrack = (trackId: string, fn: (t: DawTrack) => DawTrack) => void;

const ROW = "flex flex-wrap items-center gap-2";
const LABEL_STYLE = { minWidth: 56, fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase" as const, fontSize: 11 };

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="daw-dim">{label}</span>
      <button className="daw-btn daw-btn-ghost" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`${label} down`}>
        −
      </button>
      <span style={{ minWidth: 22, textAlign: "center", fontWeight: 800, fontVariantNumeric: "tabular-nums" }} aria-live="polite">
        {value}
      </span>
      <button className="daw-btn daw-btn-ghost" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`${label} up`}>
        +
      </button>
    </span>
  );
}

// ---------------------------------------------------------------------------
// Pads: groove starters + Euclidean generator + row tools

export function GrooveTools({ track, updateTrack }: { track: DawTrack; updateTrack: UpdateTrack }) {
  const [drum, setDrum] = useState<DrumId>("hat");
  const [pulses, setPulses] = useState(5);
  const [rotate, setRotate] = useState(0);
  const edit = (fn: (t: DawTrack) => DawTrack) => updateTrack(track.id, fn);
  const drumLabel = DRUMS.find((d) => d.id === drum)?.label ?? "row";

  return (
    <div className="mt-4 flex flex-col gap-3" data-daw-tools="groove">
      <div className={ROW}>
        <span className="daw-dim" style={LABEL_STYLE}>
          Grooves
        </span>
        {DRUM_GROOVES.map((g) => (
          <button key={g.id} className="daw-chip" title={g.hint} onClick={() => edit((t) => applyGroove(t, g.id))}>
            {g.name}
          </button>
        ))}
      </div>
      <div className={ROW}>
        <span className="daw-dim" style={LABEL_STYLE}>
          Euclid
        </span>
        <select className="daw-input daw-input-sm" value={drum} onChange={(e) => setDrum(e.target.value as DrumId)} aria-label="Drum row to write">
          {DRUMS.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
        <Stepper label="Hits" value={pulses} min={0} max={16} onChange={setPulses} />
        <Stepper label="Rotate" value={rotate} min={0} max={15} onChange={setRotate} />
        <button className="daw-btn daw-btn-dark" onClick={() => edit((t) => applyEuclid(t, drum, pulses, rotate))}>
          Write {drumLabel}
        </button>
      </div>
      <div className={ROW}>
        <span className="daw-dim" style={LABEL_STYLE}>
          Row
        </span>
        <button className="daw-btn daw-btn-ghost" onClick={() => edit((t) => shiftDrumRow(t, drum, -1))} aria-label={`Shift ${drumLabel} one step earlier`}>
          ◀ Shift
        </button>
        <button className="daw-btn daw-btn-ghost" onClick={() => edit((t) => shiftDrumRow(t, drum, 1))} aria-label={`Shift ${drumLabel} one step later`}>
          Shift ▶
        </button>
        <button className="daw-btn daw-btn-ghost" onClick={() => edit((t) => clearDrums(t, drum))}>
          Clear {drumLabel}
        </button>
        <button className="daw-btn daw-btn-ghost" onClick={() => edit(fillFromFirstBar)}>
          Bar 1 → all bars
        </button>
        <button className="daw-btn daw-btn-ghost" onClick={() => edit((t) => clearDrums(t))}>
          Clear pattern
        </button>
      </div>
      <p className="daw-dim">
        A groove replaces the whole pattern. Euclid spreads the hits as evenly as possible across each bar for the drum you pick — 3 hits is a tresillo, 5 a
        cinquillo. Undo (↶) brings back anything you overwrite.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Editor: chord progressions + note tools

export function ChordTools({ project, track, updateTrack }: { project: DawProject; track: DawTrack; updateTrack: UpdateTrack }) {
  const [progId, setProgId] = useState(PROGRESSIONS[0].id);
  const [style, setStyle] = useState<ChordStyle>("block");
  const [octave, setOctave] = useState(3);
  const [sevenths, setSevenths] = useState(false);
  const seedRef = useRef(1);
  const prog = PROGRESSIONS.find((p) => p.id === progId) ?? PROGRESSIONS[0];
  const names = progressionChords(project, prog.degrees, { octave, sevenths }).map((tones) => chordName(tones));
  const steps = totalSteps(project);
  const count = track.notes?.length ?? 0;
  const editNotes = (fn: (notes: DawNote[]) => DawNote[]) => updateTrack(track.id, (t) => ({ ...t, notes: fn(t.notes ?? []) }));

  return (
    <div className="mb-3 flex flex-col gap-3" data-daw-tools="chords">
      <div className={ROW}>
        <span className="daw-dim" style={LABEL_STYLE}>
          Chords
        </span>
        <select className="daw-input daw-input-sm" value={progId} onChange={(e) => setProgId(e.target.value)} aria-label="Chord progression">
          {PROGRESSIONS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select className="daw-input daw-input-sm" value={style} onChange={(e) => setStyle(e.target.value as ChordStyle)} aria-label="How the chords are played">
          {CHORD_STYLES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        <Stepper label="Octave" value={octave} min={1} max={5} onChange={setOctave} />
        <button className={`daw-toggle${sevenths ? " daw-toggle-on" : ""}`} onClick={() => setSevenths((v) => !v)} aria-pressed={sevenths}>
          7ths
        </button>
        <button className="daw-btn daw-btn-dark" onClick={() => editNotes(() => buildProgressionNotes(project, prog.degrees, { style, octave, sevenths }))}>
          Write chords
        </button>
      </div>
      <p className="daw-dim">
        In {NOTE_NAMES[project.root]} {SCALES[project.scale].label} that is <strong>{names.join(" → ")}</strong>, spread across the loop. Writing replaces this
        track&apos;s notes — Undo (↶) brings them back.
      </p>
      <div className={ROW}>
        <span className="daw-dim" style={LABEL_STYLE}>
          Notes
        </span>
        <button className="daw-btn daw-btn-ghost" disabled={!count} onClick={() => editNotes((n) => transposeNotes(n, -1))} aria-label="Transpose down a semitone">
          −1
        </button>
        <button className="daw-btn daw-btn-ghost" disabled={!count} onClick={() => editNotes((n) => transposeNotes(n, 1))} aria-label="Transpose up a semitone">
          +1
        </button>
        <button className="daw-btn daw-btn-ghost" disabled={!count} onClick={() => editNotes((n) => transposeNotes(n, -12))}>
          Oct −
        </button>
        <button className="daw-btn daw-btn-ghost" disabled={!count} onClick={() => editNotes((n) => transposeNotes(n, 12))}>
          Oct +
        </button>
        <button className="daw-btn daw-btn-ghost" disabled={!count} onClick={() => editNotes((n) => snapNotesToScale(n, project.root, project.scale))}>
          Snap to key
        </button>
        <button className="daw-btn daw-btn-ghost" disabled={!count} onClick={() => editNotes((n) => quantizeNotes(n, 2, steps))}>
          Quantize ⅛
        </button>
        <button
          className="daw-btn daw-btn-ghost"
          disabled={!count}
          onClick={() => {
            const seed = seedRef.current++;
            editNotes((n) => humanizeNotes(n, 0.15, seed));
          }}
        >
          Humanize
        </button>
        <button className="daw-btn daw-btn-ghost" disabled={!count} onClick={() => editNotes(() => [])}>
          Clear notes
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Rec: bring an audio file in as a take

/** Imports are stored on the device (IndexedDB) like recorded takes, so they are capped. */
export const MAX_IMPORT_BYTES = 40 * 1024 * 1024;

export function ImportAudio({ track, engine, updateTrack, startStep }: { track: DawTrack; engine: DawEngine; updateTrack: UpdateTrack; startStep: number }) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (file.size > MAX_IMPORT_BYTES) {
      setError(`That file is ${Math.round(file.size / 1048576)} MB — imports are capped at 40 MB so they fit in this device's storage.`);
      return;
    }
    setBusy(true);
    const clipId = uid("clp");
    try {
      let durationSec: number;
      try {
        durationSec = (await engine.loadClipBuffer(clipId, file)).duration;
      } catch {
        setError("Couldn't read that file as audio — try a WAV, MP3 or M4A.");
        return;
      }
      try {
        await putClipBlob(clipId, file);
      } catch {
        engine.buffers.delete(clipId);
        setError("Couldn't save the file on this device — storage may be full.");
        return;
      }
      updateTrack(track.id, (t) => ({
        ...t,
        clips: [...(t.clips ?? []), { id: clipId, name: clipNameFromFile(file.name), startStep, durationSec, transpose: 0 }],
      }));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="audio/*,.wav,.mp3,.m4a,.aac,.ogg,.flac"
        hidden
        data-daw-import="audio"
        onChange={(e) => void onFile(e.target.files?.[0])}
      />
      <button className="daw-btn daw-btn-dark" onClick={() => inputRef.current?.click()} disabled={busy}>
        {busy ? "Importing…" : "⬆ Import an audio file"}
      </button>
      {error ? <p className="daw-error">{error}</p> : null}
    </>
  );
}
