"use client";

// 999 Studio — the Editor tab: piano roll for instrument patterns, step
// sequencer for drum patterns and the take editor for audio regions.

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Copy, Magnet, Scissors, Trash2, Wand2, ZoomIn, ZoomOut } from "lucide-react";
import {
  type AudioRegion,
  type DawNote,
  type DawTrack,
  type GridId,
  type MidiRegion,
  DRUMS,
  clamp,
  createNote,
  floorStep,
  gridSteps,
  isInScale,
  noteName,
  quantizeNotes,
  regionLength,
  snapStep,
  snapToScale,
  stepsPerBar,
  transposeRate,
  waveformPeaks,
} from "@/lib/daw";
import { DRUM_KITS, getKit, getPatch } from "@/lib/dawSounds";
import { Knob, Seg, Stepper, Switch } from "./Knob";
import { BeatTool, CleanTool, HarmonyTool, TakePicker } from "./DawTakeTools";
import { type Studio, dbLabel, useFrame } from "./dawUi";
import { RollTools, SeqTools } from "./DawProTools";

// ---------------------------------------------------------------------------
// Shared: resizing a pattern

/** Set a pattern's length in bars. Shrinking drops the notes that no longer fit. */
function withPatternBars(r: MidiRegion, bars: number, spb: number): MidiRegion {
  const loopLength = Math.max(1, Math.round(bars)) * spb;
  const looping = r.length > r.loopLength + 0.01;
  return {
    ...r,
    loopLength,
    length: looping ? Math.max(r.length, loopLength) : loopLength,
    notes: r.notes.filter((n) => n.start < loopLength - 0.001).map((n) => (n.start + n.length > loopLength ? { ...n, length: loopLength - n.start } : n)),
  };
}

/** Replace a pattern's notes, growing the pattern when a note is written past its end. */
function withNotes(r: MidiRegion, notes: DawNote[], spb: number): MidiRegion {
  let last = 0;
  for (const n of notes) if (n.start > last) last = n.start;
  let loopLength = r.loopLength;
  if (last >= r.loopLength - 0.001) loopLength = (Math.floor(last / spb) + 1) * spb;
  return { ...r, notes, loopLength, length: Math.max(r.length, loopLength) };
}

const ROLL_GRIDS: { id: GridId; label: string }[] = [
  { id: "1/4", label: "1/4" },
  { id: "1/8", label: "1/8" },
  { id: "1/16", label: "1/16" },
  { id: "1/32", label: "1/32" },
  { id: "1/8t", label: "1/8 T" },
  { id: "1/16t", label: "1/16 T" },
];

// ---------------------------------------------------------------------------
// Piano roll

const LO = 24; // C1
const HI = 108; // C8
const KEY_W = 44;

interface NoteDrag {
  mode: "move" | "size";
  startX: number;
  startY: number;
  primary: string;
  origs: Map<string, DawNote>;
  moved: boolean;
  key: string;
  lastPitch: number;
}

export function PianoRoll({ studio, track, region }: { studio: Studio; track: DawTrack; region: MidiRegion }) {
  const { project, engine } = studio;
  const spb = stepsPerBar(project);
  const [sel, setSel] = useState<string[]>([]);
  const [gridId, setGridId] = useState<GridId>("1/16");
  const [cellW, setCellW] = useState(studio.isTouch ? 26 : 22);
  const [scaleLock, setScaleLock] = useState(false);
  const [tools, setTools] = useState(false);
  const rowH = studio.isTouch ? 22 : 18;
  const grid = gridSteps(gridId, spb) || 1;
  const lastLen = useRef(Math.max(grid, 1));
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const playRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef<NoteDrag | null>(null);
  const moveRef = useRef<(e: PointerEvent) => void>(() => undefined);
  const endDrag = useRef<(() => void) | null>(null);
  const mouseHandled = useRef(false);
  const lastPointer = useRef("mouse");

  const cols = region.loopLength + spb; // one spare bar to write into
  const rows = HI - LO + 1;
  const bars = Math.round(region.loopLength / spb);
  const selSet = useMemo(() => new Set(sel), [sel]);
  const selected = region.notes.filter((n) => selSet.has(n.id));

  const setNotes = (fn: (notes: DawNote[]) => DawNote[], key?: string) =>
    studio.updateRegion(track.id, region.id, (r) => (r.type === "midi" ? withNotes(r, fn(r.notes), spb) : r), key);

  const audition = (pitch: number) => {
    studio.playNote(track.id, pitch, true, 0.8);
    window.setTimeout(() => studio.playNote(track.id, pitch, false), 170);
  };

  // open on the notes (or the patch's home register)
  useLayoutEffect(() => {
    const sc = scrollRef.current;
    if (!sc) return;
    const pitches = region.notes.map((n) => n.pitch);
    const centre = pitches.length ? (Math.min(...pitches) + Math.max(...pitches)) / 2 : 60 + 12 * (getPatch(track.instrument).octave ?? 0);
    sc.scrollTop = Math.max(0, (HI - centre) * rowH - sc.clientHeight / 2 + 12);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [region.id]);

  useEffect(() => () => endDrag.current?.(), []);

  useFrame(() => {
    const el = playRef.current;
    if (!el) return;
    const pos = engine.positionSteps();
    const rel = pos - region.start;
    if (rel < 0 || rel >= region.length) {
      el.style.display = "none";
      return;
    }
    el.style.display = "block";
    el.style.transform = `translate3d(${(rel % region.loopLength) * cellW}px,0,0)`;
  });

  // keys: delete / nudge / transpose the selected notes
  useEffect(() => {
    studio.keyScope.current = (e) => {
      if (sel.length === 0) return false;
      const ids = new Set(sel);
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        setNotes((ns) => ns.filter((n) => !ids.has(n.id)));
        setSel([]);
        return true;
      }
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        const d = (e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 12 : 1);
        setNotes((ns) => ns.map((n) => (ids.has(n.id) ? { ...n, pitch: clamp(n.pitch + d, LO, HI) } : n)), "roll-nudge");
        return true;
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        const d = e.key === "ArrowRight" ? grid : -grid;
        setNotes((ns) => ns.map((n) => (ids.has(n.id) ? { ...n, start: Math.max(0, n.start + d) } : n)), "roll-nudge");
        return true;
      }
      if (e.key === "Escape") {
        setSel([]);
        return true;
      }
      return false;
    };
    return () => {
      studio.keyScope.current = null;
    };
  });

  const cellAt = (clientX: number, clientY: number) => {
    const rect = gridRef.current!.getBoundingClientRect();
    return { step: Math.max(0, (clientX - rect.left) / cellW), pitch: clamp(HI - Math.floor((clientY - rect.top) / rowH), LO, HI) };
  };

  const beginDrag = (mode: NoteDrag["mode"], ids: string[], primary: DawNote, e: { clientX: number; clientY: number; timeStamp: number }) => {
    const origs = new Map<string, DawNote>();
    for (const n of region.notes) if (ids.includes(n.id)) origs.set(n.id, n);
    if (!origs.has(primary.id)) origs.set(primary.id, primary);
    drag.current = { mode, startX: e.clientX, startY: e.clientY, primary: primary.id, origs, moved: false, key: `note-${e.timeStamp}`, lastPitch: primary.pitch };
    endDrag.current?.();
    const move = (ev: PointerEvent) => moveRef.current(ev);
    const up = () => {
      drag.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      endDrag.current = null;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    endDrag.current = up;
  };

  moveRef.current = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
    d.moved = true;
    const primary = d.origs.get(d.primary)!;
    if (d.mode === "move") {
      let minStart = Infinity;
      let loP = 127;
      let hiP = 0;
      for (const o of d.origs.values()) {
        minStart = Math.min(minStart, o.start);
        loP = Math.min(loP, o.pitch);
        hiP = Math.max(hiP, o.pitch);
      }
      const ds = Math.max(-minStart, snapStep(primary.start + dx / cellW, grid) - primary.start);
      const dp = clamp(-Math.round(dy / rowH), LO - loP, HI - hiP);
      setNotes(
        (ns) =>
          ns.map((n) => {
            const o = d.origs.get(n.id);
            if (!o) return n;
            const pitch = scaleLock ? snapToScale(o.pitch + dp, project.root, project.scale) : o.pitch + dp;
            return { ...n, start: o.start + ds, pitch };
          }),
        d.key,
      );
      if (primary.pitch + dp !== d.lastPitch) {
        d.lastPitch = primary.pitch + dp;
        audition(d.lastPitch);
      }
    } else {
      const dLen = snapStep(dx / cellW, grid);
      setNotes(
        (ns) =>
          ns.map((n) => {
            const o = d.origs.get(n.id);
            return o ? { ...n, length: Math.max(Math.min(grid, 1), o.length + dLen) } : n;
          }),
        d.key,
      );
      lastLen.current = Math.max(Math.min(grid, 1), primary.length + dLen);
    }
  };

  const addNote = (stepRaw: number, pitchRaw: number): DawNote => {
    const pitch = scaleLock ? snapToScale(pitchRaw, project.root, project.scale) : pitchRaw;
    const note = createNote(pitch, floorStep(stepRaw, grid), lastLen.current, 0.85);
    setNotes((ns) => [...ns, note]);
    setSel([note.id]);
    audition(pitch);
    return note;
  };

  const onGridDown = (e: React.PointerEvent) => {
    lastPointer.current = e.pointerType;
    if (e.pointerType === "touch" || e.button !== 0) return;
    if (!(e.target as HTMLElement).dataset.bg) return;
    const { step, pitch } = cellAt(e.clientX, e.clientY);
    const note = addNote(step, pitch);
    mouseHandled.current = true;
    beginDrag("size", [note.id], note, e);
  };

  const onGridClick = (e: React.MouseEvent) => {
    if (mouseHandled.current) {
      mouseHandled.current = false;
      return;
    }
    if (lastPointer.current !== "touch" || !(e.target as HTMLElement).dataset.bg) return;
    if (sel.length) {
      setSel([]); // a tap on empty space first lets go of the selection
      return;
    }
    const { step, pitch } = cellAt(e.clientX, e.clientY);
    addNote(step, pitch);
  };

  const onNoteDown = (e: React.PointerEvent, n: DawNote) => {
    lastPointer.current = e.pointerType;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.stopPropagation();
    const already = selSet.has(n.id);
    if (e.pointerType === "touch" && !already) return;
    let ids = sel;
    if (e.shiftKey) {
      ids = already ? sel.filter((id) => id !== n.id) : [...sel, n.id];
      setSel(ids);
      if (already) return;
    } else if (!already) {
      ids = [n.id];
      setSel(ids);
    }
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const edge = e.pointerType === "touch" ? Math.min(18, rect.width * 0.4) : Math.min(8, rect.width * 0.4);
    lastLen.current = n.length;
    beginDrag(e.clientX > rect.right - edge ? "size" : "move", ids, n, e);
    audition(n.pitch);
  };

  const targets = () => (sel.length ? selSet : new Set(region.notes.map((n) => n.id)));
  const shift = (semis: number) => {
    const ids = targets();
    setNotes((ns) => ns.map((n) => (ids.has(n.id) ? { ...n, pitch: clamp(n.pitch + semis, LO, HI) } : n)));
  };
  const quantize = () => {
    const ids = targets();
    setNotes((ns) => {
      const picked = quantizeNotes(ns.filter((n) => ids.has(n.id)), grid);
      const byId = new Map(picked.map((n) => [n.id, n]));
      return ns.map((n) => byId.get(n.id) ?? n);
    });
  };
  const velocity = selected.length ? selected.reduce((a, n) => a + n.velocity, 0) / selected.length : 0.85;

  return (
    <div className="dw-ed dw-roll" style={{ ["--c" as string]: track.color, ["--cell" as string]: `${cellW}px`, ["--row" as string]: `${rowH}px`, ["--bar" as string]: `${cellW * spb}px` }}>
      <div className="dw-ed-bar">
        <label className="dw-field dw-field-inline">
          <span>Grid</span>
          <select className="dw-input dw-input-sm" value={gridId} onChange={(e) => setGridId(e.target.value as GridId)}>
            {ROLL_GRIDS.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </select>
        </label>
        <div className="dw-field dw-field-inline">
          <span>Length</span>
          <Stepper
            value={bars}
            min={1}
            max={32}
            onChange={(v) => studio.updateRegion(track.id, region.id, (r) => (r.type === "midi" ? withPatternBars(r, v, spb) : r))}
            label="Pattern length in bars"
            format={(v) => `${v} bar${v === 1 ? "" : "s"}`}
          />
        </div>
        <button type="button" className="dw-btn dw-btn-sm" onClick={quantize} disabled={region.notes.length === 0}>
          <Magnet size={14} /> Quantize
        </button>
        <div className="dw-btn-group" role="group" aria-label="Transpose">
          <button type="button" className="dw-btn dw-btn-sm" onClick={() => shift(-12)} disabled={region.notes.length === 0}>
            −8ve
          </button>
          <button type="button" className="dw-btn dw-btn-sm" onClick={() => shift(-1)} disabled={region.notes.length === 0}>
            −1
          </button>
          <button type="button" className="dw-btn dw-btn-sm" onClick={() => shift(1)} disabled={region.notes.length === 0}>
            +1
          </button>
          <button type="button" className="dw-btn dw-btn-sm" onClick={() => shift(12)} disabled={region.notes.length === 0}>
            +8ve
          </button>
        </div>
        <label className="dw-check dw-check-inline">
          <Switch on={scaleLock} onChange={setScaleLock} label="Keep notes in the song key" />
          <span>Stay in key</span>
        </label>
        <button type="button" className={`dw-btn dw-btn-sm${tools ? " is-on" : ""}`} onClick={() => setTools((t) => !t)} aria-pressed={tools} aria-label="Chords and note tools" data-daw-tools-toggle="roll">
          <Wand2 size={14} /> Tools
        </button>
        {selected.length ? (
          <>
            <label className="dw-field dw-field-inline dw-roll-vel">
              <span>Velocity</span>
              <input
                type="range"
                className="dw-range"
                min={5}
                max={100}
                value={Math.round(velocity * 100)}
                onChange={(e) => {
                  const v = Number(e.target.value) / 100;
                  setNotes((ns) => ns.map((n) => (selSet.has(n.id) ? { ...n, velocity: v } : n)), "roll-vel");
                }}
              />
            </label>
            <button
              type="button"
              className="dw-btn dw-btn-sm is-danger"
              onClick={() => {
                setNotes((ns) => ns.filter((n) => !selSet.has(n.id)));
                setSel([]);
              }}
            >
              <Trash2 size={14} /> Delete {selected.length === 1 ? "note" : `${selected.length} notes`}
            </button>
          </>
        ) : (
          <span className="dw-ed-hint">{studio.isTouch ? "Tap the grid to add a note. Tap a note to select it, then drag it." : "Click and drag to draw a note. Drag notes to move, their right edge to resize, double-click to delete."}</span>
        )}
        <span className="dw-ed-zoom">
          <button type="button" className="dw-ibtn dw-ibtn-sm" onClick={() => setCellW((w) => Math.max(8, Math.round(w / 1.3)))} aria-label="Zoom out">
            <ZoomOut size={15} />
          </button>
          <button type="button" className="dw-ibtn dw-ibtn-sm" onClick={() => setCellW((w) => Math.min(56, Math.round(w * 1.3)))} aria-label="Zoom in">
            <ZoomIn size={15} />
          </button>
        </span>
      </div>
      {tools ? <RollTools studio={studio} track={track} region={region} ids={targets()} setNotes={setNotes} /> : null}
      <div className="dw-roll-scroll" ref={scrollRef}>
        <div className="dw-roll-inner" style={{ width: KEY_W + cols * cellW, height: rows * rowH + 20 }}>
          <div className="dw-roll-ruler" style={{ width: KEY_W + cols * cellW }}>
            <span className="dw-roll-corner" style={{ width: KEY_W }} />
            {Array.from({ length: Math.ceil(cols / spb) }, (_, b) => (
              <span key={b} className="dw-roll-barno" style={{ left: KEY_W + b * spb * cellW, opacity: b >= bars ? 0.4 : 1 }}>
                {b + 1}
              </span>
            ))}
          </div>
          <div className="dw-roll-body">
            <div className="dw-roll-keys" style={{ width: KEY_W }}>
              {Array.from({ length: rows }, (_, i) => {
                const pitch = HI - i;
                const pc = pitch % 12;
                const black = [1, 3, 6, 8, 10].includes(pc);
                return (
                  <button
                    key={pitch}
                    type="button"
                    tabIndex={-1}
                    className={`dw-roll-key${black ? " is-black" : ""}${pc === project.root ? " is-root" : ""}`}
                    style={{ height: rowH }}
                    onPointerDown={() => audition(pitch)}
                    aria-label={noteName(pitch)}
                  >
                    {pc === 0 || pc === project.root ? noteName(pitch) : ""}
                  </button>
                );
              })}
            </div>
            <div className="dw-roll-grid" ref={gridRef} data-bg="1" style={{ width: cols * cellW, height: rows * rowH }} onPointerDown={onGridDown} onClick={onGridClick}>
              {Array.from({ length: rows }, (_, i) => {
                const pitch = HI - i;
                const inScale = isInScale(pitch, project.root, project.scale);
                return <div key={pitch} data-bg="1" className={`dw-roll-row${inScale ? "" : " is-out"}${pitch % 12 === project.root ? " is-root" : ""}`} style={{ top: i * rowH, height: rowH }} />;
              })}
              <div className="dw-roll-spare" style={{ left: region.loopLength * cellW, width: spb * cellW }} />
              {region.notes.map((n) =>
                n.pitch < LO || n.pitch > HI ? null : (
                  <div
                    key={n.id}
                    className={`dw-note${selSet.has(n.id) ? " is-sel" : ""}`}
                    style={{ left: n.start * cellW, top: (HI - n.pitch) * rowH + 1, width: Math.max(5, n.length * cellW - 1), height: rowH - 2, opacity: 0.5 + n.velocity * 0.5 }}
                    onPointerDown={(e) => onNoteDown(e, n)}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (lastPointer.current === "touch" && !selSet.has(n.id)) {
                        setSel([n.id]);
                        audition(n.pitch);
                      }
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setNotes((ns) => ns.filter((x) => x.id !== n.id));
                      setSel((s) => s.filter((id) => id !== n.id));
                    }}
                  />
                ),
              )}
              <div className="dw-roll-play" ref={playRef} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step sequencer (drum patterns)

const VELS = { soft: 0.5, normal: 0.8, accent: 1 } as const;
type VelMode = keyof typeof VELS;

const SeqRow = memo(function SeqRow({ pitch, label, sig, steps, spb, onDown, onTap, onAudition }: {
  pitch: number;
  label: string;
  /** "step:velocity-bucket" pairs — the row re-renders only when this changes */
  sig: string;
  steps: number;
  spb: number;
  onDown: (e: React.PointerEvent, pitch: number) => void;
  onTap: (e: React.MouseEvent, pitch: number) => void;
  onAudition: (pitch: number) => void;
}) {
  const hits = new Map<number, string>();
  if (sig) {
    for (const part of sig.split(",")) {
      const [s, v] = part.split(":");
      hits.set(Number(s), v);
    }
  }
  return (
    <div className="dw-seq-row">
      <button type="button" className="dw-seq-label" onPointerDown={() => onAudition(pitch)}>
        {label}
      </button>
      <div className="dw-seq-cells" onPointerDown={(e) => onDown(e, pitch)} onClick={(e) => onTap(e, pitch)}>
        {Array.from({ length: steps }, (_, s) => {
          const v = hits.get(s);
          return <i key={s} data-s={s} className={`dw-cell${s % 4 === 0 ? " is-beat" : ""}${s % spb === 0 ? " is-bar" : ""}${v ? ` is-on is-${v}` : ""}`} />;
        })}
      </div>
    </div>
  );
});

export function StepSequencer({ studio, track, region }: { studio: Studio; track: DawTrack; region: MidiRegion }) {
  const { project, engine } = studio;
  const spb = stepsPerBar(project);
  const steps = Math.max(1, Math.round(region.loopLength));
  const bars = Math.max(1, Math.round(region.loopLength / spb));
  const [vel, setVel] = useState<VelMode>("normal");
  const [tools, setTools] = useState(false);
  const nowRef = useRef<HTMLDivElement | null>(null);
  const paint = useRef<{ on: boolean; pitch: number; last: number; key: string } | null>(null);
  const lastPointer = useRef("mouse");
  const mouseHandled = useRef(false);
  const cell = studio.isTouch ? 30 : 24;
  const live = useRef({ region, vel, spb });
  live.current = { region, vel, spb };

  useEffect(() => {
    void engine.ensureKit(track.instrument);
  }, [engine, track.instrument]);

  const sigs = useMemo(() => {
    const by = new Map<number, Map<number, number>>();
    for (const n of region.notes) {
      if (n.start >= region.loopLength - 0.001) continue;
      let row = by.get(n.pitch);
      if (!row) by.set(n.pitch, (row = new Map()));
      const s = Math.floor(n.start + 1e-6);
      row.set(s, Math.max(row.get(s) ?? 0, n.velocity));
    }
    const out = new Map<number, string>();
    for (const [pitch, row] of by) {
      out.set(
        pitch,
        [...row.entries()].map(([s, v]) => `${s}:${v >= 0.93 ? "accent" : v <= 0.6 ? "soft" : "normal"}`).join(","),
      );
    }
    return out;
  }, [region.notes, region.loopLength]);

  useFrame(() => {
    const el = nowRef.current;
    if (!el) return;
    const rel = engine.positionSteps() - region.start;
    if (!engine.playing || rel < 0 || rel >= region.length) {
      el.style.display = "none";
      return;
    }
    el.style.display = "block";
    el.style.transform = `translate3d(${Math.floor(rel % region.loopLength) * cell}px,0,0)`;
  });

  const setHit = (pitch: number, step: number, on: boolean, key?: string) => {
    studio.updateRegion(
      track.id,
      region.id,
      (r) => {
        if (r.type !== "midi") return r;
        const has = r.notes.some((n) => n.pitch === pitch && n.start >= step - 1e-6 && n.start < step + 1 - 1e-6);
        if (has === on) return r;
        const notes = on ? [...r.notes, createNote(pitch, step, 1, VELS[live.current.vel])] : r.notes.filter((n) => !(n.pitch === pitch && n.start >= step - 1e-6 && n.start < step + 1 - 1e-6));
        return { ...r, notes };
      },
      key,
    );
  };

  const stepOf = (target: EventTarget | null): number | null => {
    const s = (target as HTMLElement | null)?.dataset?.s;
    return s === undefined ? null : Number(s);
  };

  const hasHit = (pitch: number, step: number) => live.current.region.notes.some((n) => n.pitch === pitch && n.start >= step - 1e-6 && n.start < step + 1 - 1e-6);

  // mouse / pen: press toggles, dragging along the row paints the same state
  const onDown = (e: React.PointerEvent, pitch: number) => {
    lastPointer.current = e.pointerType;
    if (e.pointerType === "touch" || e.button !== 0) return;
    const step = stepOf(e.target);
    if (step === null) return;
    const on = !hasHit(pitch, step);
    const key = `seq-${e.timeStamp}`;
    paint.current = { on, pitch, last: step, key };
    mouseHandled.current = true;
    setHit(pitch, step, on, key);
    if (on) studio.playNote(track.id, pitch, true, VELS[live.current.vel]);
    const row = e.currentTarget as HTMLElement;
    const move = (ev: PointerEvent) => {
      const p = paint.current;
      if (!p) return;
      const rect = row.getBoundingClientRect();
      const s = clamp(Math.floor((ev.clientX - rect.left) / (rect.width / steps)), 0, steps - 1);
      if (s === p.last) return;
      p.last = s;
      setHit(p.pitch, s, p.on, p.key);
    };
    const up = () => {
      paint.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  // touch: a tap toggles one step (dragging scrolls the grid)
  const onTap = (e: React.MouseEvent, pitch: number) => {
    if (mouseHandled.current) {
      mouseHandled.current = false;
      return;
    }
    const step = stepOf(e.target);
    if (step === null) return;
    const on = !hasHit(pitch, step);
    setHit(pitch, step, on);
    if (on) studio.playNote(track.id, pitch, true, VELS[live.current.vel]);
  };

  const onAudition = (pitch: number) => studio.playNote(track.id, pitch, true, 0.9);

  // stable handlers so memoised rows only re-render when their own hits change
  const handlers = useRef({ onDown, onTap, onAudition });
  handlers.current = { onDown, onTap, onAudition };
  const stable = useMemo(
    () => ({
      onDown: (e: React.PointerEvent, pitch: number) => handlers.current.onDown(e, pitch),
      onTap: (e: React.MouseEvent, pitch: number) => handlers.current.onTap(e, pitch),
      onAudition: (pitch: number) => handlers.current.onAudition(pitch),
    }),
    [],
  );

  const double = () =>
    studio.updateRegion(track.id, region.id, (r) => {
      if (r.type !== "midi" || r.loopLength * 2 > 32 * spb) return r;
      const copies = r.notes.filter((n) => n.start < r.loopLength).map((n) => createNote(n.pitch, n.start + r.loopLength, n.length, n.velocity));
      const loopLength = r.loopLength * 2;
      return { ...r, notes: [...r.notes, ...copies], loopLength, length: Math.max(r.length, loopLength) };
    });

  return (
    <div className="dw-ed dw-seq" style={{ ["--c" as string]: track.color, ["--cell" as string]: `${cell}px` }}>
      <div className="dw-ed-bar">
        <label className="dw-field dw-field-inline">
          <span>Kit</span>
          <select className="dw-input dw-input-sm" value={getKit(track.instrument).id} onChange={(e) => studio.updateTrack(track.id, (t) => ({ ...t, instrument: e.target.value }))}>
            {DRUM_KITS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>
        </label>
        <div className="dw-field dw-field-inline">
          <span>Length</span>
          <Stepper
            value={bars}
            min={1}
            max={32}
            onChange={(v) => studio.updateRegion(track.id, region.id, (r) => (r.type === "midi" ? withPatternBars(r, v, spb) : r))}
            label="Pattern length in bars"
            format={(v) => `${v} bar${v === 1 ? "" : "s"}`}
          />
        </div>
        <div className="dw-field dw-field-inline">
          <span>Hit</span>
          <Seg
            value={vel}
            onChange={setVel}
            label="Velocity of new hits"
            options={[
              { id: "soft", label: "Soft" },
              { id: "normal", label: "Normal" },
              { id: "accent", label: "Accent" },
            ]}
          />
        </div>
        <button type="button" className="dw-btn dw-btn-sm" onClick={double} disabled={region.notes.length === 0}>
          <Copy size={14} /> Double
        </button>
        <button type="button" className="dw-btn dw-btn-sm" onClick={() => studio.updateRegion(track.id, region.id, (r) => (r.type === "midi" && r.notes.length ? { ...r, notes: [] } : r))} disabled={region.notes.length === 0}>
          <Trash2 size={14} /> Clear
        </button>
        <button type="button" className={`dw-btn dw-btn-sm${tools ? " is-on" : ""}`} onClick={() => setTools((t) => !t)} aria-pressed={tools} aria-label="Rhythm tools" data-daw-tools-toggle="seq">
          <Wand2 size={14} /> Tools
        </button>
      </div>
      {tools ? <SeqTools studio={studio} track={track} region={region} /> : null}
      <div className="dw-seq-scroll">
        <div className="dw-seq-inner" style={{ width: `calc(var(--seq-label) + ${steps * cell}px)` }}>
          <div className="dw-seq-row dw-seq-head">
            <span className="dw-seq-label" />
            <div className="dw-seq-cells">
              {Array.from({ length: steps }, (_, s) => (
                <i key={s} className={`dw-cell-no${s % spb === 0 ? " is-bar" : ""}`}>
                  {s % spb === 0 ? `${s / spb + 1}` : s % 4 === 0 ? `.${(s % spb) / 4 + 1}` : ""}
                </i>
              ))}
            </div>
          </div>
          {DRUMS.map((d) => (
            <SeqRow key={d.id} pitch={d.pitch} label={d.label} sig={sigs.get(d.pitch) ?? ""} steps={steps} spb={spb} onDown={stable.onDown} onTap={stable.onTap} onAudition={stable.onAudition} />
          ))}
          <div className="dw-seq-now" ref={nowRef} />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Take editor (audio regions)

export function AudioEditor({ studio, track, region }: { studio: Studio; track: DawTrack; region: AudioRegion }) {
  const { project, engine } = studio;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const playRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(600);
  const buf = engine.buffers.get(region.clipId);
  const rate = transposeRate(region.transpose);
  const lenSec = region.dur / rate;
  const lenSteps = regionLength(project, region);
  const set = (patch: Partial<AudioRegion>, key?: string) => studio.updateRegion(track.id, region.id, (r) => (r.type === "audio" ? { ...r, ...patch } : r), key);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth || 600);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(width * dpr));
    const h = Math.round(cv.clientHeight * dpr) || 120;
    cv.width = w;
    cv.height = h;
    const g = cv.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, w, h);
    if (!buf) return;
    const sr = buf.sampleRate;
    const a = region.reverse ? region.srcDur - region.offset - region.dur : region.offset;
    const buckets = Math.max(8, Math.floor(w / (dpr * 2)));
    const peaks = waveformPeaks(buf.getChannelData(0), buckets, a * sr, (a + region.dur) * sr);
    const mid = h / 2;
    const bw = w / buckets;
    const scale = Math.min(1.6, region.gain);
    g.fillStyle = track.color;
    for (let i = 0; i < buckets; i++) {
      const j = region.reverse ? buckets - 1 - i : i;
      const lo = Math.max(-1, peaks[j * 2] * scale);
      const hi = Math.min(1, peaks[j * 2 + 1] * scale);
      const t = (i / buckets) * lenSec;
      const fade = Math.min(region.fadeIn > 0.001 ? t / region.fadeIn : 1, region.fadeOut > 0.001 ? (lenSec - t) / region.fadeOut : 1, 1);
      g.globalAlpha = 0.35 + 0.65 * Math.max(0, fade);
      const y1 = mid - hi * fade * mid * 0.94;
      const y2 = mid - lo * fade * mid * 0.94;
      g.fillRect(i * bw, y1, Math.max(1, bw - dpr * 0.5), Math.max(dpr, y2 - y1));
    }
    g.globalAlpha = 1;
  }, [buf, region, width, track.color, lenSec, studio.buffersVersion]);

  useFrame(() => {
    const el = playRef.current;
    if (!el) return;
    const rel = engine.positionSteps() - region.start;
    if (rel < 0 || rel > lenSteps) {
      el.style.display = "none";
      return;
    }
    el.style.display = "block";
    el.style.transform = `translate3d(${(rel / lenSteps) * width}px,0,0)`;
  });

  const normalize = () => {
    if (!buf) return;
    const sr = buf.sampleRate;
    const a = region.reverse ? region.srcDur - region.offset - region.dur : region.offset;
    const from = Math.max(0, Math.floor(a * sr));
    const to = Math.min(buf.length, Math.floor((a + region.dur) * sr));
    let peak = 0;
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const d = buf.getChannelData(c);
      for (let i = from; i < to; i++) {
        const v = Math.abs(d[i]);
        if (v > peak) peak = v;
      }
    }
    if (peak < 0.0005) {
      studio.notify("This take is silent, so there is nothing to normalize.");
      return;
    }
    set({ gain: clamp(0.89 / peak, 0.05, 2) });
  };

  const maxFade = Math.max(0.05, Math.min(8, lenSec / 2));

  return (
    <div className="dw-ed dw-take" style={{ ["--c" as string]: track.color }}>
      <div className="dw-take-head">
        <input className="dw-input dw-take-name" value={region.name} maxLength={60} onChange={(e) => set({ name: e.target.value }, "take-name")} aria-label="Take name" />
        <span className="dw-dim">
          {lenSec.toFixed(2)} s at bar {Math.floor(region.start / stepsPerBar(project)) + 1}
          {region.takes ? `, take ${region.takes.on + 1} of ${region.takes.at.length}` : region.offset > 0.005 || region.dur < region.srcDur - 0.005 ? `, trimmed from ${region.srcDur.toFixed(2)} s` : ""}
        </span>
      </div>
      <div className="dw-take-wave" ref={wrapRef}>
        <canvas ref={canvasRef} />
        <div className="dw-take-play" ref={playRef} />
        {!buf ? <span className="dw-take-missing">This recording isn’t on this device yet.</span> : null}
      </div>
      <TakePicker studio={studio} track={track} region={region} />
      <div className="dw-take-ctl">
        <div className="dw-knob-row">
          <Knob label="Gain" value={region.gain} min={0} max={2} reset={1} onChange={(v) => set({ gain: v }, "take-gain")} format={(v) => `${dbLabel(v)} dB`} />
          <Knob label="Fade in" value={Math.min(region.fadeIn, maxFade)} max={maxFade} reset={0} onChange={(v) => set({ fadeIn: v }, "take-fi")} format={(v) => `${v.toFixed(2)} s`} />
          <Knob label="Fade out" value={Math.min(region.fadeOut, maxFade)} max={maxFade} reset={0} onChange={(v) => set({ fadeOut: v }, "take-fo")} format={(v) => `${v.toFixed(2)} s`} />
        </div>
        <div className="dw-take-opts">
          <div className="dw-check">
            <Stepper value={region.transpose} min={-12} max={12} onChange={(v) => set({ transpose: v })} label="Pitch in semitones" format={(v) => `${v > 0 ? "+" : ""}${v} st`} />
            <span>
              Pitch
              <small>Re-pitches by changing playback speed, so the take gets {region.transpose > 0 ? "shorter" : region.transpose < 0 ? "longer" : "shorter or longer"} too.</small>
            </span>
          </div>
          <label className="dw-check">
            <Switch
              on={region.reverse}
              onChange={(on) => set({ reverse: on, offset: Math.max(0, region.srcDur - region.offset - region.dur) })}
              label="Reverse"
            />
            <span>
              Reverse
              <small>Play this take backwards.</small>
            </span>
          </label>
        </div>
        <div className="dw-take-actions">
          <button type="button" className="dw-btn dw-btn-sm" onClick={normalize} disabled={!buf}>
            Normalize
          </button>
          <button type="button" className="dw-btn dw-btn-sm" onClick={studio.splitSelected}>
            <Scissors size={14} /> Split at playhead
          </button>
          <button type="button" className="dw-btn dw-btn-sm" onClick={studio.duplicateSelected}>
            <Copy size={14} /> Duplicate
          </button>
          <button type="button" className="dw-btn dw-btn-sm is-danger" onClick={studio.deleteSelected}>
            <Trash2 size={14} /> Delete
          </button>
        </div>
      </div>
      <div className="dw-take-tools">
        <CleanTool key={`c${region.clipId}`} studio={studio} region={region} buffer={buf} />
        <HarmonyTool key={`h${region.id}`} studio={studio} track={track} region={region} buffer={buf} />
        <BeatTool key={`b${region.id}`} studio={studio} region={region} buffer={buf} />
      </div>
      <p className="dw-hint">Trim by dragging the take’s edges on the timeline. Edits never change the recording itself, so undo always brings it back.</p>
    </div>
  );
}
