"use client";

// 999 Studio — producer tools for the Editor tab (1.101.0): a second toolbar
// row under the piano roll (chord progressions, bass lines, humanize, fit to
// key, legato, reverse, repeat bar one) and under the step sequencer
// (Euclidean rhythms, per-pad shift and clear, repeat bar one). The music is
// in src/lib/dawPro.ts, pure and unit-tested; these components call it and
// hand the result to the studio's update path, so each tap is one undo step.

import { useRef, useState } from "react";
import { type DawNote, type DawTrack, type MidiRegion, DRUMS, dedupeNotes, keyLabel, snapNotesToScale, stepsPerBar, STEPS_PER_BEAT, uid } from "@/lib/daw";
import {
  CHORD_STYLES,
  PROGRESSIONS,
  type ChordStyle,
  applyEuclid,
  buildProgressionNotes,
  chordName,
  clearDrumRow,
  drumRowCount,
  accentBeats,
  doubleNotes,
  humanizeNotes,
  legatoNotes,
  mirrorNotes,
  notesSpan,
  rampVelocity,
  shufflePitches,
  staccatoNotes,
  stretchNotes,
  swingNotes,
  progressionChords,
  repeatFirstBar,
  reverseNotes,
  shiftDrumRow,
} from "@/lib/dawPro";
import { Stepper, Switch } from "./Knob";
import type { Studio } from "./dawUi";

type SetNotes = (fn: (notes: DawNote[]) => DawNote[], key?: string) => void;

/** Piano roll tools. `ids` are the notes they act on: the selection, or every note when nothing is selected. */
export function RollTools({ studio, region, ids, setNotes }: { studio: Studio; track: DawTrack; region: MidiRegion; ids: Set<string>; setNotes: SetNotes }) {
  const { project } = studio;
  const spb = stepsPerBar(project);
  const [progId, setProgId] = useState(PROGRESSIONS[0].id);
  const [style, setStyle] = useState<ChordStyle>("block");
  const [octave, setOctave] = useState(3);
  const [sevenths, setSevenths] = useState(false);
  const seed = useRef(1);
  const prog = PROGRESSIONS.find((p) => p.id === progId) ?? PROGRESSIONS[0];
  const chords = progressionChords(project, prog.degrees, { octave, sevenths });
  const bass = style === "bassHeld" || style === "bassEighths";
  const none = region.notes.length === 0;
  const whole = ids.size === region.notes.length;

  /** Run a tool over the notes in `ids`, leaving the others as they are. */
  const onPicked = (fn: (picked: DawNote[]) => DawNote[]) =>
    setNotes((ns) => {
      const changed = new Map(fn(ns.filter((n) => ids.has(n.id))).map((n) => [n.id, n]));
      return ns.map((n) => changed.get(n.id) ?? n);
    });

  /**
   * Press a shaping tool. A press that leaves every picked note exactly as it was is not a step to undo, so nothing is
   * written then. `replace` is for tools that add notes or leave some out: the picked notes become what the tool returns.
   */
  const shape = (fn: (picked: DawNote[]) => DawNote[], replace = false) => {
    const picked = region.notes.filter((n) => ids.has(n.id));
    const next = fn(picked);
    if (next.length === picked.length && next.every((n, i) => n.id === picked[i].id && n.pitch === picked[i].pitch && n.start === picked[i].start && n.length === picked[i].length && n.velocity === picked[i].velocity)) return;
    if (replace) setNotes((ns) => dedupeNotes([...ns.filter((n) => !ids.has(n.id)), ...next]));
    else onPicked(() => next);
  };

  const write = () => {
    setNotes(() => buildProgressionNotes(chords, region.loopLength, style));
    studio.notify(`${prog.name} in ${keyLabel(project.root, project.scale)}: ${chords.map((c) => chordName(c)).join(" · ")}`);
  };

  return (
    <div className="dw-ed-bar dw-tools" data-daw-tools="roll">
      <label className="dw-field dw-field-inline">
        <span>Chords</span>
        <select className="dw-input dw-input-sm" value={progId} onChange={(e) => setProgId(e.target.value)} aria-label="Chord progression">
          {PROGRESSIONS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <select className="dw-input dw-input-sm" value={style} onChange={(e) => setStyle(e.target.value as ChordStyle)} aria-label="How to play the chords">
        {CHORD_STYLES.map((s) => (
          <option key={s.id} value={s.id}>
            {s.label}
          </option>
        ))}
      </select>
      {!bass ? (
        <>
          <div className="dw-field dw-field-inline">
            <span>Octave</span>
            <Stepper value={octave} min={1} max={5} onChange={setOctave} label="Octave of the chords" format={(v) => `${v}`} />
          </div>
          <label className="dw-check dw-check-inline">
            <Switch on={sevenths} onChange={setSevenths} label="Add the seventh to each chord" />
            <span>7ths</span>
          </label>
        </>
      ) : null}
      <button type="button" className="dw-btn dw-btn-sm dw-btn-write" onClick={write} data-daw-tool="write-chords">
        Write {bass ? "bass line" : "chords"}
      </button>
      <span className="dw-ed-hint" data-daw-chords="">
        {chords.map((c) => chordName(c)).join(" · ")} — replaces this pattern
      </span>
      <span className="dw-tools-sep" aria-hidden="true" />
      <div className="dw-btn-group" role="group" aria-label={whole ? "Note tools for every note" : "Note tools for the selected notes"}>
        <button type="button" className="dw-btn dw-btn-sm" disabled={none} onClick={() => onPicked((p) => humanizeNotes(p, 0.15, seed.current++))} title="Vary how hard each note is played" data-daw-tool="humanize">
          Humanize
        </button>
        <button
          type="button"
          className="dw-btn dw-btn-sm"
          disabled={none}
          onClick={() => setNotes((ns) => dedupeNotes(ns.map((n) => (ids.has(n.id) ? snapNotesToScale([n], project.root, project.scale)[0] : n))))}
          title={`Move notes that are outside ${keyLabel(project.root, project.scale)} onto the nearest note of the key`}
          data-daw-tool="fit-key"
        >
          Fit to key
        </button>
        <button
          type="button"
          className="dw-btn dw-btn-sm"
          disabled={none}
          onClick={() => onPicked((p) => legatoNotes(p, whole ? region.loopLength : (notesSpan(p)?.to ?? region.loopLength)))}
          title="Stretch each note to the start of the next one"
          data-daw-tool="legato"
        >
          Legato
        </button>
        <button
          type="button"
          className="dw-btn dw-btn-sm"
          disabled={none}
          onClick={() =>
            onPicked((p) => {
              const span = whole ? { from: 0, to: region.loopLength } : notesSpan(p);
              return span ? reverseNotes(p, span.from, span.to) : p;
            })
          }
          title="Play the notes backwards"
          data-daw-tool="reverse"
        >
          Reverse
        </button>
      </div>
      <button
        type="button"
        className="dw-btn dw-btn-sm"
        disabled={none || region.loopLength < spb * 2}
        onClick={() => setNotes((ns) => repeatFirstBar(ns, spb, region.loopLength))}
        title="Copy the first bar over every later bar of this pattern"
        data-daw-tool="repeat-bar"
      >
        Bar 1 → all bars
      </button>
      <span className="dw-tools-sep" aria-hidden="true" />
      {/* shaping tools (1.108.0): length, loudness, speed and order of the picked notes */}
      <div className="dw-btn-group" role="group" aria-label={whole ? "Shaping tools for every note" : "Shaping tools for the selected notes"}>
        <button type="button" className="dw-btn dw-btn-sm" disabled={none} onClick={() => shape((p) => staccatoNotes(p))} title="Make every note half as long" data-daw-tool="staccato">
          Staccato
        </button>
        <button type="button" className="dw-btn dw-btn-sm" disabled={none} onClick={() => shape((p) => mirrorNotes(p, project.root, project.scale), true)} title={`Turn the tune upside down, staying in ${keyLabel(project.root, project.scale)}`} data-daw-tool="mirror">
          Mirror
        </button>
        <button type="button" className="dw-btn dw-btn-sm" disabled={none} onClick={() => shape((p) => rampVelocity(p, 0.35, 1))} title="Start soft and grow to full" data-daw-tool="swell">
          Swell
        </button>
        <button type="button" className="dw-btn dw-btn-sm" disabled={none} onClick={() => shape((p) => rampVelocity(p, 1, 0.35))} title="Start full and die away" data-daw-tool="fade">
          Fade
        </button>
        <button type="button" className="dw-btn dw-btn-sm" disabled={none} onClick={() => shape((p) => accentBeats(p, STEPS_PER_BEAT))} title="Play the notes on the beat harder and the ones between softer" data-daw-tool="accent">
          Accent
        </button>
        <button type="button" className="dw-btn dw-btn-sm" disabled={none} onClick={() => shape((p) => swingNotes(p, STEPS_PER_BEAT))} title="Bring every off-beat in a little late" data-daw-tool="swing">
          Swing
        </button>
      </div>
      <div className="dw-btn-group" role="group" aria-label="Speed, octave and order">
        <button type="button" className="dw-btn dw-btn-sm" disabled={none} onClick={() => shape((p) => stretchNotes(p, 0.5, whole ? 0 : (notesSpan(p)?.from ?? 0), region.loopLength), true)} title="Play the notes twice as fast" data-daw-tool="double-time">
          2× fast
        </button>
        <button type="button" className="dw-btn dw-btn-sm" disabled={none} onClick={() => shape((p) => stretchNotes(p, 2, whole ? 0 : (notesSpan(p)?.from ?? 0), region.loopLength), true)} title="Play the notes half as fast; what no longer fits in the pattern is left out" data-daw-tool="half-time">
          ½ speed
        </button>
        <button type="button" className="dw-btn dw-btn-sm" disabled={none} onClick={() => shape((p) => doubleNotes(p, 12, () => uid()), true)} title="Add each note again an octave higher" data-daw-tool="add-octave">
          + Octave
        </button>
        <button type="button" className="dw-btn dw-btn-sm" disabled={none} onClick={() => shape((p) => shufflePitches(p, seed.current++), true)} title="Keep the rhythm and deal the pitches out in a new order" data-daw-tool="shuffle">
          Shuffle
        </button>
      </div>
      <span className="dw-ed-hint">{whole ? "Note tools act on every note" : `Note tools act on ${ids.size} selected`}</span>
    </div>
  );
}

/** Step sequencer tools. */
export function SeqTools({ studio, track, region }: { studio: Studio; track: DawTrack; region: MidiRegion }) {
  const spb = stepsPerBar(studio.project);
  const [pitch, setPitch] = useState(DRUMS[7].pitch); // closed hat: where Euclid earns its keep
  const [pulses, setPulses] = useState(5);
  const [rotate, setRotate] = useState(0);
  const pad = DRUMS.find((d) => d.pitch === pitch) ?? DRUMS[0];
  const count = drumRowCount(region.notes, pitch, region.loopLength);
  const edit = (fn: (notes: DawNote[]) => DawNote[]) => studio.updateRegion(track.id, region.id, (r) => (r.type === "midi" ? { ...r, notes: fn(r.notes) } : r));

  return (
    <div className="dw-ed-bar dw-tools" data-daw-tools="seq">
      <label className="dw-field dw-field-inline">
        <span>Pad</span>
        <select className="dw-input dw-input-sm" value={pitch} onChange={(e) => setPitch(Number(e.target.value))} aria-label="Pad the tools act on">
          {DRUMS.map((d) => (
            <option key={d.id} value={d.pitch}>
              {d.label}
            </option>
          ))}
        </select>
      </label>
      <div className="dw-field dw-field-inline">
        <span>Hits per bar</span>
        <Stepper value={Math.min(pulses, spb)} min={0} max={spb} onChange={setPulses} label="Hits per bar" format={(v) => `${v}`} />
      </div>
      <div className="dw-field dw-field-inline">
        <span>Turn</span>
        <Stepper value={Math.min(rotate, spb - 1)} min={0} max={spb - 1} onChange={setRotate} label="Turn the rhythm by this many steps" format={(v) => `${v}`} />
      </div>
      <button type="button" className="dw-btn dw-btn-sm dw-btn-write" onClick={() => edit((ns) => applyEuclid(ns, pitch, Math.min(pulses, spb), rotate, spb, region.loopLength, 0.8))} data-daw-tool="euclid">
        Spread {pad.label}
      </button>
      <span className="dw-tools-sep" aria-hidden="true" />
      <div className="dw-btn-group" role="group" aria-label={`${pad.label} row`}>
        <button type="button" className="dw-btn dw-btn-sm" disabled={count === 0} onClick={() => edit((ns) => shiftDrumRow(ns, pitch, -1, region.loopLength))} aria-label={`Move ${pad.label} one step earlier`} data-daw-tool="shift-left">
          ◀ Shift
        </button>
        <button type="button" className="dw-btn dw-btn-sm" disabled={count === 0} onClick={() => edit((ns) => shiftDrumRow(ns, pitch, 1, region.loopLength))} aria-label={`Move ${pad.label} one step later`} data-daw-tool="shift-right">
          Shift ▶
        </button>
        <button type="button" className="dw-btn dw-btn-sm" disabled={count === 0} onClick={() => edit((ns) => clearDrumRow(ns, pitch))} data-daw-tool="clear-pad">
          Clear {pad.label}
        </button>
      </div>
      <button
        type="button"
        className="dw-btn dw-btn-sm"
        disabled={region.notes.length === 0 || region.loopLength < spb * 2}
        onClick={() => edit((ns) => repeatFirstBar(ns, spb, region.loopLength))}
        title="Copy the first bar over every later bar of this pattern"
        data-daw-tool="repeat-bar"
      >
        Bar 1 → all bars
      </button>
      <span className="dw-ed-hint">Spread places the hits as evenly as the bar allows: 3 is a tresillo, 5 a cinquillo.</span>
    </div>
  );
}
