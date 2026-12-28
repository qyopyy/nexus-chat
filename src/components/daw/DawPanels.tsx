"use client";

// 999 Studio — bottom-panel surfaces that aren't tied to one instrument:
// the Mixer (channel strips + master with mastering presets), the per-track
// Effects chain (DawFxChain.tsx; its preset browser is in DawShare.tsx), the Loops browser (patterns that
// follow the song's key and tempo) and the Lyrics pad. The Instrument tab
// lives in DawInstrument.tsx and the editors in DawEditors.tsx.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Drum, FileText, Piano, Play, Plus, ScrollText, Square } from "lucide-react";
import { type DawTrack, isAutomated, keyLabel } from "@/lib/daw";
import { faderGain, masterGain } from "@/lib/dawEngine";
import { type LoopDef, type LoopKind, LOOPS, LOOP_KINDS, LOOP_PACKS, loopNotes, loopSoundName } from "@/lib/dawLoops";
import { centrePans, clearSoloMute } from "@/lib/dawPro";
import { MASTER_PRESETS, getMasterPreset } from "@/lib/dawSounds";
import { rackModules } from "@/lib/dawPresets";
import { FxChainPanel } from "./DawFxChain";
import { Fader, Knob } from "./Knob";
import { fromLrc, retime, sungCount, timedCount, toLrc } from "@/lib/dawLyrics";
import { safeFileName } from "@/lib/dawExport";
import { deliverFile, type Studio, dbLabel, meterFill, panLabel, useFrame } from "./dawUi";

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
            <button
              type="button"
              className={`dw-fxchip${rackModules(t.fx).length ? " is-on" : ""}`}
              onClick={() => {
                studio.select(t.id);
                studio.openTab("fx");
              }}
              aria-label={`Effects on ${t.name}: ${rackModules(t.fx).length || "none"}. Open them`}
              data-strip-fx={t.id}
            >
              {rackModules(t.fx).length ? `FX ${rackModules(t.fx).length}` : "+ FX"}
            </button>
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
          <div className="dw-mix-resets" role="group" aria-label="Mixer resets">
            <button type="button" className="dw-btn dw-btn-sm" disabled={!project.tracks.some((t) => t.solo || t.mute)} onClick={() => studio.update((p) => clearSoloMute(p))} title="Take every solo and every mute off" data-daw-tool="hear-all">
              Hear all
            </button>
            <button type="button" className="dw-btn dw-btn-sm" disabled={!project.tracks.some((t) => t.pan !== 0 && !isAutomated(t, "pan"))} onClick={() => studio.update((p) => centrePans(p))} title="Put every track back in the middle" data-daw-tool="centre-pans">
              Centre pans
            </button>
          </div>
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
// Effects: the chain and its editors live in DawFxChain.tsx. Keyed by track, so the row of tiles
// starts fresh when another track is selected.

export function FxPanel({ studio, track }: { studio: Studio; track: DawTrack }) {
  return <FxChainPanel key={track.id} studio={studio} track={track} />;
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
  const sung = sungCount(text);
  const timed = timedCount(studio.project.lyricTimes, sung);
  const tagged = useMemo(() => (/\[\d/.test(text) ? fromLrc(text, studio.project.bpm) : null), [text, studio.project.bpm]);
  const saveLrc = async () => {
    const lrc = toLrc(text, studio.project.lyricTimes, studio.project.bpm, { title: studio.project.name });
    if (!lrc) return;
    const name = `${safeFileName(studio.project.name)}.lrc`;
    if ((await deliverFile(new Blob([lrc], { type: "text/plain" }), name)) === "saved") studio.notify(`Saved ${name}`);
  };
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
          const after = e.target.value;
          studio.update((p) => ({ ...p, lyrics: after, lyricTimes: retime(p.lyrics, after, p.lyricTimes) }), "lyrics");
        }}
        onSelect={(e) => remember(e.currentTarget)}
        onBlur={() => {
          caret.current = null;
        }}
        spellCheck
        aria-label="Lyrics and notes"
      />
      {tagged ? (
        <div className="dw-privacy-row">
          <p>There are times written in this text. The studio can use them, so the words follow the song.</p>
          <button type="button" className="dw-btn dw-btn-sm" onClick={() => studio.update((p) => ({ ...p, lyrics: tagged.text, lyricTimes: tagged.times }))} data-lyrics-lrc>
            Use them
          </button>
        </div>
      ) : null}
      <div className="dw-lyrics-foot">
        <button type="button" className="dw-btn dw-btn-sm dw-btn-primary" onClick={() => studio.openDialog("prompter")} disabled={!sung} data-lyrics-prompter>
          <ScrollText size={15} /> Prompter
        </button>
        {timed ? (
          <button type="button" className="dw-btn dw-btn-sm" onClick={() => void saveLrc()} title="The words with their times, for players and lyrics services">
            <FileText size={15} /> Save as .lrc
          </button>
        ) : null}
        <span className="dw-dim">
          {words} word{words === 1 ? "" : "s"}, {lines} line{lines === 1 ? "" : "s"}
          {timed ? `, ${timed === sung ? "all" : timed} timed` : ""}
        </span>
      </div>
    </div>
  );
}
