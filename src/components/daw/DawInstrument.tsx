"use client";

// 999 Studio — the Instrument tab: drum pads, the playable keyboard with
// its sound browser, and the recording desk for voice / audio tracks.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { FileAudio, Keyboard as KeyboardIcon, Plug, ScrollText, Square } from "lucide-react";
import { type DawTrack, DRUMS, NOTE_NAMES, PAD_LAYOUT, SCALES, clamp, isInScale, noteName, pitchForDrum } from "@/lib/daw";
import { DRUM_KITS, PATCH_CATEGORIES, SYNTH_PATCHES, getKit, getPatch } from "@/lib/dawSounds";
import { Knob, Stepper, Switch } from "./Knob";
import { type Studio, meterFill, useFrame } from "./dawUi";

// ---------------------------------------------------------------------------
// Drum pads

const DRUM_BY_ID = new Map(DRUMS.map((d) => [d.id, d]));

export function PadsPanel({ studio, track }: { studio: Studio; track: DawTrack }) {
  const kit = getKit(track.instrument);

  useEffect(() => {
    void studio.engine.ensureKit(track.instrument);
  }, [studio.engine, track.instrument]);

  const setKit = (id: string) => {
    studio.updateTrack(track.id, (t) => ({ ...t, instrument: id }));
    void studio.engine.ensureKit(id).then(() => studio.playNote(track.id, pitchForDrum("kick"), true, 0.9));
  };

  const hit = (e: React.PointerEvent<HTMLButtonElement>, pitch: number) => {
    e.preventDefault();
    const el = e.currentTarget;
    const force = e.pointerType !== "mouse" && e.pressure > 0 && e.pressure < 1 ? 0.55 + e.pressure * 0.45 : 0.92;
    studio.playNote(track.id, pitch, true, force);
    el.classList.add("is-hit");
    window.setTimeout(() => el.classList.remove("is-hit"), 110);
  };

  return (
    <div className="dw-inst dw-inst-pads">
      <aside className="dw-side">
        <label className="dw-field dw-side-select">
          <span>Drum kit</span>
          <select className="dw-input" value={kit.id} onChange={(e) => setKit(e.target.value)}>
            {DRUM_KITS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>
        </label>
        <div className="dw-side-list" role="listbox" aria-label="Drum kit">
          <p className="dw-side-title">Drum kit</p>
          {DRUM_KITS.map((k) => (
            <button key={k.id} type="button" role="option" aria-selected={kit.id === k.id} className={`dw-pick${kit.id === k.id ? " is-on" : ""}`} onClick={() => setKit(k.id)}>
              <strong>{k.name}</strong>
              <span>{k.blurb}</span>
            </button>
          ))}
        </div>
        <TypingHint studio={studio} drums />
      </aside>
      <div className="dw-pads" style={{ ["--c" as string]: track.color }}>
        {PAD_LAYOUT.map((id) => {
          const d = DRUM_BY_ID.get(id)!;
          return (
            <button key={id} type="button" className="dw-pad" onPointerDown={(e) => hit(e, d.pitch)} aria-label={d.label}>
              <span>{d.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function TypingHint({ studio, drums }: { studio: Studio; drums?: boolean }) {
  if (studio.isTouch && !studio.midi.supported) return null;
  return (
    <div className="dw-inputs">
      {!studio.isTouch ? (
        <label className="dw-check">
          <Switch on={studio.settings.typing} onChange={(on) => studio.setSettings({ typing: on })} label="Play from the computer keyboard" />
          <span>
            <KeyboardIcon size={14} /> Computer keyboard
            <small>{drums ? "A S D F G H J K and the row above hit pads" : "A–L are white keys, W E T Y U black; Z / X change octave"}</small>
          </span>
        </label>
      ) : null}
      {studio.midi.supported ? (
        <button type="button" className="dw-btn dw-btn-sm" onClick={studio.midi.connect}>
          <Plug size={14} /> {studio.midi.connected ? "MIDI keyboard connected" : "Connect a MIDI keyboard"}
        </button>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Keys

const WHITE = [0, 2, 4, 5, 7, 9, 11];
const HAS_SHARP = [true, true, false, true, true, true, false]; // a black key sits after C D F G A

export function KeysPanel({ studio, track }: { studio: Studio; track: DawTrack }) {
  const patch = getPatch(track.instrument);
  const knobs = track.knobs;
  const [octave, setOctave] = useState(3 + (patch.octave ?? 0));
  const setKnob = (patch_: Partial<typeof knobs>) => studio.updateTrack(track.id, (t) => ({ ...t, knobs: { ...t.knobs, ...patch_ } }), `knob-${track.id}`);

  useEffect(() => {
    setOctave(3 + (getPatch(track.instrument).octave ?? 0));
  }, [track.instrument, track.id]);

  const setPatch = (id: string) => {
    studio.updateTrack(track.id, (t) => ({ ...t, instrument: id }));
    const base = 12 * (4 + (getPatch(id).octave ?? 0)) + studio.project.root;
    window.setTimeout(() => {
      studio.playNote(track.id, base, true, 0.85);
      window.setTimeout(() => studio.playNote(track.id, base, false), 420);
    }, 30);
  };

  return (
    <div className="dw-inst dw-inst-keys">
      <aside className="dw-side">
        <label className="dw-field dw-side-select">
          <span>Sound</span>
          <select className="dw-input" value={patch.id} onChange={(e) => setPatch(e.target.value)}>
            {PATCH_CATEGORIES.map((cat) => (
              <optgroup key={cat} label={cat}>
                {SYNTH_PATCHES.filter((p) => p.category === cat).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <div className="dw-side-list" role="listbox" aria-label="Sound">
          {PATCH_CATEGORIES.map((cat) => (
            <div key={cat} className="dw-side-group">
              <p className="dw-side-title">{cat}</p>
              {SYNTH_PATCHES.filter((p) => p.category === cat).map((p) => (
                <button key={p.id} type="button" role="option" aria-selected={patch.id === p.id} className={`dw-pick dw-pick-flat${patch.id === p.id ? " is-on" : ""}`} onClick={() => setPatch(p.id)}>
                  <strong>{p.name}</strong>
                </button>
              ))}
            </div>
          ))}
        </div>
      </aside>
      <div className="dw-keys-main">
        <div className="dw-keys-bar">
          <div className="dw-knob-row">
            <Knob label="Tone" value={knobs.tone} reset={0.6} onChange={(v) => setKnob({ tone: v })} format={(v) => `${Math.round(v * 100)}`} />
            <Knob label="Attack" value={knobs.attack} max={0.4} reset={0} onChange={(v) => setKnob({ attack: v })} format={(v) => `${Math.round(v * 1000)} ms`} />
            <Knob label="Release" value={knobs.release} min={0.05} max={2} reset={0.3} onChange={(v) => setKnob({ release: v })} format={(v) => `${v.toFixed(2)} s`} />
            <Knob label="Detune" value={knobs.detune} min={-50} max={50} reset={0} bipolar onChange={(v) => setKnob({ detune: Math.round(v) })} format={(v) => `${Math.round(v)} ct`} />
            <Knob label="Glide" value={knobs.glide} reset={0} onChange={(v) => setKnob({ glide: v })} format={(v) => (v <= 0.01 ? "Off" : `${Math.round(v * 400)} ms`)} />
          </div>
          <div className="dw-keys-tools">
            <div className="dw-field dw-field-inline">
              <span>Octave</span>
              <Stepper value={octave} min={0} max={7} onChange={setOctave} label="Keyboard octave" format={(v) => `C${v}`} />
            </div>
            <TypingHint studio={studio} />
          </div>
        </div>
        <Keyboard studio={studio} track={track} octave={octave} />
        <p className="dw-hint">
          {NOTE_NAMES[studio.project.root]} {SCALES[studio.project.scale].label}: dots mark notes in the key, the tinted key is the root. Press record and play to capture a take.
        </p>
      </div>
    </div>
  );
}

function Keyboard({ studio, track, octave }: { studio: Studio; track: DawTrack; octave: number }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [count, setCount] = useState(14);
  const held = useRef(new Map<number, number>()); // pointerId → midi
  const { root, scale } = studio.project;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const keyW = studio.isTouch ? 44 : 38;
    const measure = () => setCount(clamp(Math.floor(el.clientWidth / keyW), 7, 36));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [studio.isTouch]);

  const base = 12 * (octave + 1);
  const whites = Array.from({ length: count }, (_, i) => base + 12 * Math.floor(i / 7) + WHITE[i % 7]);

  const keyAt = (x: number, y: number): { midi: number; el: HTMLElement; vel: number } | null => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const midi = el?.dataset.midi;
    if (!el || midi === undefined) return null;
    const r = el.getBoundingClientRect();
    return { midi: Number(midi), el, vel: clamp(0.55 + ((y - r.top) / r.height) * 0.45, 0.5, 1) };
  };

  const light = (midi: number, on: boolean) => {
    ref.current?.querySelector<HTMLElement>(`[data-midi="${midi}"]`)?.classList.toggle("is-down", on);
  };

  const press = (e: React.PointerEvent) => {
    const hit = keyAt(e.clientX, e.clientY);
    const prev = held.current.get(e.pointerId);
    if (hit && hit.midi === prev) return;
    if (prev !== undefined) {
      studio.playNote(track.id, prev, false);
      light(prev, false);
      held.current.delete(e.pointerId);
    }
    if (hit) {
      held.current.set(e.pointerId, hit.midi);
      studio.playNote(track.id, hit.midi, true, hit.vel);
      light(hit.midi, true);
    }
  };

  const release = (e: React.PointerEvent) => {
    const prev = held.current.get(e.pointerId);
    if (prev !== undefined) {
      studio.playNote(track.id, prev, false);
      light(prev, false);
      held.current.delete(e.pointerId);
    }
  };

  useEffect(
    () => () => {
      for (const midi of held.current.values()) studio.playNote(track.id, midi, false);
      held.current.clear();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [track.id],
  );

  return (
    <div
      className="dw-kbd"
      ref={ref}
      style={{ ["--c" as string]: track.color }}
      onPointerDown={(e) => {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        press(e);
      }}
      onPointerMove={(e) => {
        if (held.current.has(e.pointerId)) press(e);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      role="group"
      aria-label="Keyboard"
    >
      {whites.map((midi) => {
        const pc = midi % 12;
        return (
          <div key={midi} data-midi={midi} className={`dw-key${pc === root ? " is-root" : ""}`}>
            {isInScale(midi, root, scale) && pc !== root ? <i className="dw-key-dot" /> : null}
            {pc === 0 ? <span className="dw-key-name">{noteName(midi)}</span> : null}
          </div>
        );
      })}
      {whites.map((midi, i) =>
        HAS_SHARP[i % 7] && i < count - 1 ? (
          <div
            key={midi + 1}
            data-midi={midi + 1}
            className={`dw-key dw-key-black${(midi + 1) % 12 === root ? " is-root" : ""}`}
            style={{ left: `${((i + 1) * 100) / count - 31 / count}%`, width: `${62 / count}%` }}
          >
            {isInScale(midi + 1, root, scale) && (midi + 1) % 12 !== root ? <i className="dw-key-dot" /> : null}
          </div>
        ) : null,
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Voice / audio: the recording desk

export function AudioPanel({ studio, track, recError }: { studio: Studio; track: DawTrack; recError: string | null }) {
  const { project, engine, recording } = studio;
  const meterRef = useRef<HTMLSpanElement | null>(null);
  const clipRef = useRef<HTMLSpanElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const hot = useRef(0);

  useFrame(() => {
    const open = engine.inputOpen;
    const level = open ? engine.getInputLevel() : 0;
    if (meterRef.current) meterRef.current.style.clipPath = `inset(0 ${((1 - meterFill(level)) * 100).toFixed(1)}% 0 0)`;
    if (level >= 0.98) hot.current = performance.now();
    if (clipRef.current) clipRef.current.classList.toggle("is-on", performance.now() - hot.current < 900);
  });

  const armed = recording && studio.take?.trackId === track.id;
  const rounds = studio.settings.loopTakes && project.loop.on && project.loop.end - project.loop.start >= 4;

  return (
    <div className="dw-inst dw-inst-audio">
      <div className="dw-rec-card">
        <button type="button" className={`dw-bigrec${armed ? " is-on" : ""}`} onClick={studio.toggleRecord} aria-label={armed ? "Stop recording" : "Record a take"}>
          {armed ? <Square size={22} fill="currentColor" /> : <span className="dw-rec-dot" />}
        </button>
        <div className="dw-rec-copy">
          <p className="dw-rec-title">{armed ? "Recording…" : `Record on ${track.name}`}</p>
          <p className="dw-dim">
            {armed
              ? studio.take?.round
                ? "Go round as often as you like. Every round is a take, and you pick the best one after."
                : "Press stop to keep the take. It lands on the timeline where you started."
              : rounds
                ? `The loop is on: the take starts where the loop does${project.countIn ? ", after a one-bar count-in" : ""}, and every round is another take.`
              : `The take starts at the playhead${project.countIn ? " after a one-bar count-in" : ""}. Use headphones so the mic doesn't hear the song.`}
          </p>
          <div className="dw-inmeter" aria-hidden="true">
            <span className="dw-inmeter-fill" ref={meterRef} />
            <span className="dw-inmeter-clip" ref={clipRef} />
          </div>
        </div>
      </div>
      {project.lyrics.trim() && !armed ? (
        <button type="button" className="dw-btn dw-btn-sm dw-rec-lyrics" onClick={() => studio.openDialog("prompter")} data-rec-prompter>
          <ScrollText size={15} /> Read the lyrics while you record
        </button>
      ) : null}
      {recError ? <p className="dw-error">{recError}</p> : null}
      <div className="dw-rec-opts">
        <label className="dw-check">
          <Switch
            on={track.monitor}
            onChange={(on) => {
              studio.updateTrack(track.id, (t) => ({ ...t, monitor: on }));
              if (engine.inputOpen) engine.setMonitor(on ? track.id : null);
            }}
            label="Monitor through effects"
          />
          <span>
            Hear yourself through the effects
            <small>Headphones only. On speakers it feeds back.</small>
          </span>
        </label>
        <label className="dw-check">
          <Switch on={project.countIn} onChange={(on) => studio.update((p) => ({ ...p, countIn: on }))} label="Count-in" />
          <span>
            Count-in
            <small>One bar of clicks before the take starts.</small>
          </span>
        </label>
        <label className="dw-check">
          <Switch on={studio.settings.loopTakes} onChange={(on) => studio.setSettings({ loopTakes: on })} label="Takes round the loop" />
          <span>
            Takes round the loop
            <small>With the loop on, recording goes round it and keeps every round as a take.</small>
          </span>
        </label>
        <label className="dw-check">
          <Switch on={project.metronome} onChange={(on) => studio.update((p) => ({ ...p, metronome: on }))} label="Metronome" />
          <span>
            Metronome
            <small>Click along while the song plays. It is never recorded.</small>
          </span>
        </label>
        <div className="dw-check">
          <Stepper value={studio.settings.latencyMs} min={-100} max={400} step={5} onChange={(v) => studio.setSettings({ latencyMs: v })} label="Timing trim" format={(v) => `${v > 0 ? "+" : ""}${v} ms`} />
          <span>
            Timing trim
            <small>If takes land late against the beat, raise this. It is remembered for this device.</small>
          </span>
        </div>
      </div>
      <div className="dw-rec-import">
        <button type="button" className="dw-btn" onClick={() => fileRef.current?.click()}>
          <FileAudio size={16} /> Import an audio file
        </button>
        <span className="dw-dim">WAV, MP3, M4A, OGG or FLAC. It lands on this track at the playhead.</span>
        <input
          ref={fileRef}
          type="file"
          accept="audio/*,.wav,.mp3,.m4a,.aac,.ogg,.flac,.aif,.aiff"
          multiple
          hidden
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            void studio.importAudio(files, track.id);
          }}
        />
      </div>
    </div>
  );
}
