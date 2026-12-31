"use client";

// 999 Studio — AutoPitch on its own tab (1.103.0).
//
// AutoPitch tunes a recorded take to a set of notes. Until now it was one
// card among the effects; it gets a tab of its own on voice tracks, with
// the styles as tiles, one big Strength knob, and the notes it may land on
// laid out as the twelve keys of an octave: lit keys are allowed, tap one to
// take it out or put it in. The notes can follow the song's key, be every
// note, be any key picked here (without changing the song), or be learned
// from what is sung on the track.

import { useRef, useState } from "react";
import { AudioLines, Ear, Layers, Mic2, Minus, Plus, Sparkles, Waves } from "lucide-react";
import { type DawFx, type DawTrack, type ScaleId, type TuneStyle, NOTE_NAMES, SCALES, SCALE_IDS, TUNE_STYLES, keyLabel, notesMask, tunePitchClasses, tuneSpeedSec } from "@/lib/daw";
import { HearBar } from "./DawHear";
import { Knob, Switch } from "./Knob";
import { type Studio, useFrame } from "./dawUi";

const STYLE_ICON: Record<TuneStyle, React.ReactNode> = {
  natural: <Waves size={18} />,
  classic: <Sparkles size={18} />,
  hard: <AudioLines size={18} />,
  robot: <Minus size={18} />,
  duet: <Layers size={18} />,
  octave: <Mic2 size={18} />,
};

const WHITE = [0, 2, 4, 5, 7, 9, 11];
const BLACK: (number | null)[] = [1, 3, null, 6, 8, 10, null];

const pct = (v: number) => `${Math.round(v * 100)}%`;
const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** The key whose notes these are, if they are exactly one key's: the song's own first, then major and minor before the rarer scales. */
function keyOf(pcs: readonly number[], songRoot: number, songScale: ScaleId): { root: number; scale: ScaleId } | null {
  const roots = [songRoot, ...Array.from({ length: 12 }, (_, i) => i).filter((r) => r !== songRoot)];
  const scales = [songScale, ...SCALE_IDS.filter((s) => s !== songScale)];
  for (const scale of scales) {
    for (const root of roots) {
      if (same(pcs, tunePitchClasses({ tuneKey: "song", tuneNotes: 0 }, root, scale))) return { root, scale };
    }
  }
  return null;
}

export function AutoPitchPanel({ studio, track }: { studio: Studio; track: DawTrack }) {
  const fx = track.fx;
  const { project } = studio;
  const [learning, setLearning] = useState(false);
  const [learned, setLearned] = useState<string | null>(null);
  // The key last picked or learned here. A set of notes belongs to more than one key (F major and D minor
  // are the same seven notes), so the name shown is the one that was asked for, for as long as it still fits.
  const [picked, setPicked] = useState<{ root: number; scale: ScaleId } | null>(null);
  // any hand tweak detaches the rack from its preset name
  const set = (patch: Partial<DawFx>, key: string) => studio.updateTrack(track.id, (t) => ({ ...t, fx: { ...t.fx, ...patch, preset: "" } }), `fx-${track.id}-${key}`);
  const flip = (patch: Partial<DawFx>) => studio.updateTrack(track.id, (t) => ({ ...t, fx: { ...t.fx, ...patch, preset: "" } }));

  const style = TUNE_STYLES.find((x) => x.id === fx.tuneStyle) ?? TUNE_STYLES[0];
  const state = studio.tune(track.id);
  const hasTakes = track.regions.some((r) => r.type === "audio");
  const songKey = keyLabel(project.root, project.scale);
  const allowed = tunePitchClasses(fx, project.root, project.scale);
  const followsSong = !(fx.tuneNotes & 0xfff) && fx.tuneKey === "song";
  const everyNote = allowed.length === 12;
  const fits = picked && same(allowed, tunePitchClasses({ tuneKey: "song", tuneNotes: 0 }, picked.root, picked.scale)) ? picked : null;
  const named = everyNote ? null : (fits ?? keyOf(allowed, project.root, project.scale));
  const off = !fx.tuneOn;

  // While you hear yourself, the key you are being pulled to lights up.
  const live = studio.hear.state === "on" && studio.engine.hearTunes;
  const panel = useRef<HTMLDivElement | null>(null);
  const lit = useRef(-1);
  useFrame(() => {
    const midi = Math.round(studio.engine.liveNote);
    const pc = midi > 0 ? midi % 12 : -1;
    if (pc === lit.current) return;
    lit.current = pc;
    panel.current?.querySelectorAll("[data-note]").forEach((el) => el.classList.toggle("is-live", el.getAttribute("data-note") === String(pc)));
  }, live && fx.tuneOn);

  let status = style.blurb;
  if (fx.tuneOn) {
    if (!hasTakes) status = live ? "You hear it on your voice as you sing." : "Switch on Hear myself to hear it on your voice now, or record a take.";
    else if (state.busy) status = `Tuning… ${Math.round(state.progress * 100)}%`;
    else if (state.total > 0) status = `${state.total === 1 ? "The take is" : `${state.total} takes are`} tuned to ${everyNote ? "the nearest note" : named ? keyLabel(named.root, named.scale) : `${allowed.length} notes`}.`;
  }

  const useKey = (root: number, scale: ScaleId) => {
    setPicked({ root, scale });
    const pcs = tunePitchClasses({ tuneKey: "song", tuneNotes: 0 }, root, scale);
    // the song's own key is "follow the song", so the track keeps following if the song's key changes later
    if (root === project.root && scale === project.scale) flip({ tuneKey: "song", tuneNotes: 0 });
    else flip({ tuneKey: "song", tuneNotes: notesMask(pcs) });
  };
  const toggleNote = (pc: number) => {
    const next = allowed.includes(pc) ? allowed.filter((x) => x !== pc) : [...allowed, pc].sort((a, b) => a - b);
    if (next.length === 0) return; // AutoPitch needs somewhere to land
    if (next.length === 12) flip({ tuneKey: "chromatic", tuneNotes: 0 });
    else if (same(next, tunePitchClasses({ tuneKey: "song", tuneNotes: 0 }, project.root, project.scale))) flip({ tuneKey: "song", tuneNotes: 0 });
    else flip({ tuneKey: "song", tuneNotes: notesMask(next) });
  };
  const learn = async () => {
    if (learning) return;
    setLearning(true);
    setLearned(null);
    try {
      const key = await studio.engine.learnKey(track.id);
      if (!key) {
        setLearned(hasTakes ? "There isn’t enough clear singing on this track to tell its key yet." : "Record or import a take first: the key is learned from what is sung.");
        return;
      }
      useKey(key.root, key.scale);
      const sure = key.confidence >= 0.5 ? "" : key.confidence >= 0.2 ? " Fairly sure: check it by ear." : " Not sure: the melody fits more than one key, so check it by ear.";
      setLearned(`Sounds like ${keyLabel(key.root, key.scale)}.${sure}`);
    } finally {
      setLearning(false);
    }
  };

  const keyButton = (pc: number, black: boolean) => {
    const on = allowed.includes(pc);
    return (
      <button
        key={pc}
        type="button"
        className={`dw-pc${black ? " is-black" : ""}${on ? " is-on" : ""}`}
        aria-pressed={on}
        aria-label={`${NOTE_NAMES[pc]}${on ? ", AutoPitch may land here" : ", left out"}`}
        disabled={off}
        onClick={() => toggleNote(pc)}
        data-note={pc}
      >
        {NOTE_NAMES[pc]}
      </button>
    );
  };

  return (
    <div ref={panel} className={`dw-ap${off ? " is-off" : ""}`} style={{ ["--c" as string]: track.color }}>
      <HearBar studio={studio} track={track} />
      <header className="dw-ap-head">
        <Switch on={fx.tuneOn} onChange={(on) => flip({ tuneOn: on })} label="AutoPitch on" />
        <div className="dw-ap-headcopy">
          <h3 className="dw-fxed-title">AutoPitch</h3>
          <p className="dw-tune-status" role="status" data-ap-status="">
            {status}
          </p>
        </div>
      </header>

      <div className="dw-ap-styles" role="radiogroup" aria-label="AutoPitch style">
        {TUNE_STYLES.map((x) => (
          <button
            key={x.id}
            type="button"
            role="radio"
            aria-checked={fx.tuneStyle === x.id}
            className={`dw-ap-style${fx.tuneStyle === x.id ? " is-on" : ""}`}
            disabled={off}
            onClick={() => flip({ tuneStyle: x.id, tuneAmt: x.amt, tuneSpeed: x.speed })}
            data-ap-style={x.id}
          >
            {STYLE_ICON[x.id]}
            <span>{x.label}</span>
          </button>
        ))}
      </div>

      <div className="dw-ap-main">
        <div className="dw-ap-knobs">
          <Knob label="Strength" size={92} value={fx.tuneAmt} disabled={off} reset={style.amt} onChange={(v) => set({ tuneAmt: v }, "ta")} format={pct} />
          <Knob label="Speed" size={58} value={fx.tuneSpeed} disabled={off || fx.tuneStyle === "robot"} reset={style.speed} onChange={(v) => set({ tuneSpeed: v }, "ts")} format={(v) => (v < 0.01 ? "Instant" : `${Math.round(tuneSpeedSec(v) * 1000)} ms`)} />
        </div>

        <div className="dw-ap-notes">
          <div className="dw-ap-keyrow">
            <label className="dw-field">
              <span>Key</span>
              <select
                className="dw-input dw-input-sm"
                value={everyNote ? "any" : named ? String(named.root) : "custom"}
                disabled={off}
                aria-label="Key AutoPitch tunes to"
                onChange={(e) => {
                  if (e.target.value === "any") flip({ tuneKey: "chromatic", tuneNotes: 0 });
                  else if (e.target.value !== "custom") useKey(Number(e.target.value), named?.scale ?? project.scale);
                }}
                data-ap-key=""
              >
                {!everyNote && !named ? <option value="custom">Your notes</option> : null}
                <option value="any">Any note</option>
                {NOTE_NAMES.map((n, i) => (
                  <option key={n} value={i}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label className="dw-field">
              <span>Scale</span>
              <select className="dw-input dw-input-sm" value={named ? named.scale : ""} disabled={off || everyNote} aria-label="Scale AutoPitch tunes to" onChange={(e) => e.target.value && useKey(named?.root ?? project.root, e.target.value as ScaleId)} data-ap-scale="">
                {!named ? <option value="">{everyNote ? "Every note" : "Your notes"}</option> : null}
                {SCALE_IDS.map((s) => (
                  <option key={s} value={s}>
                    {SCALES[s].label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="dw-pcs" role="group" aria-label="Notes AutoPitch may land on">
            <div className="dw-pcs-black">
              {BLACK.map((pc, i) => (pc === null ? <span key={`gap-${i}`} className="dw-pc-gap" /> : keyButton(pc, true)))}
            </div>
            <div className="dw-pcs-white">{WHITE.map((pc) => keyButton(pc, false))}</div>
          </div>

          <div className="dw-ap-quick">
            <button
              type="button"
              className={`dw-chip${followsSong ? " is-on" : ""}`}
              disabled={off}
              aria-pressed={followsSong}
              onClick={() => {
                setPicked(null);
                flip({ tuneKey: "song", tuneNotes: 0 });
              }}
              data-ap-song=""
            >
              Song key: {songKey}
            </button>
            <button type="button" className="dw-chip" disabled={off || learning} onClick={() => void learn()} data-ap-learn="">
              <Ear size={14} /> {learning ? "Listening…" : "Learn key"}
            </button>
          </div>
          {learned ? (
            <p className="dw-fxed-note" role="status" data-ap-learned="">
              {learned}
            </p>
          ) : (
            <p className="dw-fxed-note">Lit keys are the notes a voice is pulled to. Tap a key to leave it out or bring it in. Picking a key here does not change the song’s.</p>
          )}
        </div>
      </div>

      <div className="dw-ap-detune">
        <span className="dw-ap-detune-k">Detune</span>
        <button type="button" className="dw-ibtn dw-ibtn-sm" disabled={off || fx.tuneDetune <= -50} onClick={() => set({ tuneDetune: fx.tuneDetune - 1 }, "td")} aria-label="One cent flatter">
          <Minus size={15} />
        </button>
        <input
          type="range"
          min={-50}
          max={50}
          step={1}
          value={fx.tuneDetune}
          disabled={off}
          onChange={(e) => set({ tuneDetune: Number(e.target.value) }, "td")}
          onDoubleClick={() => set({ tuneDetune: 0 }, "td")}
          className="dw-range"
          aria-label="Detune, in cents"
          aria-valuetext={`${fx.tuneDetune} cents`}
          data-ap-detune=""
        />
        <button type="button" className="dw-ibtn dw-ibtn-sm" disabled={off || fx.tuneDetune >= 50} onClick={() => set({ tuneDetune: fx.tuneDetune + 1 }, "td")} aria-label="One cent sharper">
          <Plus size={15} />
        </button>
        <span className="dw-ap-detune-v" data-ap-detune-read="">
          {fx.tuneDetune === 0 ? "In tune" : `${fx.tuneDetune > 0 ? "+" : "−"}${Math.abs(fx.tuneDetune)} cents`}
        </span>
      </div>
      <p className="dw-fxed-note dw-ap-detune-note">For a beat that sits a little flat or sharp of concert pitch: the notes AutoPitch tunes to move with it.</p>
    </div>
  );
}
