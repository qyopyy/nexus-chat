"use client";

// 999 Studio — the effect chain (1.103.0).
//
// A track's effects as a signal path you read from left to right: one tile
// per effect that is on the track, in the order the sound runs through
// them, and one editor at a time underneath. Every picture is drawn from
// the settings themselves (the EQ tile is the EQ's own curve, the delay
// tile its own echoes), so a glance at the row tells you what the track
// sounds like. The dynamics editors show, live, how far they are turning
// the track down.
//
// The order is the rack's own and is fixed: noise remover, EQ, de-esser,
// compressor, drive, filter, chorus, delay, reverb. AutoPitch works on the
// take before any of this and has its own tab (DawAutoPitch.tsx). Presets
// (whole racks under a name) open from the bar on top; their browser is in
// DawShare.tsx.

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { ChevronDown, Plus, X } from "lucide-react";
import { type DawFx, type DawTrack, type DelayDiv, type ReverbType, DELAY_DIVS, REVERB_TYPES, clamp, crushSteps, crushToneHz, cutoffHz, deessHz, deessMaxCutDb, delaySteps, gateFadeSec, gateThresholdDb, isAutomated, lowCutHz, PHASER_Q, PHASER_STAGES_HZ, phaserRateHz, phaserTrim, phaserWet, stepDurSec, tremDip, tremRateHz, widthSide, type ChopPatternId, type HalfLen, CHOP_PATTERNS, HALF_LENS, TOY_PEAK_DB, chopPatternOf, chopSmoothSec, halfWindowSec, tapeBumpDb, tapeToneHz, tapeWobbleCents, toyLowHz, toyPeakHz, toyTopHz } from "@/lib/daw";
import { driveShape, reverbSeconds } from "@/lib/dawEngine";
import { EQ_BANDS, EQ_RANGE_DB, biquadCoeffs, echoLevels, eqResponseDb, filterResponseDb, graphFreqs, hzToX, lowCutKnob, magnitudeDb, phaserResponseDb, xToHz } from "@/lib/dawEq";
import { STUDIO_LIBRARY, userPresetRef } from "@/lib/dawPresets";
import { FX_PRESETS } from "@/lib/dawSounds";
import { chopLevelAt, halfEdges, halfLagAt } from "@/lib/dawTime";
import { Sheet } from "./DawDialogs";
import { HearBar } from "./DawHear";
import { PresetBrowser } from "./DawShare";
import { Knob, Seg, Switch } from "./Knob";
import { type Studio, useFrame } from "./dawUi";

export type FxModuleId = "gate" | "eq" | "deess" | "comp" | "drive" | "filter" | "lofi" | "toy" | "cassette" | "phaser" | "tremolo" | "chorus" | "width" | "halfspeed" | "chop" | "delay" | "reverb";

interface FxModule {
  id: FxModuleId;
  name: string;
  /** what its tile says, where the name is too long for one */
  short?: string;
  /** one line for the list of effects to add */
  what: string;
  /** the effect's switch */
  on: (fx: DawFx) => boolean;
  /** switched on and set to do something */
  active: (fx: DawFx) => boolean;
  toggle: (on: boolean) => Partial<DawFx>;
  /** taking it off the track: off, or back to doing nothing */
  remove: Partial<DawFx>;
}

const eqFlat = (fx: DawFx) => fx.lowCut < 0.01 && Math.abs(fx.eqLow) < 0.01 && Math.abs(fx.eqMid) < 0.01 && Math.abs(fx.eqHigh) < 0.01;
const filterOpen = (fx: DawFx) => fx.cutoff > 0.995 && fx.reso < 0.01;

/** The rack, in the order the sound runs through it. */
export const FX_MODULES: FxModule[] = [
  { id: "gate", name: "Noise remover", short: "De-noise", what: "Closes the channel between phrases, so room noise and headphone bleed drop away.", on: (fx) => fx.gateOn, active: (fx) => fx.gateOn, toggle: (on) => ({ gateOn: on }), remove: { gateOn: false } },
  { id: "eq", name: "EQ", what: "Low cut and three bands to shape the tone.", on: (fx) => fx.eqOn, active: (fx) => fx.eqOn && !eqFlat(fx), toggle: (on) => ({ eqOn: on }), remove: { eqOn: true, lowCut: 0, eqLow: 0, eqMid: 0, eqHigh: 0 } },
  { id: "deess", name: "De-esser", what: "Turns harsh “s” and “t” sounds down while they last.", on: (fx) => fx.deessOn, active: (fx) => fx.deessOn, toggle: (on) => ({ deessOn: on }), remove: { deessOn: false } },
  { id: "comp", name: "Compressor", what: "Evens out loud and quiet so every word sits at the same level.", on: (fx) => fx.compOn, active: (fx) => fx.compOn, toggle: (on) => ({ compOn: on }), remove: { compOn: false } },
  { id: "drive", name: "Drive", what: "Warmth at low settings, grit and a blown-out edge at high ones.", on: (fx) => fx.driveOn, active: (fx) => fx.driveOn, toggle: (on) => ({ driveOn: on }), remove: { driveOn: false } },
  { id: "filter", name: "Filter", what: "Rolls the top end off, with a resonant edge if you want one.", on: (fx) => fx.filterOn, active: (fx) => fx.filterOn && !filterOpen(fx), toggle: (on) => ({ filterOn: on }), remove: { filterOn: true, cutoff: 1, reso: 0 } },
  { id: "lofi", name: "Lo-fi", what: "Fewer steps of loudness and a darker top, like an old sampler.", on: (fx) => fx.crushOn, active: (fx) => fx.crushOn, toggle: (on) => ({ crushOn: on }), remove: { crushOn: false } },
  { id: "toy", name: "Toy", what: "The sound through the small plastic speaker of an old toy.", on: (fx) => fx.toyOn, active: (fx) => fx.toyOn, toggle: (on) => ({ toyOn: on }), remove: { toyOn: false } },
  { id: "cassette", name: "Cassette", what: "A worn tape: darker, rounder, drifting in pitch, with hiss.", on: (fx) => fx.tapeOn, active: (fx) => fx.tapeOn, toggle: (on) => ({ tapeOn: on }), remove: { tapeOn: false } },
  { id: "phaser", name: "Phaser", what: "Notches that sweep slowly through the sound.", on: (fx) => fx.phaserOn, active: (fx) => fx.phaserOn, toggle: (on) => ({ phaserOn: on }), remove: { phaserOn: false } },
  { id: "tremolo", name: "Tremolo", what: "The level pulses, from a shimmer to a stutter.", on: (fx) => fx.tremOn, active: (fx) => fx.tremOn, toggle: (on) => ({ tremOn: on }), remove: { tremOn: false } },
  { id: "chorus", name: "Chorus", what: "Doubles the sound and spreads it wide.", on: (fx) => fx.chorusOn, active: (fx) => fx.chorusOn, toggle: (on) => ({ chorusOn: on }), remove: { chorusOn: false } },
  { id: "width", name: "Width", what: "Spreads a sound across the speakers; in mono it is unchanged.", on: (fx) => fx.widthOn, active: (fx) => fx.widthOn, toggle: (on) => ({ widthOn: on }), remove: { widthOn: false } },
  { id: "halfspeed", name: "Half Speed", what: "Plays the track at half speed, an octave down, in time with the song.", on: (fx) => fx.halfOn, active: (fx) => fx.halfOn, toggle: (on) => ({ halfOn: on }), remove: { halfOn: false } },
  { id: "chop", name: "Chop", what: "Cuts the level to a rhythm: gates, stutters and a pumping swell.", on: (fx) => fx.chopOn, active: (fx) => fx.chopOn, toggle: (on) => ({ chopOn: on }), remove: { chopOn: false } },
  { id: "delay", name: "Delay", what: "Echoes in time with the song.", on: (fx) => fx.delayOn, active: (fx) => fx.delayOn, toggle: (on) => ({ delayOn: on }), remove: { delayOn: false } },
  { id: "reverb", name: "Reverb", what: "Puts the sound in a room, on a plate or in a hall.", on: (fx) => fx.reverbOn, active: (fx) => fx.reverbOn, toggle: (on) => ({ reverbOn: on }), remove: { reverbOn: false } },
];

const MODULE = Object.fromEntries(FX_MODULES.map((m) => [m.id, m])) as Record<FxModuleId, FxModule>;

/** The effects that are on a track and doing something, in rack order. */
export function activeModules(track: DawTrack): FxModuleId[] {
  return FX_MODULES.filter((m) => m.active(track.fx) || (m.id === "filter" && track.fx.filterOn && isAutomated(track, "cutoff"))).map((m) => m.id);
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
const eqDb = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v * EQ_RANGE_DB).toFixed(1)} dB`;
const hzText = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)} kHz` : `${Math.round(v)} Hz`);

// ---------------------------------------------------------------------------
// Pictures. Each returns points in a 0..1 box (x right, y up); the same function draws the tile and the editor.

type Pt = [number, number];

const TILE_FREQS = graphFreqs(28);
const EDIT_FREQS = graphFreqs(120);

function eqPoints(fx: DawFx, freqs: readonly number[], range: number): Pt[] {
  return eqResponseDb(fx, freqs).map((db, i) => [i / (freqs.length - 1), 0.5 + clamp(db, -range, range) / (2 * range)]);
}

function filterPoints(fx: DawFx, freqs: readonly number[]): Pt[] {
  // −30 dB at the bottom, +15 dB at the top: room for the resonance peak
  return filterResponseDb(fx, freqs).map((db, i) => [i / (freqs.length - 1), clamp((db + 30) / 45, 0, 1)]);
}

/** Compressor: level in against level out, both from −48 dB to 0. */
function compPoints(fx: DawFx): Pt[] {
  const threshold = -10 - fx.compAmt * 28;
  const ratio = 2 + fx.compAmt * 8;
  const knee = 12;
  const out = (db: number) => {
    const over = db - threshold;
    if (over <= -knee / 2) return db;
    if (over >= knee / 2) return threshold + over / ratio;
    const t = over + knee / 2;
    return db + ((1 / ratio - 1) * t * t) / (2 * knee);
  };
  return Array.from({ length: 25 }, (_, i) => {
    const db = -48 + i * 2;
    return [i / 24, clamp((out(db) + 48) / 48, 0, 1)] as Pt;
  });
}

function drivePoints(fx: DawFx): Pt[] {
  return Array.from({ length: 33 }, (_, i) => {
    const x = (i / 32) * 2 - 1;
    return [i / 32, 0.5 + driveShape(fx.driveAmt, x) / 2] as Pt;
  });
}

/** Noise remover: level in (−78 dB .. −18 dB) against how open the channel is. */
function gatePoints(fx: DawFx): Pt[] {
  const t = (gateThresholdDb(fx.gateAmt) + 78) / 60;
  return [
    [0, 0.08],
    [clamp(t - 0.04, 0, 1), 0.08],
    [clamp(t + 0.04, 0, 1), 0.92],
    [1, 0.92],
  ];
}

/** De-esser: the most it takes off, and where. */
function deessPoints(fx: DawFx, freqs: readonly number[]): Pt[] {
  const c = biquadCoeffs("highshelf", deessHz(fx.deessTone) * 0.85, 48000, 0.707, -deessMaxCutDb(fx.deessAmt));
  return freqs.map((hz, i) => [i / (freqs.length - 1), 0.82 + magnitudeDb(c, hz, 48000) / 22]);
}

function chorusPoints(fx: DawFx, phase: number): Pt[] {
  const depth = 0.1 + fx.chorusAmt * 0.3;
  return Array.from({ length: 33 }, (_, i) => [i / 32, 0.5 + Math.sin((i / 32) * Math.PI * 4 + phase) * depth] as Pt);
}

/** Lo-fi: level in against level out. The staircase is the one the engine plays; past 64 steps it reads as a line. */
function crushPoints(fx: DawFx): Pt[] {
  const half = crushSteps(fx.crushAmt) / 2;
  if (half > 32) return [[0, 0], [1, 1]];
  const pts: Pt[] = [];
  for (let k = -Math.ceil(half); k <= Math.ceil(half); k++) {
    // the engine rounds to the nearest step: level k is held from half a step below it to half a step above
    const y = clamp(0.5 + k / half / 2, 0, 1);
    pts.push([clamp(0.5 + (k - 0.5) / half / 2, 0, 1), y], [clamp(0.5 + (k + 0.5) / half / 2, 0, 1), y]);
  }
  return pts;
}

/** Phaser: the level at each frequency with the sweep at its middle (+6 dB at the top of the picture, −30 dB at the bottom; it never goes above 0). */
function phaserPoints(fx: DawFx, freqs: readonly number[]): Pt[] {
  const wet = phaserWet(fx.phaserAmt);
  const trim = phaserTrim(fx.phaserAmt);
  return freqs.map((hz, i) => [i / (freqs.length - 1), clamp((phaserResponseDb(hz, wet, trim, PHASER_STAGES_HZ, PHASER_Q) + 30) / 36, 0, 1)] as Pt);
}

/** Tremolo: the level over a little time. Full level is the top of each pulse; the dip is its depth. */
function tremPoints(fx: DawFx): Pt[] {
  const dip = tremDip(fx.tremAmt);
  const pulses = 1.5 + fx.tremRate * 4.5;
  return Array.from({ length: 65 }, (_, i) => [i / 64, 0.06 + 0.88 * (1 - dip / 2 + (dip / 2) * Math.cos((i / 64) * Math.PI * 2 * pulses))] as Pt);
}

/** Width: one wave as the left speaker and the right speaker get it. The late copy is added to one and taken from the other. */
function widthPoints(fx: DawFx, side: 1 | -1): Pt[] {
  const wide = widthSide(fx.widthAmt);
  return Array.from({ length: 49 }, (_, i) => {
    const a = (i / 48) * Math.PI * 3;
    return [i / 48, 0.5 + 0.2 * (Math.sin(a) + side * wide * Math.sin(a - 1.4))] as Pt;
  });
}

/** Toy: what the little speaker lets through (+12 dB at the top of the picture, −30 dB at the bottom). */
function toyPoints(fx: DawFx, freqs: readonly number[]): Pt[] {
  const low = biquadCoeffs("highpass", toyLowHz(fx.toyTone), 48000, 0.707);
  const peak = biquadCoeffs("peaking", toyPeakHz(fx.toyTone), 48000, 1.6, TOY_PEAK_DB);
  const top = biquadCoeffs("lowpass", toyTopHz(fx.toyTone), 48000, 1.1);
  return freqs.map((hz, i) => [i / (freqs.length - 1), clamp((magnitudeDb(low, hz, 48000) + magnitudeDb(peak, hz, 48000) + magnitudeDb(top, hz, 48000) + 30) / 42, 0, 1)] as Pt);
}

/** Cassette: the tape's tone: the lift in the lows and where the top end goes (+6 dB at the top of the picture, −30 dB at the bottom). */
function tapePoints(fx: DawFx, freqs: readonly number[]): Pt[] {
  const bump = biquadCoeffs("lowshelf", 100, 48000, 0.707, tapeBumpDb(fx.tapeAge));
  const tone = biquadCoeffs("lowpass", tapeToneHz(fx.tapeAge), 48000, 0.5);
  return freqs.map((hz, i) => [i / (freqs.length - 1), clamp((magnitudeDb(bump, hz, 48000) + magnitudeDb(tone, hz, 48000) + 30) / 36, 0, 1)] as Pt);
}

/** Half Speed: across, time; up, how far into the song the sound being heard is. Two stretches are drawn. */
function halfPoints(fx: DawFx, bpm: number, beatsPerBar: number): Pt[] {
  const { fly } = halfEdges(halfWindowSec(fx.halfLen, bpm, beatsPerBar));
  const pts: Pt[] = [];
  for (let w = 0; w < 2; w++) {
    // heard = now − lag: the first half of the stretch, spread over all of it
    pts.push([w / 2, w / 2], [(w + 1 - fly) / 2, w / 2 + (1 - fly - halfLagAt(1 - fly, fly) / 2) / 2]);
  }
  return pts;
}

/** Chop: the level across one row of the pattern, as it is played. */
function chopPoints(fx: DawFx, bpm: number): Pt[] {
  const pattern = chopPatternOf(fx.chopPattern);
  const edge = clamp(chopSmoothSec(fx.chopSmooth) / (pattern.beats * (60 / Math.max(1, bpm))), 0.0015, 0.25);
  const floor = 1 - clamp(fx.chopDepth, 0, 1);
  return Array.from({ length: 193 }, (_, i) => [i / 192, 0.06 + 0.88 * (floor + (1 - floor) * chopLevelAt(pattern, i / 192, edge))] as Pt);
}

/** Reverb: how the tail fades over three seconds. */
function reverbPoints(fx: DawFx): Pt[] {
  const rt = reverbSeconds(fx.reverbType);
  return Array.from({ length: 33 }, (_, i) => {
    const sec = (i / 32) * 3;
    // 60 dB down after `rt` seconds
    return [i / 32, 0.04 + clamp(fx.reverbAmt, 0, 1) * 0.9 * Math.pow(10, (-3 * sec) / rt)] as Pt;
  });
}

function pathOf(points: readonly Pt[], w: number, h: number, pad = 0): string {
  return points.map(([x, y], i) => `${i ? "L" : "M"}${(pad + x * (w - 2 * pad)).toFixed(1)} ${(h - pad - y * (h - 2 * pad)).toFixed(1)}`).join("");
}

function Bars({ levels, w, h }: { levels: readonly number[]; w: number; h: number }) {
  const slot = w / 9;
  return (
    <>
      <rect x={slot * 0.25} y={h * 0.08} width={slot * 0.5} height={h * 0.84} rx={1} className="dw-pic-dry" />
      {levels.map((v, i) => (
        <rect key={i} x={slot * (i + 1.25)} y={h * (0.92 - v * 0.84)} width={slot * 0.5} height={Math.max(1, h * v * 0.84)} rx={1} className="dw-pic-fill" />
      ))}
    </>
  );
}

/** The small picture on a tile, and the plain picture in an editor that has no graph of its own. */
function Picture({ id, fx, w, h, big, bpm = 120, beatsPerBar = 4 }: { id: FxModuleId; fx: DawFx; w: number; h: number; big?: boolean; /** the song's tempo and bar, for the two effects that keep time */ bpm?: number; beatsPerBar?: number }) {
  const freqs = big ? EDIT_FREQS : TILE_FREQS;
  const pad = big ? 6 : 2;
  let body: React.ReactNode;
  if (id === "eq") body = <path d={pathOf(eqPoints(fx, freqs, 15), w, h, pad)} className="dw-pic-line" />;
  else if (id === "filter") body = <path d={pathOf(filterPoints(fx, freqs), w, h, pad)} className="dw-pic-line" />;
  else if (id === "comp")
    body = (
      <>
        <path d={`M${pad} ${h - pad}L${w - pad} ${pad}`} className="dw-pic-ref" />
        <path d={pathOf(compPoints(fx), w, h, pad)} className="dw-pic-line" />
      </>
    );
  else if (id === "drive")
    body = (
      <>
        <path d={`M${pad} ${h - pad}L${w - pad} ${pad}`} className="dw-pic-ref" />
        <path d={pathOf(drivePoints(fx), w, h, pad)} className="dw-pic-line" />
      </>
    );
  else if (id === "gate") body = <path d={pathOf(gatePoints(fx), w, h, pad)} className="dw-pic-line" />;
  else if (id === "deess")
    body = (
      <>
        <path d={`M${pad} ${(h - pad - 0.82 * (h - 2 * pad)).toFixed(1)}L${w - pad} ${(h - pad - 0.82 * (h - 2 * pad)).toFixed(1)}`} className="dw-pic-ref" />
        <path d={pathOf(deessPoints(fx, freqs), w, h, pad)} className="dw-pic-line" />
      </>
    );
  else if (id === "chorus")
    body = (
      <>
        <path d={pathOf(chorusPoints(fx, 0), w, h, pad)} className="dw-pic-line" />
        <path d={pathOf(chorusPoints(fx, 0.9 + fx.chorusAmt), w, h, pad)} className="dw-pic-line dw-pic-second" />
      </>
    );
  else if (id === "lofi")
    body = (
      <>
        <path d={`M${pad} ${h - pad}L${w - pad} ${pad}`} className="dw-pic-ref" />
        <path d={pathOf(crushPoints(fx), w, h, pad)} className="dw-pic-line" />
      </>
    );
  else if (id === "toy") body = <path d={pathOf(toyPoints(fx, freqs), w, h, pad)} className="dw-pic-line" />;
  else if (id === "cassette") body = <path d={pathOf(tapePoints(fx, freqs), w, h, pad)} className="dw-pic-line" />;
  else if (id === "halfspeed") {
    const pts = halfPoints(fx, bpm, beatsPerBar);
    body = (
      <>
        <path d={`M${pad} ${h - pad}L${w - pad} ${pad}`} className="dw-pic-ref" />
        <path d={pathOf(pts.slice(0, 2), w, h, pad)} className="dw-pic-line" />
        <path d={pathOf(pts.slice(2), w, h, pad)} className="dw-pic-line" />
      </>
    );
  } else if (id === "chop") body = <path d={pathOf(chopPoints(fx, bpm), w, h, pad)} className="dw-pic-line" />;
  else if (id === "phaser") body = <path d={pathOf(phaserPoints(fx, freqs), w, h, pad)} className="dw-pic-line" />;
  else if (id === "tremolo") body = <path d={pathOf(tremPoints(fx), w, h, pad)} className="dw-pic-line" />;
  else if (id === "width")
    body = (
      <>
        <path d={pathOf(widthPoints(fx, 1), w, h, pad)} className="dw-pic-line" />
        <path d={pathOf(widthPoints(fx, -1), w, h, pad)} className="dw-pic-line dw-pic-second" />
      </>
    );
  else if (id === "delay") body = <Bars levels={echoLevels(fx.delayAmt, fx.delayFb)} w={w} h={h} />;
  else body = <path d={`${pathOf(reverbPoints(fx), w, h, pad)}L${w - pad} ${h - pad}L${pad} ${h - pad}Z`} className="dw-pic-area" />;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={big ? "100%" : w} height={big ? undefined : h} className={`dw-pic${big ? " dw-pic-big" : ""}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      {body}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// The EQ graph: the curve the engine plays, with a point to drag for each band and one for the low cut.

const GW = 320;
const GH = 150;
const G_TOP = 12;
const G_BOTTOM = 24;
const G_PLOT = GH - G_TOP - G_BOTTOM;
const G_RANGE = 15; // dB shown either side of 0; the bands reach ±12

const gy = (db: number) => G_TOP + (1 - (clamp(db, -G_RANGE, G_RANGE) + G_RANGE) / (2 * G_RANGE)) * G_PLOT;
const gx = (hz: number) => hzToX(hz) * GW;

type BandKey = "eqLow" | "eqMid" | "eqHigh";
const BANDS: { key: BandKey; hz: number; label: string }[] = [
  { key: "eqLow", hz: EQ_BANDS.low.hz, label: "Low" },
  { key: "eqMid", hz: EQ_BANDS.mid.hz, label: "Mid" },
  { key: "eqHigh", hz: EQ_BANDS.high.hz, label: "High" },
];

function EqGraph({ fx, set }: { fx: DawFx; set: (patch: Partial<DawFx>, key: string) => void }) {
  const svg = useRef<SVGSVGElement | null>(null);
  const drag = useRef<BandKey | "lowCut" | null>(null);
  const lastTap = useRef<{ which: string; at: number }>({ which: "", at: 0 });
  const resp = useMemo(() => eqResponseDb(fx, EDIT_FREQS), [fx]);
  const line = resp.map((db, i) => `${i ? "L" : "M"}${((i / (EDIT_FREQS.length - 1)) * GW).toFixed(1)} ${gy(db).toFixed(1)}`).join("");
  const area = `${line}L${GW} ${gy(0)}L0 ${gy(0)}Z`;
  const cutHz = fx.lowCut < 0.01 ? 20 : lowCutHz(fx.lowCut);

  const at = (e: React.PointerEvent) => {
    const r = svg.current?.getBoundingClientRect();
    if (!r || !r.width || !r.height) return null;
    return { x: ((e.clientX - r.left) / r.width) * GW, y: ((e.clientY - r.top) / r.height) * GH };
  };
  const move = (e: React.PointerEvent) => {
    const which = drag.current;
    const p = at(e);
    if (!which || !p) return;
    if (which === "lowCut") {
      const hz = xToHz(p.x / GW);
      set({ lowCut: hz < 24 ? 0 : lowCutKnob(Math.min(hz, 500)), eqOn: true }, "lc");
    } else {
      const db = clamp((1 - (p.y - G_TOP) / G_PLOT) * 2 * G_RANGE - G_RANGE, -EQ_RANGE_DB, EQ_RANGE_DB);
      // a point let go next to the middle line snaps onto it
      set({ [which]: Math.abs(db) < 0.4 ? 0 : db / EQ_RANGE_DB, eqOn: true } as Partial<DawFx>, which);
    }
  };
  const start = (which: BandKey | "lowCut") => (e: React.PointerEvent) => {
    e.preventDefault();
    // a second tap on the same point puts it back: on the line, or the low cut off (as a double tap resets a knob)
    const again = lastTap.current.which === which && e.timeStamp - lastTap.current.at < 320;
    lastTap.current = again ? { which: "", at: 0 } : { which, at: e.timeStamp };
    if (again) {
      drag.current = null;
      set((which === "lowCut" ? { lowCut: 0 } : { [which]: 0 }) as Partial<DawFx>, which === "lowCut" ? "lc" : which);
      return;
    }
    drag.current = which;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };
  const end = () => {
    drag.current = null;
  };
  const nudge = (which: BandKey) => (e: React.KeyboardEvent) => {
    const step = (e.shiftKey ? 2 : 0.5) / EQ_RANGE_DB;
    const dir = e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -1 : 0;
    if (!dir && e.key !== "Home") return;
    e.preventDefault();
    set({ [which]: e.key === "Home" ? 0 : clamp(fx[which] + dir * step, -1, 1), eqOn: true } as Partial<DawFx>, which);
  };
  const nudgeCut = (e: React.KeyboardEvent) => {
    const dir = e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -1 : 0;
    if (!dir && e.key !== "Home") return;
    e.preventDefault();
    set({ lowCut: e.key === "Home" ? 0 : clamp(fx.lowCut + dir * (e.shiftKey ? 0.1 : 0.02), 0, 1), eqOn: true }, "lc");
  };

  return (
    <svg ref={svg} viewBox={`0 0 ${GW} ${GH}`} className={`dw-eq${fx.eqOn ? "" : " is-off"}`} role="group" aria-label="EQ curve. Drag a point up or down to raise or lower that part of the sound.">
      {[EQ_RANGE_DB, 0, -EQ_RANGE_DB].map((db) => (
        <g key={db}>
          <line x1={0} x2={GW} y1={gy(db)} y2={gy(db)} className={db === 0 ? "dw-eq-zero" : "dw-eq-grid"} />
          <text x={4} y={gy(db) - 3} className="dw-eq-text">
            {db > 0 ? `+${db}` : db < 0 ? `−${-db}` : "0"} dB
          </text>
        </g>
      ))}
      {[100, 1000, 10000].map((hz) => (
        <g key={hz}>
          <line x1={gx(hz)} x2={gx(hz)} y1={G_TOP} y2={G_TOP + G_PLOT} className="dw-eq-grid" />
          <text x={gx(hz)} y={GH - 7} textAnchor="middle" className="dw-eq-text">
            {hzText(hz)}
          </text>
        </g>
      ))}
      <path d={area} className="dw-eq-area" />
      <path d={line} className="dw-eq-line" />
      <g
        role="slider"
        tabIndex={0}
        aria-label="Low cut"
        aria-valuemin={0}
        aria-valuemax={500}
        aria-valuenow={fx.lowCut < 0.01 ? 0 : cutHz}
        aria-valuetext={fx.lowCut < 0.01 ? "Off" : hzText(cutHz)}
        className="dw-eq-handle dw-eq-cut"
        onPointerDown={start("lowCut")}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onKeyDown={nudgeCut}
        data-eq-handle="lowCut"
      >
        {/* 40 wide in the picture's own units: on the narrowest phone the picture is drawn at about 0.85, and a finger still gets 34 */}
        <rect x={gx(cutHz) - 20} y={G_TOP + G_PLOT - 22} width={40} height={34} className="dw-eq-hit" />
        <path d={`M${gx(cutHz)} ${G_TOP + G_PLOT - 9}l7 9h-14z`} className="dw-eq-cutmark" />
      </g>
      {BANDS.map((b) => (
        <g
          key={b.key}
          role="slider"
          tabIndex={0}
          aria-label={`${b.label}, around ${hzText(b.hz)}`}
          aria-valuemin={-EQ_RANGE_DB}
          aria-valuemax={EQ_RANGE_DB}
          aria-valuenow={Math.round(fx[b.key] * EQ_RANGE_DB * 10) / 10}
          aria-valuetext={eqDb(fx[b.key])}
          className="dw-eq-handle"
          onPointerDown={start(b.key)}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onKeyDown={nudge(b.key)}
          data-eq-handle={b.key}
        >
          <circle cx={gx(b.hz)} cy={gy(fx[b.key] * EQ_RANGE_DB)} r={18} className="dw-eq-hit" />
          <circle cx={gx(b.hz)} cy={gy(fx[b.key] * EQ_RANGE_DB)} r={6.5} className="dw-eq-dot" />
        </g>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// A meter for the dynamics effects: how far the track is being turned down right now.

function DownMeter({ read, max, idle }: { read: () => number; max: number; idle: string }) {
  const fill = useRef<HTMLSpanElement | null>(null);
  const num = useRef<HTMLSpanElement | null>(null);
  const shown = useRef(-1);
  const level = useRef(0);
  useFrame(() => {
    const now = Math.max(0, read());
    // rises at once, falls back gently, like a hardware gain-reduction meter
    level.current = now > level.current ? now : level.current + (now - level.current) * 0.18;
    const v = level.current < 0.05 ? 0 : level.current;
    if (fill.current) fill.current.style.clipPath = `inset(0 0 0 ${(100 - clamp(v / max, 0, 1) * 100).toFixed(1)}%)`;
    const text = Math.round(v * 10);
    if (num.current && text !== shown.current) {
      shown.current = text;
      num.current.textContent = v <= 0 ? "0.0" : `−${v.toFixed(1)}`;
    }
  });
  return (
    <div className="dw-down" role="img" aria-label={idle}>
      <span className="dw-down-bar">
        <span className="dw-down-fill" ref={fill} />
      </span>
      <span className="dw-down-read">
        <span ref={num}>0.0</span> dB
      </span>
      <span className="dw-down-note">{idle}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The panel

function presetLabel(fx: DawFx, mine: readonly { id: string; name: string }[], clean: boolean): string {
  if (!fx.preset) return clean ? "No effects" : "Custom";
  const builtin = FX_PRESETS.find((p) => p.id === fx.preset);
  if (builtin) return builtin.name;
  const own = mine.find((p) => userPresetRef(p.id) === fx.preset) ?? STUDIO_LIBRARY.find((p) => userPresetRef(p.id) === fx.preset);
  return own ? own.name : "Shared preset";
}

export function FxChainPanel({ studio, track }: { studio: Studio; track: DawTrack }) {
  const fx = track.fx;
  const active = activeModules(track);
  // Effects brought onto the track here stay in the row while it is open, also switched off or not yet set to anything.
  const [kept, setKept] = useState<FxModuleId[]>([]);
  const [sel, setSel] = useState<FxModuleId | null>(active[0] ?? null);
  const [adding, setAdding] = useState(false);
  // Compare lives in the engine (it is for listening, not part of the song); pressing it asks for a redraw
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const rackOff = studio.engine.isRackOff(track.id);
  const [presets, setPresets] = useState(false);
  const shown = FX_MODULES.filter((m) => active.includes(m.id) || kept.includes(m.id)).map((m) => m.id);
  const current = sel && shown.includes(sel) ? sel : (shown[0] ?? null);
  const free = FX_MODULES.filter((m) => !shown.includes(m.id));

  // A preset replaces the whole rack: the row starts again from what the preset uses.
  const lastPreset = useRef(fx.preset);
  useEffect(() => {
    if (fx.preset && fx.preset !== lastPreset.current) {
      setKept([]);
      setAdding(false);
    }
    lastPreset.current = fx.preset;
  }, [fx.preset]);

  // any hand tweak detaches the rack from its preset name
  const set = (patch: Partial<DawFx>, key: string) => studio.updateTrack(track.id, (t) => ({ ...t, fx: { ...t.fx, ...patch, preset: "" } }), `fx-${track.id}-${key}`);
  const flip = (patch: Partial<DawFx>) => studio.updateTrack(track.id, (t) => ({ ...t, fx: { ...t.fx, ...patch, preset: "" } }));

  const add = (id: FxModuleId) => {
    setKept((k) => (k.includes(id) ? k : [...k, id]));
    setSel(id);
    setAdding(false);
    if (!MODULE[id].on(fx)) flip(MODULE[id].toggle(true));
  };
  const remove = (id: FxModuleId) => {
    const i = shown.indexOf(id);
    setKept((k) => k.filter((x) => x !== id));
    setSel(shown[i + 1] ?? shown[i - 1] ?? null);
    flip(MODULE[id].remove);
  };
  const toggle = (id: FxModuleId, on: boolean) => {
    setKept((k) => (k.includes(id) ? k : [...k, id]));
    flip(MODULE[id].toggle(on));
  };

  const clean = active.length === 0 && !fx.tuneOn;
  const label = presetLabel(fx, studio.presets.mine, clean);
  const mod = current ? MODULE[current] : null;

  return (
    <div className={`dw-chain${rackOff ? " is-compare" : ""}`} style={{ ["--c" as string]: track.color }}>
      {track.kind === "audio" ? <HearBar studio={studio} track={track} /> : null}
      <div className="dw-chain-bar">
        <button type="button" className="dw-chain-preset" onClick={() => setPresets(true)} aria-haspopup="dialog" aria-label={`Presets. This track: ${label}`} data-fx-presets="">
          <span className="dw-chain-preset-k">Preset</span>
          <span className="dw-chain-preset-v">{label}</span>
          <ChevronDown size={15} />
        </button>
        <span className="dw-chain-count" data-fx-count="">
          {rackOff ? "Effects off" : active.length === 0 ? "No effects on" : active.length === 1 ? "1 effect on" : `${active.length} effects on`}
        </span>
        <button
          type="button"
          className={`dw-chain-cmp${rackOff ? " is-on" : ""}`}
          aria-pressed={rackOff}
          disabled={active.length === 0 && !rackOff}
          title={rackOff ? "You are hearing the track without its effects. Press again to bring them back." : "Hear the track without its effects. It is for listening only: the song and its export keep them."}
          onClick={() => {
            studio.engine.setRackOff(track.id, !rackOff);
            redraw();
          }}
          data-fx-compare="">
          Compare
        </button>
      </div>

      <div className="dw-chain-row" role="tablist" aria-label={`Effects on ${track.name}, in the order the sound runs through them`}>
        {shown.map((id) => {
          const m = MODULE[id];
          const on = m.on(fx);
          return (
            <button key={id} type="button" role="tab" aria-selected={current === id && !adding} className={`dw-tile${current === id && !adding ? " is-sel" : ""}${on ? "" : " is-off"}`}
              onClick={() => {
                setSel(id);
                setAdding(false);
              }}
              aria-label={m.short ? m.name : undefined}
              data-fx-tile={id} data-fx-on={on ? "1" : "0"}>
              <Picture id={id} fx={fx} w={44} h={26} bpm={studio.project.bpm} beatsPerBar={studio.project.beatsPerBar} />
              <span className="dw-tile-name">{m.short ?? m.name}</span>
            </button>
          );
        })}
        {free.length > 0 ? (
          <button type="button" className={`dw-tile dw-tile-add${adding ? " is-sel" : ""}`} aria-expanded={adding} aria-label="Add an effect" onClick={() => setAdding((a) => !a)} data-fx-add="">
            <Plus size={20} />
            <span className="dw-tile-name">Add</span>
          </button>
        ) : null}
      </div>

      {adding ? (
        <div className="dw-chain-add" role="menu" aria-label="Effects to add">
          {free.map((m) => (
            <button key={m.id} type="button" role="menuitem" className="dw-pick" onClick={() => add(m.id)} data-fx-option={m.id}>
              <strong>{m.name}</strong>
              <span>{m.what}</span>
            </button>
          ))}
        </div>
      ) : mod && current ? (
        // keyed by the effect, so tapping another tile brings a new editor in (it arrives from below) instead of silently swapping the knobs
        <section key={current} className={`dw-fxed${mod.on(fx) ? "" : " is-off"}`} aria-label={mod.name} data-fx-editor={current}>
          <header className="dw-fxed-head">
            <Switch on={mod.on(fx)} onChange={(on) => toggle(current, on)} label={`${mod.name} on`} />
            <h3 className="dw-fxed-title">{mod.name}</h3>
            <span className="dw-fxed-pos">
              {shown.indexOf(current) + 1} of {shown.length}
            </span>
            <button type="button" className="dw-ibtn dw-ibtn-sm" onClick={() => remove(current)} aria-label={`Take ${mod.name} off this track`} title="Take off this track">
              <X size={16} />
            </button>
          </header>
          <Editor id={current} studio={studio} track={track} set={set} flip={flip} />
        </section>
      ) : (
        <div className="dw-chain-empty">
          <p className="dw-empty-title">A clean, dry channel</p>
          <p className="dw-dim">Add an effect, or start from a preset: a whole chain under one name.</p>
          <div className="dw-chain-empty-go">
            <button type="button" className="dw-btn dw-btn-primary" onClick={() => setAdding(true)}>
              <Plus size={16} /> Add an effect
            </button>
            <button type="button" className="dw-btn" onClick={() => setPresets(true)}>
              Browse presets
            </button>
          </div>
        </div>
      )}

      {presets ? (
        <Sheet title={`Presets for ${track.name}`} onClose={() => setPresets(false)}>
          {track.kind === "audio" ? <HearBar studio={studio} track={track} /> : null}
          <PresetBrowser studio={studio} track={track} clean={clean} />
        </Sheet>
      ) : null}
    </div>
  );
}

function Editor({ id, studio, track, set, flip }: { id: FxModuleId; studio: Studio; track: DawTrack; set: (patch: Partial<DawFx>, key: string) => void; flip: (patch: Partial<DawFx>) => void }) {
  const fx = track.fx;
  const { engine } = studio;
  const laneCut = isAutomated(track, "cutoff");
  const laneDelay = isAutomated(track, "delay");
  const laneReverb = isAutomated(track, "reverb");

  if (id === "eq") {
    const off = !fx.eqOn;
    return (
      <>
        <EqGraph fx={fx} set={set} />
        <div className="dw-fxed-knobs">
          <Knob label="Low cut" value={fx.lowCut} reset={0} disabled={off} onChange={(v) => set({ lowCut: v }, "lc")} format={(v) => (v < 0.01 ? "Off" : hzText(lowCutHz(v)))} />
          <Knob label="Low" value={fx.eqLow} min={-1} max={1} reset={0} bipolar disabled={off} onChange={(v) => set({ eqLow: v }, "el")} format={eqDb} />
          <Knob label="Mid" value={fx.eqMid} min={-1} max={1} reset={0} bipolar disabled={off} onChange={(v) => set({ eqMid: v }, "em")} format={eqDb} />
          <Knob label="High" value={fx.eqHigh} min={-1} max={1} reset={0} bipolar disabled={off} onChange={(v) => set({ eqHigh: v }, "eh")} format={eqDb} />
        </div>
      </>
    );
  }
  if (id === "gate") {
    const off = !fx.gateOn;
    return (
      <>
        <DownMeter read={() => engine.getDynamics(track.id).gate} max={36} idle="How far the channel is closed right now" />
        <div className="dw-fxed-knobs">
          <Knob label="Amount" value={fx.gateAmt} reset={0.4} disabled={off} onChange={(v) => set({ gateAmt: v }, "ga")} format={(v) => `−${Math.abs(Math.round(gateThresholdDb(v)))} dB`} />
          <Knob label="Fade" value={fx.gateFade} reset={0.35} disabled={off} onChange={(v) => set({ gateFade: v }, "gf")} format={(v) => `${Math.round(gateFadeSec(v) * 1000)} ms`} />
        </div>
        <p className="dw-fxed-note">Anything quieter than Amount is turned down; Fade is how gently the channel closes after a phrase. Raise Amount until the room goes quiet between lines, and stop before word endings get clipped.</p>
      </>
    );
  }
  if (id === "deess") {
    const off = !fx.deessOn;
    return (
      <>
        <DownMeter read={() => engine.getDynamics(track.id).deess} max={16} idle="How far the “s” sounds are turned down right now" />
        <div className="dw-fxed-knobs">
          <Knob label="Amount" value={fx.deessAmt} reset={0.5} disabled={off} onChange={(v) => set({ deessAmt: v }, "sa")} format={(v) => `up to −${deessMaxCutDb(v).toFixed(0)} dB`} />
          <Knob label="Tone" value={fx.deessTone} reset={0.5} disabled={off} onChange={(v) => set({ deessTone: v }, "st")} format={(v) => hzText(deessHz(v))} />
        </div>
        <p className="dw-fxed-note">Tone is where it listens: lower for a dull, lispy “sh”, higher for a thin, piercing “s”.</p>
      </>
    );
  }
  if (id === "comp") {
    const off = !fx.compOn;
    return (
      <>
        <DownMeter read={() => engine.getDynamics(track.id).comp} max={24} idle="How far the loud parts are turned down right now" />
        <div className="dw-fxed-split">
          <Picture id="comp" fx={fx} w={150} h={110} big />
          <div className="dw-fxed-knobs">
            <Knob label="Amount" value={fx.compAmt} size={64} reset={0.4} disabled={off} onChange={(v) => set({ compAmt: v }, "ca")} format={pct} />
          </div>
        </div>
      </>
    );
  }
  if (id === "drive") {
    const off = !fx.driveOn;
    return (
      <div className="dw-fxed-split">
        <Picture id="drive" fx={fx} w={150} h={110} big />
        <div className="dw-fxed-knobs">
          <Knob label="Amount" value={fx.driveAmt} size={64} reset={0.3} disabled={off} onChange={(v) => set({ driveAmt: v }, "da")} format={pct} />
        </div>
      </div>
    );
  }
  if (id === "filter") {
    const off = !fx.filterOn;
    return (
      <>
        <Picture id="filter" fx={fx} w={320} h={96} big />
        <div className="dw-fxed-knobs">
          <Knob label="Cutoff" value={fx.cutoff} reset={1} disabled={off || laneCut} onChange={(v) => set({ cutoff: v }, "fc")} format={(v) => (laneCut ? "Lane" : v > 0.995 ? "Open" : hzText(cutoffHz(v)))} />
          <Knob label="Resonance" value={fx.reso} reset={0} disabled={off} onChange={(v) => set({ reso: v }, "fr")} format={pct} />
        </div>
        {laneCut ? <p className="dw-fxed-note">The cutoff follows its automation lane on the timeline.</p> : null}
      </>
    );
  }
  if (id === "lofi") {
    const off = !fx.crushOn;
    return (
      <>
        <div className="dw-fxed-split">
          <Picture id="lofi" fx={fx} w={150} h={110} big />
          <div className="dw-fxed-knobs">
            <Knob label="Amount" value={fx.crushAmt} size={64} reset={0.45} disabled={off} onChange={(v) => set({ crushAmt: v }, "lo")} format={pct} />
          </div>
        </div>
        <p className="dw-fxed-note">
          {crushSteps(fx.crushAmt)} steps of loudness, top end rolled off at {hzText(crushToneHz(fx.crushAmt))}.
        </p>
      </>
    );
  }
  if (id === "toy") {
    const off = !fx.toyOn;
    return (
      <>
        <Picture id="toy" fx={fx} w={320} h={96} big />
        <div className="dw-fxed-knobs">
          <Knob label="Amount" value={fx.toyAmt} reset={0.7} disabled={off} onChange={(v) => set({ toyAmt: v }, "ty")} format={pct} />
          <Knob label="Size" value={fx.toyTone} reset={0.5} disabled={off} onChange={(v) => set({ toyTone: v }, "tt")} format={(v) => hzText(toyPeakHz(v))} />
        </div>
        <p className="dw-fxed-note">
          The speaker rings at {hzText(toyPeakHz(fx.toyTone))} and lets nothing through below {hzText(toyLowHz(fx.toyTone))} or above {hzText(toyTopHz(fx.toyTone))}. Turn Size up for a smaller toy.
        </p>
      </>
    );
  }
  if (id === "cassette") {
    const off = !fx.tapeOn;
    const cents = tapeWobbleCents(fx.tapeWobble);
    return (
      <>
        <Picture id="cassette" fx={fx} w={320} h={96} big />
        <div className="dw-fxed-knobs">
          <Knob label="Age" value={fx.tapeAge} size={64} reset={0.5} disabled={off} onChange={(v) => set({ tapeAge: v }, "tg")} format={pct} />
          <Knob label="Wobble" value={fx.tapeWobble} reset={0.4} disabled={off} onChange={(v) => set({ tapeWobble: v }, "tw")} format={pct} />
          <Knob label="Hiss" value={fx.tapeHiss} reset={0.35} disabled={off} onChange={(v) => set({ tapeHiss: v }, "th")} format={pct} />
        </div>
        <p className="dw-fxed-note">
          Age rounds off the loud peaks and takes the top end away above {hzText(tapeToneHz(fx.tapeAge))}. {fx.tapeWobble > 0.005 ? `The pitch drifts by up to ${cents < 10 ? cents.toFixed(1) : Math.round(cents)} cents.` : "The pitch holds still."} The hiss follows the sound, so a silent
          track stays silent.
        </p>
      </>
    );
  }
  if (id === "halfspeed") {
    const off = !fx.halfOn;
    const sec = halfWindowSec(fx.halfLen, studio.project.bpm, studio.project.beatsPerBar);
    return (
      <>
        <div className="dw-fxed-split">
          <Picture id="halfspeed" fx={fx} w={150} h={110} big bpm={studio.project.bpm} beatsPerBar={studio.project.beatsPerBar} />
          <div className="dw-fxed-knobs">
            <Knob label="Mix" value={fx.halfMix} size={64} reset={1} disabled={off} onChange={(v) => set({ halfMix: v }, "hm")} format={pct} />
            <label className="dw-field dw-fx-select">
              <span>Every</span>
              <select className="dw-input dw-input-sm" value={fx.halfLen} disabled={off} onChange={(e) => flip({ halfLen: e.target.value as HalfLen })} data-fx-half-len="">
                {HALF_LENS.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        <p className="dw-fxed-note">
          While the song plays, the first half of every {sec < 10 ? sec.toFixed(2) : sec.toFixed(1)} s is heard at half speed, an octave down, and then the next begins on the beat. Stopped, the track sounds as it is.
        </p>
      </>
    );
  }
  if (id === "chop") {
    const off = !fx.chopOn;
    const pattern = chopPatternOf(fx.chopPattern);
    return (
      <>
        <Picture id="chop" fx={fx} w={320} h={86} big bpm={studio.project.bpm} beatsPerBar={studio.project.beatsPerBar} />
        <div className="dw-chop-pats" role="radiogroup" aria-label="Rhythm">
          {CHOP_PATTERNS.map((c) => (
            <button key={c.id} type="button" role="radio" aria-checked={fx.chopPattern === c.id} className={`dw-chip${fx.chopPattern === c.id ? " is-on" : ""}`} disabled={off} onClick={() => flip({ chopPattern: c.id as ChopPatternId })} data-fx-chop={c.id}>
              {c.name}
            </button>
          ))}
        </div>
        <div className="dw-fxed-knobs">
          <Knob label="Depth" value={fx.chopDepth} reset={1} disabled={off} onChange={(v) => set({ chopDepth: v }, "cd")} format={pct} />
          <Knob label="Smooth" value={fx.chopSmooth} reset={0.3} disabled={off} onChange={(v) => set({ chopSmooth: v }, "cs")} format={(v) => `${chopSmoothSec(v) * 1000 < 10 ? (chopSmoothSec(v) * 1000).toFixed(1) : Math.round(chopSmoothSec(v) * 1000)} ms`} />
        </div>
        <p className="dw-fxed-note">{pattern.what} It keeps time with the song, so it runs while the song plays.</p>
      </>
    );
  }
  if (id === "phaser") {
    const off = !fx.phaserOn;
    return (
      <>
        <Picture id="phaser" fx={fx} w={320} h={96} big />
        <div className="dw-fxed-knobs">
          <Knob label="Depth" value={fx.phaserAmt} reset={0.5} disabled={off} onChange={(v) => set({ phaserAmt: v }, "pa")} format={pct} />
          <Knob label="Rate" value={fx.phaserRate} reset={0.35} disabled={off} onChange={(v) => set({ phaserRate: v }, "pr")} format={(v) => `${phaserRateHz(v) < 1 ? phaserRateHz(v).toFixed(2) : phaserRateHz(v).toFixed(1)} Hz`} />
        </div>
        <p className="dw-fxed-note">The dips travel up and down through the sound, once every {(1 / phaserRateHz(fx.phaserRate)).toFixed(1)} s. Nothing gets louder than it went in.</p>
      </>
    );
  }
  if (id === "tremolo") {
    const off = !fx.tremOn;
    return (
      <>
        <Picture id="tremolo" fx={fx} w={320} h={86} big />
        <div className="dw-fxed-knobs">
          <Knob label="Depth" value={fx.tremAmt} reset={0.5} disabled={off} onChange={(v) => set({ tremAmt: v }, "ta")} format={pct} />
          <Knob label="Rate" value={fx.tremRate} reset={0.45} disabled={off} onChange={(v) => set({ tremRate: v }, "tr")} format={(v) => `${tremRateHz(v).toFixed(1)} Hz`} />
        </div>
        <p className="dw-fxed-note">
          {tremRateHz(fx.tremRate).toFixed(1)} pulses a second, each dipping to {Math.round((1 - tremDip(fx.tremAmt)) * 100)}% of full level.
        </p>
      </>
    );
  }
  if (id === "width") {
    const off = !fx.widthOn;
    return (
      <>
        <div className="dw-fxed-split">
          <Picture id="width" fx={fx} w={150} h={110} big />
          <div className="dw-fxed-knobs">
            <Knob label="Amount" value={fx.widthAmt} size={64} reset={0.5} disabled={off} onChange={(v) => set({ widthAmt: v }, "wi")} format={pct} />
          </div>
        </div>
        <p className="dw-fxed-note">Wide on headphones and speakers; on one speaker the sound is exactly what went in.</p>
      </>
    );
  }
  if (id === "chorus") {
    const off = !fx.chorusOn;
    return (
      <div className="dw-fxed-split">
        <Picture id="chorus" fx={fx} w={150} h={110} big />
        <div className="dw-fxed-knobs">
          <Knob label="Amount" value={fx.chorusAmt} size={64} reset={0.3} disabled={off} onChange={(v) => set({ chorusAmt: v }, "ch")} format={pct} />
        </div>
      </div>
    );
  }
  if (id === "delay") {
    const off = !fx.delayOn;
    const ms = Math.round(clamp(delaySteps(fx.delayDiv) * stepDurSec(studio.project.bpm), 0.02, 1.95) * 1000);
    return (
      <>
        <Picture id="delay" fx={fx} w={320} h={86} big />
        <div className="dw-fxed-knobs">
          <Knob label="Mix" value={fx.delayAmt} reset={0.3} disabled={off || laneDelay} onChange={(v) => set({ delayAmt: v }, "dm")} format={(v) => (laneDelay ? "Lane" : pct(v))} />
          <Knob label="Feedback" value={fx.delayFb} max={0.9} reset={0.35} disabled={off} onChange={(v) => set({ delayFb: v }, "df")} format={pct} />
          <label className="dw-field dw-fx-select">
            <span>Time</span>
            <select className="dw-input dw-input-sm" value={fx.delayDiv} disabled={off} onChange={(e) => flip({ delayDiv: e.target.value as DelayDiv })}>
              {DELAY_DIVS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="dw-fxed-note">
          An echo every {ms} ms at {studio.project.bpm} bpm. The first bar is the sound itself.
        </p>
      </>
    );
  }
  const off = !fx.reverbOn;
  return (
    <>
      <Picture id="reverb" fx={fx} w={320} h={86} big />
      <div className="dw-fxed-knobs">
        <Knob label="Mix" value={fx.reverbAmt} reset={0.3} disabled={off || laneReverb} onChange={(v) => set({ reverbAmt: v }, "rm")} format={(v) => (laneReverb ? "Lane" : pct(v))} />
        <div className="dw-field dw-fx-select">
          <span>Space</span>
          <Seg<ReverbType> value={fx.reverbType} onChange={(v) => flip({ reverbType: v })} label="Reverb space" options={REVERB_TYPES} />
        </div>
      </div>
      <p className="dw-fxed-note">The {fx.reverbType} rings for about {reverbSeconds(fx.reverbType).toFixed(1)} seconds. The picture is three seconds wide.</p>
    </>
  );
}
