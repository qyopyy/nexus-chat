"use client";

// 999 Studio — bottom-panel surfaces that aren't tied to one instrument:
// the Mixer (channel strips + master with mastering presets), the per-track
// Effects rack (its preset browser is in DawShare.tsx), the Loops browser (patterns that
// follow the song's key and tempo) and the Lyrics pad. The Instrument tab
// lives in DawInstrument.tsx and the editors in DawEditors.tsx.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Drum, Piano, Play, Plus, Square } from "lucide-react";
import { type DawFx, type DawTrack, type DelayDiv, type ReverbType, type TuneKey, DELAY_DIVS, REVERB_TYPES, TUNE_STYLES, cutoffHz, defaultFx, isAutomated, keyLabel, lowCutHz, tuneSpeedSec } from "@/lib/daw";
import { faderGain, masterGain } from "@/lib/dawEngine";
import { type LoopDef, type LoopKind, LOOPS, LOOP_KINDS, LOOP_PACKS, loopNotes, loopSoundName } from "@/lib/dawLoops";
import { MASTER_PRESETS, getMasterPreset } from "@/lib/dawSounds";
import { PresetBrowser } from "./DawShare";
import { Fader, Knob, Seg, Switch } from "./Knob";
import { type Studio, dbLabel, meterFill, panLabel, useFrame } from "./dawUi";

// ---------------------------------------------------------------------------
// Mixer

export function MixerPanel({ studio }: { studio: Studio }) {
  const { project, engine, selTrack } = studio;
  const meters = useRef(new Map<string, HTMLSpanElement>());
  const masterL = useRef<HTMLSpanElement | null>(null);
  const masterR = useRef<HTMLSpanElement | null>(null);
  const clip = useRef<HTMLSpanElement | null>(null);
  const hot = useRef(0);
  const preset = getMasterPreset(project.master.preset);

  useFrame(() => {
    const up = (peak: number) => `inset(${((1 - meterFill(peak)) * 100).toFixed(1)}% 0 0 0)`;
    for (const [id, el] of meters.current) el.style.clipPath = up(engine.getLevel(id));
    const [l, r] = engine.getMasterLevels();
    if (masterL.current) masterL.current.style.clipPath = up(l);
    if (masterR.current) masterR.current.style.clipPath = up(r);
    if (Math.max(l, r) >= 0.9) hot.current = performance.now();
    if (clip.current) clip.current.classList.toggle("is-on", performance.now() - hot.current < 1200);
  });

  return (
    <div className="dw-mixer">
      <div className="dw-strips">
        {project.tracks.length === 0 ? <p className="dw-dim dw-strips-empty">Tracks you add show up here as channel strips.</p> : null}
        {project.tracks.map((t) => (
          <div key={t.id} className={`dw-strip${selTrack?.id === t.id ? " is-sel" : ""}${t.mute ? " is-muted" : ""}`} style={{ ["--c" as string]: t.color }} onPointerDown={() => studio.select(t.id)}>
            <div className="dw-strip-name" title={t.name}>
              {t.name}
            </div>
            <Knob label="Pan" size={34} value={t.pan} min={-1} max={1} reset={0} bipolar disabled={isAutomated(t, "pan")} onChange={(v) => studio.updateTrack(t.id, (x) => ({ ...x, pan: Math.abs(v) < 0.04 ? 0 : v }), `pan-${t.id}`)} format={(v) => (isAutomated(t, "pan") ? "Lane" : panLabel(v))} />
            <div className="dw-strip-fader">
              <span className="dw-vmeter">
                <span
                  className="dw-vmeter-fill"
                  ref={(el) => {
                    if (el) meters.current.set(t.id, el);
                    else meters.current.delete(t.id);
                  }}
                />
              </span>
              <Fader value={t.volume} reset={0.8} label={`${t.name} volume`} onChange={(v) => studio.updateTrack(t.id, (x) => ({ ...x, volume: v }), `vol-${t.id}`)} />
            </div>
            <div className="dw-strip-db">{isAutomated(t, "volume") ? "Lane" : `${dbLabel(faderGain(t.volume))} dB`}</div>
            <div className="dw-strip-ms">
              <button type="button" className={`dw-ms${t.mute ? " is-mute" : ""}`} aria-pressed={t.mute} aria-label={`Mute ${t.name}`} onClick={() => studio.updateTrack(t.id, (x) => ({ ...x, mute: !x.mute }))}>
                M
              </button>
              <button type="button" className={`dw-ms${t.solo ? " is-solo" : ""}`} aria-pressed={t.solo} aria-label={`Solo ${t.name}`} onClick={() => studio.updateTrack(t.id, (x) => ({ ...x, solo: !x.solo }))}>
                S
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="dw-master">
        <div className="dw-strip dw-strip-master">
          <div className="dw-strip-name">Master</div>
          <span className="dw-clip" ref={clip} title="Lights when the mix is being held back by the output limiter" />
          <div className="dw-strip-fader">
            <span className="dw-vmeter">
              <span className="dw-vmeter-fill" ref={masterL} />
            </span>
            <span className="dw-vmeter">
              <span className="dw-vmeter-fill" ref={masterR} />
            </span>
            <Fader value={project.master.volume} reset={0.85} label="Master volume" onChange={(v) => studio.update((p) => ({ ...p, master: { ...p.master, volume: v } }), "master-vol")} />
          </div>
          <div className="dw-strip-db">{dbLabel(masterGain(project.master.volume))} dB</div>
        </div>
        <div className="dw-mastering">
          <p className="dw-side-title">Mastering</p>
          <div className="dw-master-list" role="radiogroup" aria-label="Mastering preset">
            {MASTER_PRESETS.map((m) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={preset.id === m.id}
                className={`dw-pick dw-pick-flat${preset.id === m.id ? " is-on" : ""}`}
                onClick={() => studio.update((p) => ({ ...p, master: { ...p.master, preset: m.id } }))}
              >
                <strong>{m.name}</strong>
              </button>
            ))}
          </div>
          <p className="dw-dim">{preset.blurb} The same chain runs when you export.</p>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Effects rack

const pct = (v: number) => `${Math.round(v * 100)}%`;
const eqDb = (v: number) => `${v >= 0 ? "+" : ""}${(v * 12).toFixed(1)} dB`;
const hz = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)} kHz` : `${Math.round(v)} Hz`);

function Module({ title, on, onToggle, children }: { title: string; on?: boolean; onToggle?: (on: boolean) => void; children: React.ReactNode }) {
  return (
    <div className={`dw-fx${on === false ? " is-off" : ""}`}>
      <div className="dw-fx-head">
        <span className="dw-fx-title">{title}</span>
        {onToggle ? <Switch on={!!on} onChange={onToggle} label={`${title} on`} /> : null}
      </div>
      <div className="dw-fx-body">{children}</div>
    </div>
  );
}

export function FxPanel({ studio, track }: { studio: Studio; track: DawTrack }) {
  const fx = track.fx;
  // any hand tweak detaches the rack from its preset name
  const set = (patch: Partial<DawFx>, key: string) => studio.updateTrack(track.id, (t) => ({ ...t, fx: { ...t.fx, ...patch, preset: "" } }), `fx-${track.id}-${key}`);
  const flip = (patch: Partial<DawFx>) => studio.updateTrack(track.id, (t) => ({ ...t, fx: { ...t.fx, ...patch, preset: "" } }));

  return (
    <div className="dw-rack" style={{ ["--c" as string]: track.color }}>
      <PresetBrowser studio={studio} track={track} clean={isClean(fx)} />
      <div className="dw-rack-modules">
        {track.kind === "audio" ? <AutoPitchModule studio={studio} track={track} set={set} flip={flip} /> : null}
        <Module title="EQ">
          <Knob label="Low cut" value={fx.lowCut} reset={0} onChange={(v) => set({ lowCut: v }, "lc")} format={(v) => (v < 0.01 ? "Off" : hz(lowCutHz(v)))} />
          <Knob label="Low" value={fx.eqLow} min={-1} max={1} reset={0} bipolar onChange={(v) => set({ eqLow: v }, "el")} format={eqDb} />
          <Knob label="Mid" value={fx.eqMid} min={-1} max={1} reset={0} bipolar onChange={(v) => set({ eqMid: v }, "em")} format={eqDb} />
          <Knob label="High" value={fx.eqHigh} min={-1} max={1} reset={0} bipolar onChange={(v) => set({ eqHigh: v }, "eh")} format={eqDb} />
        </Module>
        <Module title="Compressor" on={fx.compOn} onToggle={(on) => flip({ compOn: on })}>
          <Knob label="Amount" value={fx.compAmt} disabled={!fx.compOn} reset={0.4} onChange={(v) => set({ compAmt: v }, "ca")} format={pct} />
        </Module>
        <Module title="Drive" on={fx.driveOn} onToggle={(on) => flip({ driveOn: on })}>
          <Knob label="Amount" value={fx.driveAmt} disabled={!fx.driveOn} reset={0.3} onChange={(v) => set({ driveAmt: v }, "da")} format={pct} />
        </Module>
        <Module title="Filter">
          <Knob label="Cutoff" value={fx.cutoff} reset={1} disabled={isAutomated(track, "cutoff")} onChange={(v) => set({ cutoff: v }, "fc")} format={(v) => (isAutomated(track, "cutoff") ? "Lane" : v > 0.995 ? "Open" : hz(cutoffHz(v)))} />
          <Knob label="Resonance" value={fx.reso} reset={0} onChange={(v) => set({ reso: v }, "fr")} format={pct} />
        </Module>
        <Module title="Chorus" on={fx.chorusOn} onToggle={(on) => flip({ chorusOn: on })}>
          <Knob label="Amount" value={fx.chorusAmt} disabled={!fx.chorusOn} reset={0.3} onChange={(v) => set({ chorusAmt: v }, "ch")} format={pct} />
        </Module>
        <Module title="Delay" on={fx.delayOn} onToggle={(on) => flip({ delayOn: on })}>
          <Knob label="Mix" value={fx.delayAmt} disabled={!fx.delayOn || isAutomated(track, "delay")} reset={0.3} onChange={(v) => set({ delayAmt: v }, "dm")} format={(v) => (isAutomated(track, "delay") ? "Lane" : pct(v))} />
          <Knob label="Feedback" value={fx.delayFb} max={0.9} disabled={!fx.delayOn} reset={0.35} onChange={(v) => set({ delayFb: v }, "df")} format={pct} />
          <label className="dw-field dw-fx-select">
            <span>Time</span>
            <select className="dw-input dw-input-sm" value={fx.delayDiv} disabled={!fx.delayOn} onChange={(e) => flip({ delayDiv: e.target.value as DelayDiv })}>
              {DELAY_DIVS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
        </Module>
        <Module title="Reverb" on={fx.reverbOn} onToggle={(on) => flip({ reverbOn: on })}>
          <Knob label="Mix" value={fx.reverbAmt} disabled={!fx.reverbOn || isAutomated(track, "reverb")} reset={0.3} onChange={(v) => set({ reverbAmt: v }, "rm")} format={(v) => (isAutomated(track, "reverb") ? "Lane" : pct(v))} />
          <div className="dw-field dw-fx-select">
            <span>Space</span>
            <Seg<ReverbType> value={fx.reverbType} onChange={(v) => flip({ reverbType: v })} label="Reverb space" options={REVERB_TYPES} />
          </div>
        </Module>
      </div>
    </div>
  );
}

/** AutoPitch: pitch correction for recorded takes. Sits first in the rack because it works on the take itself. */
function AutoPitchModule({ studio, track, set, flip }: { studio: Studio; track: DawTrack; set: (patch: Partial<DawFx>, key: string) => void; flip: (patch: Partial<DawFx>) => void }) {
  const fx = track.fx;
  const style = TUNE_STYLES.find((x) => x.id === fx.tuneStyle) ?? TUNE_STYLES[0];
  const state = studio.tune(track.id);
  const hasTakes = track.regions.some((r) => r.type === "audio");
  const key = keyLabel(studio.project.root, studio.project.scale);
  let status = style.blurb;
  if (fx.tuneOn) {
    if (!hasTakes) status = "Record or import a take and it is tuned as soon as it lands.";
    else if (state.busy) status = `Tuning… ${Math.round(state.progress * 100)}%`;
    else if (state.total > 0) status = `${state.total === 1 ? "The take is" : `${state.total} takes are`} tuned to ${fx.tuneKey === "song" ? key : "the nearest semitone"}.`;
  }
  return (
    <Module title="AutoPitch" on={fx.tuneOn} onToggle={(on) => flip({ tuneOn: on })}>
      <label className="dw-field dw-fx-select">
        <span>Style</span>
        <select
          className="dw-input dw-input-sm"
          value={fx.tuneStyle}
          disabled={!fx.tuneOn}
          onChange={(e) => {
            const next = TUNE_STYLES.find((x) => x.id === e.target.value) ?? TUNE_STYLES[0];
            flip({ tuneStyle: next.id, tuneAmt: next.amt, tuneSpeed: next.speed });
          }}
        >
          {TUNE_STYLES.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
            </option>
          ))}
        </select>
      </label>
      <Knob label="Strength" value={fx.tuneAmt} disabled={!fx.tuneOn} reset={style.amt} onChange={(v) => set({ tuneAmt: v }, "ta")} format={pct} />
      <Knob label="Speed" value={fx.tuneSpeed} disabled={!fx.tuneOn || fx.tuneStyle === "robot"} reset={style.speed} onChange={(v) => set({ tuneSpeed: v }, "ts")} format={(v) => (v < 0.01 ? "Instant" : `${Math.round(tuneSpeedSec(v) * 1000)} ms`)} />
      <div className="dw-field dw-fx-select">
        <span>Notes</span>
        <Seg<TuneKey>
          value={fx.tuneKey}
          onChange={(v) => flip({ tuneKey: v })}
          label="Notes AutoPitch may land on"
          options={[
            { id: "song", label: key },
            { id: "chromatic", label: "Any" },
          ]}
        />
      </div>
      <p className="dw-tune-status" role="status">
        {status}
      </p>
    </Module>
  );
}

function isClean(fx: DawFx): boolean {
  const d = defaultFx();
  return (
    !fx.tuneOn && !fx.compOn && !fx.driveOn && !fx.chorusOn && !fx.delayOn && !fx.reverbOn && fx.lowCut === d.lowCut && fx.eqLow === 0 && fx.eqMid === 0 && fx.eqHigh === 0 && fx.cutoff === 1 && fx.reso === 0
  );
}

// ---------------------------------------------------------------------------
// Loops browser + lyrics pad

export function LoopsPanel({ studio }: { studio: Studio }) {
  const { project, engine } = studio;
  const [pack, setPack] = useState<string>("all");
  const [kind, setKind] = useState<LoopKind | "all">("all");
  const [playingId, setPlayingId] = useState<string | null>(null);

  useEffect(() => {
    engine.onPreviewEnd = () => setPlayingId(null);
    return () => {
      engine.onPreviewEnd = null;
      engine.stopPreview();
    };
  }, [engine]);

  const list = LOOPS.filter((l) => (pack === "all" || l.pack === pack) && (kind === "all" || l.kind === kind));

  const toggle = (def: LoopDef) => {
    if (playingId === def.id) {
      engine.stopPreview();
      setPlayingId(null);
      return;
    }
    setPlayingId(def.id);
    void engine.preview(def.kind === "drums" ? "drums" : "keys", def.sound, loopNotes(def, project), project.bpm);
  };

  return (
    <div className="dw-loops">
      <div className="dw-loops-filters">
        <div className="dw-chips" role="radiogroup" aria-label="Style">
          <button type="button" role="radio" aria-checked={pack === "all"} className={`dw-chip${pack === "all" ? " is-on" : ""}`} onClick={() => setPack("all")}>
            All styles
          </button>
          {LOOP_PACKS.map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={pack === p.id} className={`dw-chip${pack === p.id ? " is-on" : ""}`} onClick={() => setPack(p.id)}>
              {p.name}
            </button>
          ))}
        </div>
        <div className="dw-chips" role="radiogroup" aria-label="Part">
          <button type="button" role="radio" aria-checked={kind === "all"} className={`dw-chip dw-chip-quiet${kind === "all" ? " is-on" : ""}`} onClick={() => setKind("all")}>
            All parts
          </button>
          {LOOP_KINDS.map((k) => (
            <button key={k.id} type="button" role="radio" aria-checked={kind === k.id} className={`dw-chip dw-chip-quiet${kind === k.id ? " is-on" : ""}`} onClick={() => setKind(k.id)}>
              {k.label}
            </button>
          ))}
        </div>
      </div>
      <p className="dw-hint dw-loops-note">
        Loops are written for this song: they play in {keyLabel(project.root, project.scale)} at {project.bpm} bpm and drop in at the playhead.
      </p>
      <ul className="dw-loop-list">
        {list.map((def) => {
          const on = playingId === def.id;
          return (
            <li key={def.id} className={`dw-loop-row${on ? " is-playing" : ""}`}>
              <button type="button" className="dw-loop-play" onClick={() => toggle(def)} aria-label={on ? `Stop ${def.name}` : `Preview ${def.name}`}>
                {on ? <Square size={13} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
              </button>
              <span className="dw-loop-icon">{def.kind === "drums" ? <Drum size={15} /> : <Piano size={15} />}</span>
              <span className="dw-loop-main">
                <strong>{def.name}</strong>
                <span>
                  {loopSoundName(def)}, {def.bars} bar{def.bars === 1 ? "" : "s"}
                </span>
              </span>
              <span className="dw-loop-tag">{LOOP_PACKS.find((p) => p.id === def.pack)?.name}</span>
              <button type="button" className="dw-btn dw-btn-sm dw-loop-add" onClick={() => studio.addLoop(def.id)} aria-label={`Add ${def.name} to the song`}>
                <Plus size={15} /> Add
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function LyricsPanel({ studio }: { studio: Studio }) {
  const text = studio.project.lyrics;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const lines = text.trim() ? text.split("\n").filter((l) => l.trim()).length : 0;
  const pad = useRef<HTMLTextAreaElement | null>(null);
  const typed = useRef(text);
  // When someone else's lines arrive while I am writing, my caret stays where I was writing
  // (the browser would otherwise throw it to the end of the text).
  const caret = useRef<{ value: string; start: number; end: number } | null>(null);
  const remember = (el: HTMLTextAreaElement) => {
    caret.current = { value: el.value, start: el.selectionStart, end: el.selectionEnd };
  };
  useLayoutEffect(() => {
    const was = caret.current;
    const field = pad.current;
    if (!was || !field || text === typed.current || was.value === text) return;
    const map = (pos: number) => {
      // unchanged text in front of the caret keeps it in place; changes in front of it shift it
      let head = 0;
      const max = Math.min(was.value.length, text.length);
      while (head < max && was.value[head] === text[head]) head += 1;
      if (pos <= head) return pos;
      let tail = 0;
      while (tail < max - head && was.value[was.value.length - 1 - tail] === text[text.length - 1 - tail]) tail += 1;
      const fromEnd = was.value.length - pos;
      return fromEnd <= tail ? text.length - fromEnd : text.length - tail;
    };
    const start = map(was.start);
    const end = map(was.end);
    field.setSelectionRange(start, end);
    caret.current = { value: text, start, end };
  }, [text]);
  return (
    <div className="dw-lyrics">
      <textarea
        ref={pad}
        className="dw-lyrics-pad"
        value={text}
        maxLength={20000}
        placeholder={"Write lyrics and notes here.\nThey save with the project, so they are there when you record."}
        onChange={(e) => {
          typed.current = e.target.value;
          remember(e.currentTarget);
          studio.update((p) => ({ ...p, lyrics: e.target.value }), "lyrics");
        }}
        onSelect={(e) => remember(e.currentTarget)}
        onBlur={() => {
          caret.current = null;
        }}
        spellCheck
        aria-label="Lyrics and notes"
      />
      <p className="dw-hint">
        {words} word{words === 1 ? "" : "s"}, {lines} line{lines === 1 ? "" : "s"}
      </p>
    </div>
  );
}
