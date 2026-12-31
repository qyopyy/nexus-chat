// 999 Studio — Web Audio engine (2.0).
//
// Every sound is synthesized or recorded in the browser — no sample
// files. One set of graph builders serves both the live AudioContext and
// the OfflineAudioContext used for export, so what you hear is what you
// bounce.
//
//   track:  source → low cut → 3-band EQ → compressor → drive → filter →
//           chorus → (+ tempo delay) → fader → pan → mix bus
//           post-fader sends → room / plate / hall reverb buses
//   master: mix bus → EQ → width → glue compressor → push → limiter →
//           soft clip → master fader → out
//
// Transport is a lookahead window scheduler over the song timeline with
// loop wrap, count-in and metronome. Drum kits are rendered once into
// buffers (dawSounds recipes) so a hit costs one buffer source; the mic is
// captured as raw PCM on the audio clock for sample-accurate takes.

import {
  type AudioEvent,
  type AudioRegion,
  type AutoParam,
  type AutoPoint,
  type DawFx,
  type DawProject,
  type DawSynthKnobs,
  type DawTrack,
  type DrumId,
  type ReverbType,
  AUTO_PARAMS,
  DRUM_IDS,
  SCALES,
  STEPS_PER_BEAT,
  audioCoveringStep,
  autoPoints,
  autoValueAt,
  clamp,
  collectEvents,
  contentEndStep,
  createTrack,
  crushSteps,
  crushToneHz,
  cutoffHz,
  deessHz,
  deessMaxCutDb,
  deessThresholdDb,
  defaultFx,
  defaultKnobs,
  delaySteps,
  gateFadeSec,
  gateThresholdDb,
  PHASER_Q,
  PHASER_STAGES_HZ,
  phaserRateHz,
  phaserTrim,
  phaserWet as phaserWetOf,
  tremDip,
  widthSide,
  tremRateHz,
  HALF_MAX_LAG_SEC,
  TAPE_BASE_SEC,
  TAPE_FLUTTER_HZ,
  TAPE_WOW_HZ,
  TOY_PEAK_DB,
  TOY_STEPS,
  chopDepth,
  chopPatternOf,
  chopSmoothSec,
  halfWindowSec,
  tapeBumpDb,
  tapeFlutterSec,
  tapeHissGain,
  tapeShape,
  tapeToneHz,
  tapeWowSec,
  toyLowHz,
  toyMix,
  toyPeakHz,
  toyTopHz,
  drumForPitch,
  encodeWav,
  glideSeconds,
  isAutomated,
  lowCutHz,
  midiToFreq,
  tunePitchClasses,
  stepDurSec,
  stepsPerBar,
  stepsToSec,
  trackAudible,
  transposeRate,
  tuneSpeedSec,
} from "./daw.ts";
import {
  type DrumKit,
  type DrumSpec,
  type MasterPreset,
  type SynthPatch,
  DRUM_CHOKES,
  getKit,
  getMasterPreset,
  getPatch,
} from "./dawSounds.ts";
import { type Series, chopSeries, halfSeries, phaseOfStep, turnSeries } from "./dawTime.ts";
import { type HeardTake, type LearnedKey, type PitchTrack, type TuneParams, analysePitch, hearTake, learnKey, tuneCacheKey, tuneTake } from "./dawTune.ts";

const LOOKAHEAD = 0.16;
const TICK_MS = 25;
const REVERBS: ReverbType[] = ["room", "plate", "hall"];

/** Fader position 0..1 → linear gain. 0.8 is unity, the top is about +4 dB. */
export function faderGain(v: number): number {
  const t = clamp(v, 0, 1);
  return t * t * 1.5625;
}

export function gainToDb(g: number): number {
  return g <= 0.00001 ? -Infinity : 20 * Math.log10(g);
}

/** Master fader 0..1 → linear gain. The default (0.85) is exactly unity; the top is about +2.8 dB. */
export function masterGain(v: number): number {
  const t = clamp(v, 0, 1) / 0.85;
  return t * t;
}

const dbToGain = (db: number) => Math.pow(10, db / 20);

/**
 * A DynamicsCompressorNode adds its own make-up gain: 0.6 × the gain reduction
 * it would apply to a full-scale signal (Web Audio spec). For the output
 * limiter that would lift everything under the threshold, so the engine takes
 * exactly that amount back out and the limiter is unity until it limits.
 */
function autoMakeupDb(threshold: number, ratio: number): number {
  const r = Math.max(1, ratio);
  return 0.6 * -threshold * (1 - 1 / r);
}

const DRIVE_K = (amount: number) => 1 + clamp(amount, 0, 1) * 10;
const DRIVE_PRE = (amount: number) => 1 + clamp(amount, 0, 1) * 2.2;

/** Output trim for the drive stage so a signal around -9 dBFS comes out about as loud as it went in. */
function driveTrim(amount: number): number {
  const ref = 0.35;
  const k = DRIVE_K(amount);
  return ref / (Math.tanh(k * DRIVE_PRE(amount) * ref) / Math.tanh(k));
}

// ---------------------------------------------------------------------------
// Shared buffers and curves

const noiseCache = new Map<number, AudioBuffer>();

function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const hit = noiseCache.get(ctx.sampleRate);
  if (hit) return hit;
  const len = Math.floor(ctx.sampleRate * 2);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  noiseCache.set(ctx.sampleRate, buf);
  return buf;
}

const irCache = new Map<string, AudioBuffer>();

const IR_SHAPE: Record<ReverbType, { len: number; rt: number; pre: number; damp: number; taps: [number, number][] }> = {
  room: { len: 0.75, rt: 0.42, pre: 0.003, damp: 0.55, taps: [[0.007, 0.5], [0.013, 0.38], [0.021, 0.3]] },
  plate: { len: 1.9, rt: 1.35, pre: 0.008, damp: 0.22, taps: [[0.011, 0.3], [0.017, 0.24]] },
  hall: { len: 3.4, rt: 2.7, pre: 0.024, damp: 0.62, taps: [[0.019, 0.34], [0.033, 0.26], [0.049, 0.2]] },
};

/** How long each reverb space rings, in seconds (the time it takes to fade by 60 dB). */
export function reverbSeconds(type: ReverbType): number {
  return IR_SHAPE[type].rt;
}

/** The drive stage's shape: what goes in (−1..1) against what comes out, for the picture in its editor. */
export function driveShape(amount: number, x: number): number {
  const k = DRIVE_K(amount);
  return Math.tanh(k * clamp(x, -1, 1)) / Math.tanh(k);
}

/** Generated impulse response: decaying noise with pre-delay, early taps and high-frequency damping. */
function impulse(ctx: BaseAudioContext, type: ReverbType): AudioBuffer {
  const key = `${type}@${ctx.sampleRate}`;
  const hit = irCache.get(key);
  if (hit) return hit;
  const sr = ctx.sampleRate;
  const cfg = IR_SHAPE[type];
  const n = Math.floor(cfg.len * sr);
  const buf = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    const pre = Math.floor(cfg.pre * sr);
    let lp = 0;
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sr;
      const env = Math.exp((-6.908 * t) / cfg.rt);
      const a = 1 - cfg.damp * Math.min(1, t / (cfg.rt * 0.6));
      lp += a * (Math.random() * 2 - 1 - lp);
      d[i] = lp * env;
    }
    for (const [time, gain] of cfg.taps) {
      const idx = Math.floor((time * (c === 0 ? 1 : 1.17)) * sr);
      if (idx < n) d[idx] += gain * (c === 0 ? 1 : -1);
    }
  }
  irCache.set(key, buf);
  return buf;
}

const curveCache = new Map<string, Float32Array<ArrayBuffer>>();

/** Lo-fi: a staircase. At 0 the sound keeps 256 steps of loudness; at 1 it is down to 6. */
function crushCurve(amount: number): Float32Array<ArrayBuffer> {
  return stairCurve(crushSteps(amount));
}

/** A staircase with `steps` steps of loudness between full down and full up. */
function stairCurve(steps: number): Float32Array<ArrayBuffer> {
  const half = steps / 2;
  const n = 8193;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) curve[i] = Math.round(((i / (n - 1)) * 2 - 1) * half) / half;
  return curve;
}

/** Cassette: what the tape does to one sample, for every level a sample can have. */
function tapeCurve(age: number): Float32Array<ArrayBuffer> {
  const key = `t${Math.round(clamp(age, 0, 1) * 100)}`;
  const hit = curveCache.get(key);
  if (hit) return hit;
  const n = 2049;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) curve[i] = tapeShape(age, (i / (n - 1)) * 2 - 1);
  curveCache.set(key, curve);
  return curve;
}

function driveCurve(amount: number): Float32Array<ArrayBuffer> {
  const key = `d${Math.round(clamp(amount, 0, 1) * 40)}`;
  const hit = curveCache.get(key);
  if (hit) return hit;
  const n = 1024;
  const curve = new Float32Array(n);
  const k = DRIVE_K(amount);
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(k * x) / norm;
  }
  curveCache.set(key, curve);
  return curve;
}

/**
 * Output ceiling: linear below about -1.9 dB, then rounding off to -0.6 dB. The
 * shaper runs oversampled, whose filters can overshoot the curve slightly, so
 * the ceiling keeps that margin under full scale. Input is pre-scaled by 0.5.
 */
function softClipCurve(): Float32Array<ArrayBuffer> {
  const hit = curveCache.get("clip");
  if (hit) return hit;
  const n = 4096;
  const curve = new Float32Array(n);
  const knee = 0.8;
  const ceil = 0.93;
  for (let i = 0; i < n; i++) {
    const x = ((i / (n - 1)) * 2 - 1) * 2;
    const ax = Math.abs(x);
    const y = ax <= knee ? ax : knee + (ceil - knee) * Math.tanh((ax - knee) / (ceil - knee));
    curve[i] = x < 0 ? -y : y;
  }
  curveCache.set("clip", curve);
  return curve;
}

// ---------------------------------------------------------------------------
// Drum kits — recipes rendered once into one-shot buffers

function expEnv(ctx: BaseAudioContext, peak: number, t: number, decay: number, attack = 0.0006): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + Math.max(0.005, decay));
  return g;
}

function noiseSource(ctx: BaseAudioContext, t: number, dur: number): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  src.loop = true;
  src.start(t, Math.random() * 1.5);
  src.stop(t + dur + 0.03);
  return src;
}

function biquad(ctx: BaseAudioContext, type: BiquadFilterType, freq: number, q = 0.707): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = clamp(freq, 20, ctx.sampleRate * 0.45);
  f.Q.value = q;
  return f;
}

function osc(ctx: BaseAudioContext, type: OscillatorType, freq: number, t: number, dur: number): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.start(t);
  o.stop(t + dur + 0.03);
  return o;
}

const HAT_BANK = [205.3, 304.4, 369.6, 522.7, 540, 800];

function drumLength(s: DrumSpec): number {
  switch (s.t) {
    case "kick":
      return s.decay + 0.08;
    case "snare":
      return Math.max(s.decay, s.toneDecay * 1.6) + 0.06;
    case "clap":
      return s.decay + s.spread * 4 + 0.05;
    case "snap":
    case "rim":
      return s.decay * 1.4 + 0.05;
    case "metal":
      return s.decay + 0.08;
    case "shaker":
      return s.decay + 0.06;
    case "tom":
      return s.decay + 0.06;
    case "bell":
      return s.decay + 0.06;
  }
}

function buildDrumVoice(ctx: BaseAudioContext, out: AudioNode, s: DrumSpec, t: number) {
  const dur = drumLength(s);
  switch (s.t) {
    case "kick": {
      const o = osc(ctx, "sine", s.f0, t, dur);
      o.frequency.setTargetAtTime(s.f1, t, Math.max(0.004, s.pitchDecay));
      const g = expEnv(ctx, 1, t, s.decay, 0.001);
      o.connect(g);
      if (s.drive > 0.01) {
        const sh = ctx.createWaveShaper();
        sh.curve = driveCurve(s.drive);
        g.connect(sh);
        sh.connect(out);
      } else {
        g.connect(out);
      }
      if (s.click > 0.01) {
        const n = noiseSource(ctx, t, 0.02);
        const hp = biquad(ctx, "highpass", 1900);
        const cg = expEnv(ctx, 0.55 * s.click, t, 0.012);
        n.connect(hp);
        hp.connect(cg);
        cg.connect(out);
        const tick = osc(ctx, "triangle", s.f0 * 6, t, 0.02);
        const tg = expEnv(ctx, 0.3 * s.click, t, 0.008);
        tick.connect(tg);
        tg.connect(out);
      }
      break;
    }
    case "snare": {
      const o1 = osc(ctx, "triangle", s.tone * 1.3, t, dur);
      o1.frequency.setTargetAtTime(s.tone, t, 0.012);
      const g1 = expEnv(ctx, 0.6, t, s.toneDecay * 1.6);
      o1.connect(g1);
      g1.connect(out);
      const o2 = osc(ctx, "sine", s.tone * 1.62, t, dur);
      const g2 = expEnv(ctx, 0.3, t, s.toneDecay);
      o2.connect(g2);
      g2.connect(out);
      const n = noiseSource(ctx, t, dur);
      const bp = biquad(ctx, "bandpass", s.noiseHz, s.noiseQ);
      const hp = biquad(ctx, "highpass", 420);
      const ng = expEnv(ctx, 0.75 + 0.25 * s.snap, t, s.decay);
      n.connect(bp);
      bp.connect(hp);
      hp.connect(ng);
      ng.connect(out);
      if (s.snap > 0.05) {
        const n2 = noiseSource(ctx, t, 0.05);
        const hp2 = biquad(ctx, "highpass", 5200);
        const sg = expEnv(ctx, 0.5 * s.snap, t, 0.035);
        n2.connect(hp2);
        hp2.connect(sg);
        sg.connect(out);
      }
      break;
    }
    case "clap": {
      const n = noiseSource(ctx, t, dur);
      const bp = biquad(ctx, "bandpass", s.hz, s.q);
      const hp = biquad(ctx, "highpass", 520);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      for (let k = 0; k < 3; k++) {
        const tk = t + k * s.spread;
        g.gain.setValueAtTime(0.9, tk);
        g.gain.exponentialRampToValueAtTime(0.12, tk + s.spread * 0.85);
      }
      const tail = t + 3 * s.spread;
      g.gain.setValueAtTime(1, tail);
      g.gain.exponentialRampToValueAtTime(0.0001, tail + s.decay);
      n.connect(bp);
      bp.connect(hp);
      hp.connect(g);
      g.connect(out);
      break;
    }
    case "snap": {
      const n = noiseSource(ctx, t, dur);
      const bp = biquad(ctx, "bandpass", s.hz, 3.5);
      const g = expEnv(ctx, 1, t, s.decay);
      n.connect(bp);
      bp.connect(g);
      g.connect(out);
      const o = osc(ctx, "sine", s.hz * 0.55, t, 0.03);
      const og = expEnv(ctx, 0.25, t, 0.012);
      o.connect(og);
      og.connect(out);
      break;
    }
    case "rim": {
      const o1 = osc(ctx, "square", s.hz, t, dur);
      const bp = biquad(ctx, "bandpass", s.hz, 4);
      const g1 = expEnv(ctx, 0.5, t, s.decay);
      o1.connect(bp);
      bp.connect(g1);
      g1.connect(out);
      const o2 = osc(ctx, "triangle", s.hz * 0.45, t, dur);
      const g2 = expEnv(ctx, 0.5, t, s.decay * 1.3);
      o2.connect(g2);
      g2.connect(out);
      const n = noiseSource(ctx, t, 0.02);
      const hp = biquad(ctx, "highpass", 3000);
      const ng = expEnv(ctx, 0.35, t, 0.008);
      n.connect(hp);
      hp.connect(ng);
      ng.connect(out);
      break;
    }
    case "metal": {
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(1, t + 0.0008);
      if (s.decay > 0.14) {
        // cymbal-style: a quick drop off the stick hit, then a long shimmer
        env.gain.exponentialRampToValueAtTime(0.42, t + s.decay * 0.12);
        env.gain.exponentialRampToValueAtTime(0.0001, t + s.decay);
      } else {
        env.gain.exponentialRampToValueAtTime(0.0001, t + s.decay);
      }
      env.connect(out);
      const hp = biquad(ctx, "highpass", s.hp, 0.8);
      hp.connect(env);
      if (s.metal > 0.01) {
        const bank = ctx.createGain();
        bank.gain.value = 0.34 * s.metal;
        const bp = biquad(ctx, "bandpass", s.hz, 0.9);
        const scale = s.hz / 8400;
        for (const f of HAT_BANK) osc(ctx, "square", f * scale * 1.0, t, dur).connect(bank);
        bank.connect(bp);
        bp.connect(hp);
      }
      const n = noiseSource(ctx, t, dur);
      const ng = ctx.createGain();
      ng.gain.value = 1 - s.metal * 0.7;
      const nbp = biquad(ctx, "highpass", s.hz * 0.75, 0.6);
      n.connect(nbp);
      nbp.connect(ng);
      ng.connect(hp);
      break;
    }
    case "shaker": {
      const n = noiseSource(ctx, t, dur);
      const bp = biquad(ctx, "bandpass", s.hz, 1.3);
      const hp = biquad(ctx, "highpass", s.hz * 0.6);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(1, t + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.014 + s.decay);
      n.connect(bp);
      bp.connect(hp);
      hp.connect(g);
      g.connect(out);
      break;
    }
    case "tom": {
      const o = osc(ctx, "sine", s.f0, t, dur);
      o.frequency.setTargetAtTime(s.f1, t, Math.max(0.01, s.decay * 0.22));
      const g = expEnv(ctx, 1, t, s.decay, 0.001);
      o.connect(g);
      g.connect(out);
      const n = noiseSource(ctx, t, 0.02);
      const hp = biquad(ctx, "highpass", 1500);
      const ng = expEnv(ctx, 0.16, t, 0.01);
      n.connect(hp);
      hp.connect(ng);
      ng.connect(out);
      break;
    }
    case "bell": {
      const bp = biquad(ctx, "bandpass", (s.f1 + s.f2) / 2, 2.2);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(1, t + 0.0008);
      g.gain.exponentialRampToValueAtTime(0.32, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + s.decay);
      const mix = ctx.createGain();
      mix.gain.value = 0.5;
      osc(ctx, "square", s.f1, t, dur).connect(mix);
      osc(ctx, "square", s.f2, t, dur).connect(mix);
      mix.connect(bp);
      bp.connect(g);
      g.connect(out);
      break;
    }
  }
}

async function renderDrum(spec: DrumSpec, kit: DrumKit, sampleRate: number): Promise<AudioBuffer> {
  const dur = drumLength(spec) + 0.02;
  const off = new OfflineAudioContext(1, Math.ceil(dur * sampleRate), sampleRate);
  let out: AudioNode = off.destination;
  if (kit.lowpass) {
    const lp = biquad(off, "lowpass", kit.lowpass, 0.6);
    lp.connect(out);
    out = lp;
  }
  if (kit.drive && kit.drive > 0.01) {
    const sh = off.createWaveShaper();
    sh.curve = driveCurve(kit.drive);
    sh.connect(out);
    out = sh;
  }
  buildDrumVoice(off, out, spec, 0.001);
  const buf = await off.startRendering();
  // Level every pad to its recipe gain and close the tail so hits never click.
  const d = buf.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  const scale = peak > 0.0001 ? (spec.gain * 0.92) / peak : 1;
  const fade = Math.min(d.length, Math.floor(sampleRate * 0.004));
  for (let i = 0; i < d.length; i++) {
    const tail = d.length - i <= fade ? (d.length - i) / fade : 1;
    d[i] *= scale * tail;
  }
  return buf;
}

type KitBuffers = Map<DrumId, AudioBuffer>;
const kitCache = new Map<string, Promise<KitBuffers>>();

/** Render (once) and cache every pad of a kit. */
export function loadKit(kitId: string, sampleRate = 44100): Promise<KitBuffers> {
  const kit = getKit(kitId);
  const key = `${kit.id}@${sampleRate}`;
  let job = kitCache.get(key);
  if (!job) {
    job = Promise.all(DRUM_IDS.map((d) => renderDrum(kit.voices[d], kit, sampleRate).then((b) => [d, b] as const))).then(
      (pairs) => new Map<DrumId, AudioBuffer>(pairs),
    );
    job.catch(() => kitCache.delete(key));
    kitCache.set(key, job);
  }
  return job;
}

// ---------------------------------------------------------------------------
// Buses, track chain, master chain

interface Buses {
  reverb: Record<ReverbType, GainNode>;
}

function buildBuses(ctx: BaseAudioContext, out: AudioNode): Buses {
  const reverb = {} as Record<ReverbType, GainNode>;
  for (const type of REVERBS) {
    const input = ctx.createGain();
    const verb = ctx.createConvolver();
    verb.buffer = impulse(ctx, type);
    const ret = ctx.createGain();
    ret.gain.value = type === "room" ? 0.75 : 0.85;
    input.connect(verb);
    verb.connect(ret);
    ret.connect(out);
    reverb[type] = input;
  }
  return { reverb };
}

interface OpenVoice {
  drum: DrumId;
  gain: GainNode;
  at: number;
}

/** Noise remover: a channel that closes when only room noise is left. */
interface GateNodes {
  /** the audio goes through this; its gain is the floor plus the control signal */
  vca: GainNode;
  /** scales the measured level so the threshold lands in the middle of the open/closed curve */
  pre: GainNode;
  /** how much of the open state is carried over every 10 ms: the fade */
  fb: GainNode;
  /** how far the control signal may open the channel above the floor (0 = effect off) */
  depth: GainNode;
  /** reads the control signal, 0 (closed) .. 1 (open), for the meter */
  tap: AnalyserNode;
  /** the detector, see Detector */
  det: Detector;
}

/**
 * The part of a dynamics effect that listens. It is only wired to the track
 * while its effect is switched on. Measured in Chrome on one track, the two
 * detectors add about a third to the time the whole rack takes to render
 * (nearly all of it the de-esser's levelling compressor), and most tracks
 * use neither effect.
 */
interface Detector {
  from: AudioNode;
  to: AudioNode;
  wired: boolean;
}

/** Connect or disconnect a detector. True when this call switched it on. */
function wireDetector(d: Detector, on: boolean): boolean {
  if (on === d.wired) return false;
  if (on) d.from.connect(d.to);
  else d.from.disconnect(d.to);
  d.wired = on;
  return on;
}

/** De-esser: a high shelf that is pulled down while there is too much "s" in the signal. */
interface DeessNodes {
  shelf: BiquadFilterNode;
  /** the detector's band */
  hp: BiquadFilterNode;
  pre: GainNode;
  /** the cut at full detection, in dB as a negative number (0 = effect off) */
  depth: GainNode;
  /** reads the control signal, 0 (no cut) .. 1 (full cut), for the meter */
  tap: AnalyserNode;
  det: Detector;
}

interface TrackChain {
  input: GainNode;
  gate: GateNodes;
  deess: DeessNodes;
  /** what the dynamics effects are set to, for getDynamics() */
  dyn: { gateOn: boolean; deessCut: number; compOn: boolean };
  hpf: BiquadFilterNode;
  eqLow: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  comp: DynamicsCompressorNode;
  compDry: GainNode;
  compWet: GainNode;
  drive: Slot;
  driveNodes: DriveNodes | null;
  filter: BiquadFilterNode;
  chorusWet: GainNode;
  chorusDepthL: GainNode;
  chorusDepthR: GainNode;
  /** Lo-fi, phaser, tremolo and width (1.107.0) */
  lofi: Slot;
  lofiNodes: LofiNodes | null;
  phaser: Slot;
  phaserNodes: PhaserNodes | null;
  tremGain: GainNode;
  tremNodes: TremNodes | null;
  /** the dry sound plus the chorus, and what leaves the effects for the timed ones: Width is added between the two */
  fxSum: GainNode;
  fxOut: GainNode;
  widthNodes: WidthNodes | null;
  /** Toy and Cassette (1.107.0): each a place in the chain with a straight-through path; their own nodes are built the first time a track switches them on. */
  toy: Slot;
  toyNodes: ToyNodes | null;
  tape: Slot;
  tapeNodes: TapeNodes | null;
  /** Half Speed and Chop (1.107.0): the effects that keep time with the song. */
  time: TimeNodes;
  /** Compare (1.107.0): the rack's sound, the sound as it came in, and the feed to the reverbs. */
  rackOut: GainNode;
  rackDry: GainNode;
  /** whether the dry path has been joined up yet (it is left out of the graph until Compare is first used) */
  rackDryWired: boolean;
  sendTap: GainNode;
  delay: DelayNode;
  delayFb: GainNode;
  delaySend: GainNode;
  volume: GainNode;
  /** Volume automation rides here, so mute/solo on `volume` keeps working under it. Unity when not automated. */
  autoVol: GainNode;
  panner: StereoPannerNode;
  analyser: AnalyserNode;
  sends: Record<ReverbType, GainNode>;
  open: OpenVoice[];
  /** the waves, noise and constants in it that run by themselves: see dropChain */
  runs: AudioScheduledSourceNode[];
  /** which parameters were automated last time the chain was set, to notice lanes appearing or going */
  autoKey: string;
  meter: Float32Array<ArrayBuffer>;
}

/** A place in the chain for an effect that most tracks never switch on: the sound goes straight through `dry` until the effect is built and feeds `wet`. */
interface Slot {
  from: AudioNode;
  dry: GainNode;
  wet: GainNode;
  out: GainNode;
}

interface DriveLane {
  pre: GainNode;
  shaper: WaveShaperNode;
  post: GainNode;
  up: GainNode;
  /** which curve is loaded, -1 for none */
  key: number;
}

/**
 * Drive has two lanes and one of them sounds. A curve can only be swapped in one go, and the levels around it have to
 * change with it, so another amount is set up on the lane that is silent and then brought up while the other goes
 * down. Swapping it in place, as until 1.111.0, let the voice jump out for a moment when a preset was picked.
 */
interface DriveNodes {
  lanes: [DriveLane, DriveLane];
  at: 0 | 1;
}

interface LofiNodes {
  crush: WaveShaperNode;
  tone: BiquadFilterNode;
  /** which staircase is loaded, so it is only rebuilt when the amount changes */
  key: number;
}

interface PhaserNodes {
  /** how far the wave moves the stages, in cents */
  depth: GainNode;
  lfo: OscillatorNode;
}

interface TremNodes {
  depth: GainNode;
  lfo: OscillatorNode;
}

interface WidthNodes {
  l: GainNode;
  r: GainNode;
}

interface ToyNodes {
  low: BiquadFilterNode;
  peak: BiquadFilterNode;
  top: BiquadFilterNode;
}

interface TapeNodes {
  sat: WaveShaperNode;
  satKey: number;
  bump: BiquadFilterNode;
  tone: BiquadFilterNode;
  wow1: GainNode;
  wow2: GainNode;
  flutter: GainNode;
  hiss: GainNode;
}

interface HalfNodes {
  delay: DelayNode;
  /** half a stretch, in seconds: what the lag wave is scaled by */
  depth: GainNode;
  /** the level of the slowed sound: silent while the lag comes back down */
  level: GainNode;
}

interface TimeNodes {
  /** what both effects take in, and where Half Speed's two branches rejoin the straight path */
  src: AudioNode;
  timeOut: GainNode;
  /** 1 while Half Speed is not running: the sound as it is */
  halfBypass: GainNode;
  /** 1 while it is running; `halfMixDry` and `halfMixWet` then share the sound between as-it-is and slowed */
  halfEngDry: GainNode;
  halfEngWet: GainNode;
  halfMixDry: GainNode;
  halfMixWet: GainNode;
  half: HalfNodes | null;
  chopGain: GainNode;
  /** how deep the gaps are */
  chopAmt: GainNode;
  /** 1 while Chop is running */
  chopEng: GainNode;
  /** the pattern's average level less one, so that with the pattern's wave on top the gain is the pattern itself */
  chopBias: ConstantSourceNode | null;
  /** every wave started for the clock, with the time it is to stop (Infinity while open-ended) */
  waves: Map<OscillatorNode, number>;
  /** what the running clock was started for; "" when it is not running */
  key: string;
}

/** |x|: turns a signal into its size, for a level detector. */
const ABS_CURVE = new Float32Array([1, 0, 1]);
/** x below 0 → 0, x up to 1 → x: keeps a control signal between closed and open. */
const UNIT_CURVE = new Float32Array([0, 0, 1]);

/** A curve over x in −1..1 that is 0 up to `lo`, 1 from `hi`, and rises between them: smoothly (a switch) or in a straight line (an amount). */
function riseCurve(lo: number, hi: number, smooth: boolean, n = 2049): Float32Array<ArrayBuffer> {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const t = clamp((x - lo) / (hi - lo), 0, 1);
    c[i] = smooth ? t * t * (3 - 2 * t) : t;
  }
  return c;
}
// The detectors scale the level so that the threshold sits at x = 0.5.
const GATE_CURVE = riseCurve(0.4, 0.6, true); // open about 2 dB either side of the threshold
const DEESS_CURVE = riseCurve(0.45, 1, false); // from the threshold, the cut grows until the "s" is 6 dB over it

/**
 * The browser's low-pass and high-pass filters read Q in decibels. This is
 * the value at which they neither ring nor sag at the corner (a Butterworth
 * response): the right one wherever a filter is there to smooth, or to be
 * out of the way.
 */
const FLAT_Q = -3.0103;

/** What the closed noise remover still lets through: −36 dB. Dead silence between phrases sounds cut off. */
const GATE_FLOOR = 0.016;
/** The average size of a sine wave against its peak: thresholds are given in peak dBFS, the detectors measure the average. */
const MEAN_OF_PEAK = 0.637;

function monoIn<T extends AudioNode>(node: T): T {
  node.channelCount = 1;
  node.channelCountMode = "explicit";
  return node;
}

/**
 * Noise remover (1.103.0), from stock nodes so it runs the same live and on
 * export: the level of the input is measured (|x|, smoothed), turned into
 * open/closed around the threshold, and that drives the channel's gain. The
 * open state is carried round a 10 ms loop with a little loss each time, so
 * the channel opens at once and closes slowly: the fade.
 */
function buildGate(ctx: BaseAudioContext, input: AudioNode): GateNodes {
  const vca = ctx.createGain();
  input.connect(vca);
  const abs = monoIn(ctx.createWaveShaper());
  abs.curve = ABS_CURVE;
  // Quick enough to let go some hundredths of a second after the voice stops; the hold loop below steadies it.
  const env = biquad(ctx, "lowpass", 80, FLAT_Q);
  const pre = ctx.createGain();
  const open = ctx.createWaveShaper();
  open.curve = GATE_CURVE;
  const sum = ctx.createGain();
  const held = ctx.createWaveShaper();
  held.curve = UNIT_CURVE;
  const loop = ctx.createDelay(0.05);
  loop.delayTime.value = 0.01;
  const fb = ctx.createGain();
  fb.gain.value = 0;
  const smooth = biquad(ctx, "lowpass", 45, FLAT_Q);
  const depth = ctx.createGain();
  depth.gain.value = 0;
  abs.connect(env);
  env.connect(pre);
  pre.connect(open);
  open.connect(sum);
  sum.connect(held);
  held.connect(loop);
  loop.connect(fb);
  fb.connect(sum);
  held.connect(smooth);
  smooth.connect(depth);
  depth.connect(vca.gain);
  const tap = ctx.createAnalyser();
  tap.fftSize = 256;
  smooth.connect(tap);
  return { vca, pre, fb, depth, tap, det: { from: input, to: abs, wired: false } };
}

/**
 * De-esser (1.103.0): the detector listens to the band where "s" lives and,
 * while there is more of it than the threshold, pulls a high shelf on the
 * signal down by up to the set amount. Nothing is split and put back
 * together, so the rest of the voice is untouched and nothing is delayed.
 *
 * What counts as "too much s" must not depend on how loud the take was
 * recorded, so the detector does not hear the signal itself but a copy
 * that a hard, fast compressor has brought to one level: what it measures
 * is how much of the sound is "s", not how loud the "s" is.
 */
function buildDeess(ctx: BaseAudioContext, input: AudioNode): DeessNodes {
  const shelf = biquad(ctx, "highshelf", 4400);
  input.connect(shelf);
  const level = monoIn(ctx.createDynamicsCompressor());
  level.threshold.value = -60;
  level.knee.value = 0;
  level.ratio.value = 20;
  level.attack.value = 0.001;
  level.release.value = 0.03;
  const hp = biquad(ctx, "highpass", 5200, 0.9);
  const abs = ctx.createWaveShaper();
  abs.curve = ABS_CURVE;
  const env = biquad(ctx, "lowpass", 70, FLAT_Q);
  const pre = ctx.createGain();
  const amount = ctx.createWaveShaper();
  amount.curve = DEESS_CURVE;
  const smooth = biquad(ctx, "lowpass", 30, FLAT_Q);
  const depth = ctx.createGain();
  depth.gain.value = 0;
  level.connect(hp);
  hp.connect(abs);
  abs.connect(env);
  env.connect(pre);
  pre.connect(amount);
  amount.connect(smooth);
  smooth.connect(depth);
  depth.connect(shelf.gain);
  const tap = ctx.createAnalyser();
  tap.fftSize = 256;
  smooth.connect(tap);
  return { shelf, hp, pre, depth, tap, det: { from: input, to: level, wired: false } };
}

function slot(ctx: BaseAudioContext, from: AudioNode): Slot {
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  wet.gain.value = 0;
  const out = ctx.createGain();
  from.connect(dry);
  dry.connect(out);
  wet.connect(out);
  return { from, dry, wet, out };
}

function ensureDrive(chain: TrackChain, ctx: BaseAudioContext): DriveNodes {
  if (chain.driveNodes) return chain.driveNodes;
  const lane = (): DriveLane => {
    const pre = ctx.createGain();
    const shaper = ctx.createWaveShaper();
    shaper.oversample = "2x";
    const post = ctx.createGain();
    const up = ctx.createGain();
    up.gain.value = 0;
    chain.drive.from.connect(pre);
    pre.connect(shaper);
    shaper.connect(post);
    post.connect(up);
    up.connect(chain.drive.wet);
    return { pre, shaper, post, up, key: -1 };
  };
  chain.driveNodes = { lanes: [lane(), lane()], at: 0 };
  return chain.driveNodes;
}

/** Lo-fi: a staircase shaper (fewer steps of loudness) and a darker top, like an old sampler. */
function ensureLofi(chain: TrackChain, ctx: BaseAudioContext): LofiNodes {
  if (chain.lofiNodes) return chain.lofiNodes;
  const crush = ctx.createWaveShaper();
  const tone = biquad(ctx, "lowpass", 12000, 0.5);
  chain.lofi.from.connect(crush);
  crush.connect(tone);
  tone.connect(chain.lofi.wet);
  chain.lofiNodes = { crush, tone, key: -1 };
  return chain.lofiNodes;
}

/**
 * Phaser: four all-pass stages swept together by one slow wave, beside the dry sound, so that notches
 * travel through it. The wave moves each stage by the same musical distance (detune, in cents).
 */
function ensurePhaser(chain: TrackChain, ctx: BaseAudioContext): PhaserNodes {
  if (chain.phaserNodes) return chain.phaserNodes;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.4;
  const depth = ctx.createGain();
  depth.gain.value = 0;
  lfo.connect(depth);
  let stage: AudioNode = chain.phaser.from;
  for (const hz of PHASER_STAGES_HZ) {
    const ap = biquad(ctx, "allpass", hz, PHASER_Q);
    depth.connect(ap.detune);
    stage.connect(ap);
    stage = ap;
  }
  stage.connect(chain.phaser.wet);
  lfo.start();
  chain.runs.push(lfo);
  chain.phaserNodes = { depth, lfo };
  return chain.phaserNodes;
}

/** Tremolo: a slow wave on the level itself. */
function ensureTrem(chain: TrackChain, ctx: BaseAudioContext): TremNodes {
  if (chain.tremNodes) return chain.tremNodes;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 5;
  const depth = ctx.createGain();
  depth.gain.value = 0;
  lfo.connect(depth);
  depth.connect(chain.tremGain.gain);
  lfo.start();
  chain.runs.push(lfo);
  chain.tremNodes = { depth, lfo };
  return chain.tremNodes;
}

/**
 * Width: a copy of the sound, 13 ms late, added to the left and taken from the right. The two copies are
 * exact opposites, so on one speaker they cancel and the sound is what went in.
 */
function ensureWidth(chain: TrackChain, ctx: BaseAudioContext): WidthNodes {
  if (chain.widthNodes) return chain.widthNodes;
  const mono = monoIn(ctx.createGain());
  const late = ctx.createDelay(0.05);
  late.delayTime.value = 0.013;
  const l = ctx.createGain();
  const r = ctx.createGain();
  l.gain.value = 0;
  r.gain.value = 0;
  const merge = ctx.createChannelMerger(2);
  chain.fxSum.connect(mono);
  mono.connect(late);
  late.connect(l);
  late.connect(r);
  l.connect(merge, 0, 0);
  r.connect(merge, 0, 1);
  merge.connect(chain.fxOut);
  chain.widthNodes = { l, r };
  return chain.widthNodes;
}

/** Toy: only what a small plastic speaker lets through, ringing where it rings, through a chip with few steps of loudness. */
function ensureToy(chain: TrackChain, ctx: BaseAudioContext): ToyNodes {
  if (chain.toyNodes) return chain.toyNodes;
  const low = biquad(ctx, "highpass", 450, 0.707);
  const peak = biquad(ctx, "peaking", 1500, 1.6);
  peak.gain.value = TOY_PEAK_DB;
  const chip = ctx.createWaveShaper();
  chip.curve = stairCurve(TOY_STEPS);
  const top = biquad(ctx, "lowpass", 2900, 1.1);
  const trim = ctx.createGain();
  trim.gain.value = 0.62;
  chain.toy.from.connect(low);
  low.connect(peak);
  peak.connect(chip);
  chip.connect(top);
  top.connect(trim);
  trim.connect(chain.toy.wet);
  chain.toyNodes = { low, peak, top };
  return chain.toyNodes;
}

/**
 * Cassette: the sound a little late through a delay whose length drifts (two slow waves) and flutters
 * (a fast one), which is what bends the pitch; then the tape's rounding of peaks, the head's lift in
 * the lows and the lost top. Hiss is noise as loud as the sound going in, so a silent track is silent.
 */
function ensureTape(chain: TrackChain, ctx: BaseAudioContext): TapeNodes {
  if (chain.tapeNodes) return chain.tapeNodes;
  const from = chain.tape.from;
  const delay = ctx.createDelay(0.05);
  delay.delayTime.value = TAPE_BASE_SEC;
  const wave = (hz: number): GainNode => {
    const o = ctx.createOscillator();
    o.frequency.value = hz;
    const g = ctx.createGain();
    g.gain.value = 0;
    o.connect(g);
    g.connect(delay.delayTime);
    o.start();
    chain.runs.push(o);
    return g;
  };
  const wow1 = wave(TAPE_WOW_HZ[0]);
  const wow2 = wave(TAPE_WOW_HZ[1]);
  const flutter = wave(TAPE_FLUTTER_HZ);
  const sat = ctx.createWaveShaper();
  const bump = biquad(ctx, "lowshelf", 100, 0.707);
  const tone = biquad(ctx, "lowpass", 12000, 0.5);
  from.connect(delay);
  delay.connect(sat);
  sat.connect(bump);
  bump.connect(tone);
  tone.connect(chain.tape.wet);
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer(ctx);
  noise.loop = true;
  const hissLow = biquad(ctx, "highpass", 1800, 0.707);
  const hissTop = biquad(ctx, "lowpass", 9000, 0.707);
  const vca = ctx.createGain();
  vca.gain.value = 0;
  noise.connect(hissLow);
  hissLow.connect(hissTop);
  hissTop.connect(vca);
  vca.connect(chain.tape.wet);
  const abs = monoIn(ctx.createWaveShaper());
  abs.curve = ABS_CURVE;
  // slow enough that the hiss hangs on between words instead of chattering with them
  const env = biquad(ctx, "lowpass", 2.5, FLAT_Q);
  const hiss = ctx.createGain();
  hiss.gain.value = 0;
  from.connect(abs);
  abs.connect(env);
  env.connect(hiss);
  hiss.connect(vca.gain);
  noise.start();
  chain.runs.push(noise);
  chain.tapeNodes = { sat, satKey: -1, bump, tone, wow1, wow2, flutter, hiss };
  return chain.tapeNodes;
}

/** Half Speed: a delay that can lag by half the longest stretch. Built on first use: it holds seconds of sound. */
function ensureHalf(chain: TrackChain, ctx: BaseAudioContext): HalfNodes {
  const tm = chain.time;
  if (tm.half) return tm.half;
  const delay = ctx.createDelay(HALF_MAX_LAG_SEC + 0.2);
  delay.delayTime.value = 0;
  const depth = ctx.createGain();
  depth.gain.value = 0;
  depth.connect(delay.delayTime);
  const level = ctx.createGain();
  level.gain.value = 0;
  tm.src.connect(delay);
  delay.connect(level);
  level.connect(tm.halfEngWet);
  tm.src.connect(tm.halfEngDry);
  tm.halfMixDry.connect(tm.timeOut);
  tm.halfMixWet.connect(tm.timeOut);
  tm.half = { delay, depth, level };
  return tm.half;
}

// ---------------------------------------------------------------------------
// The clock: Half Speed and Chop are driven by waves that repeat once per stretch of song. A wave is
// started where a stretch of playback starts (pressing play, the loop coming round, an export), turned
// to the point of its cycle that the song position falls on, and stopped where that playback ends.

const waveCache = new WeakMap<BaseAudioContext, Map<string, PeriodicWave>>();

function waveOf(ctx: BaseAudioContext, s: Series): PeriodicWave {
  const make = () => ctx.createPeriodicWave(s.real, s.imag, { disableNormalization: true });
  if (!s.key) return make();
  let mine = waveCache.get(ctx);
  if (!mine) {
    mine = new Map();
    waveCache.set(ctx, mine);
  }
  const hit = mine.get(s.key);
  if (hit) return hit;
  if (mine.size > 24) mine.clear();
  const w = make();
  mine.set(s.key, w);
  return w;
}

/** What a chain's clock depends on: when this changes while the song plays, its waves are started afresh. */
function clockKey(fx: DawFx, bpm: number, beatsPerBar: number): string {
  if (!fx.halfOn && !fx.chopOn) return "off";
  return `${fx.halfOn ? fx.halfLen : "-"}|${fx.chopOn ? `${fx.chopPattern}:${Math.round(fx.chopSmooth * 40)}` : "-"}|${bpm}|${beatsPerBar}`;
}

/** Stop a chain's clock at `t`: both effects let the sound through untouched from there. */
function clockStop(chain: TrackChain, t: number) {
  const tm = chain.time;
  for (const [o] of tm.waves) {
    try {
      o.stop(t);
    } catch {
      // never started
    }
    tm.waves.set(o, t);
  }
  const ease = (p: AudioParam, v: number) => {
    p.cancelScheduledValues(t);
    p.setTargetAtTime(v, t, 0.004);
  };
  ease(tm.halfBypass.gain, 1);
  ease(tm.halfEngDry.gain, 0);
  ease(tm.halfEngWet.gain, 0);
  ease(tm.chopEng.gain, 0);
  tm.key = "";
}

/**
 * Start a chain's clock for playback that begins at context time `t` on song position `step`.
 * Whatever was running stops at `t`; a later call for a later time (the loop coming round) takes over there.
 */
function clockStart(chain: TrackChain, ctx: BaseAudioContext, fx: DawFx, bpm: number, beatsPerBar: number, t: number, step: number) {
  const tm = chain.time;
  const now = ctx.currentTime;
  for (const [o, until] of tm.waves) {
    if (until < now) {
      tm.waves.delete(o); // long over
      continue;
    }
    if (until > t) {
      try {
        o.stop(t);
      } catch {
        // never started
      }
      tm.waves.set(o, t);
    }
  }
  const sd = stepDurSec(bpm);
  const run = (series: Series, hz: number, to: AudioNode | AudioParam) => {
    const o = ctx.createOscillator();
    o.setPeriodicWave(waveOf(ctx, series));
    o.frequency.value = hz;
    if (to instanceof AudioParam) o.connect(to);
    else o.connect(to);
    o.start(t);
    o.onended = () => {
      o.disconnect();
      tm.waves.delete(o);
    };
    tm.waves.set(o, Number.POSITIVE_INFINITY);
  };
  const put = (p: AudioParam, v: number, when = t) => {
    p.cancelScheduledValues(when);
    p.setValueAtTime(v, when);
  };
  if (fx.halfOn) {
    const h = ensureHalf(chain, ctx);
    const win = halfWindowSec(fx.halfLen, bpm, beatsPerBar);
    const u0 = phaseOfStep(step, win / sd);
    const s = halfSeries(win);
    put(h.delay.delayTime, (win / 2) * s.lag.mean);
    put(h.depth.gain, win / 2);
    put(h.level.gain, s.level.mean);
    run(turnSeries(s.lag, u0), 1 / win, h.depth);
    run(turnSeries(s.level, u0), 1 / win, h.level.gain);
    if (u0 === 0) {
      put(tm.halfBypass.gain, 0);
      put(tm.halfEngDry.gain, 1);
      put(tm.halfEngWet.gain, 1);
    } else {
      // The slowed sound is made of what has played since its stretch began. Part-way through one there
      // is nothing yet to slow, so the track plays as it is until the next stretch begins.
      const on = t + (1 - u0) * win;
      const lead = Math.min(0.004, (on - t) / 2);
      put(tm.halfBypass.gain, 1);
      put(tm.halfEngDry.gain, 0);
      put(tm.halfEngWet.gain, 0);
      tm.halfBypass.gain.setValueAtTime(1, on - lead);
      tm.halfBypass.gain.linearRampToValueAtTime(0, on);
      tm.halfEngDry.gain.setValueAtTime(0, on - lead);
      tm.halfEngDry.gain.linearRampToValueAtTime(1, on);
      tm.halfEngWet.gain.setValueAtTime(1, on);
    }
  } else {
    put(tm.halfBypass.gain, 1);
    put(tm.halfEngDry.gain, 0);
    put(tm.halfEngWet.gain, 0);
  }
  if (fx.chopOn) {
    const pattern = chopPatternOf(fx.chopPattern);
    const rowSteps = pattern.beats * STEPS_PER_BEAT;
    const row = rowSteps * sd;
    const s = chopSeries(pattern, row, chopSmoothSec(fx.chopSmooth));
    if (!tm.chopBias) {
      tm.chopBias = ctx.createConstantSource();
      tm.chopBias.offset.value = 0;
      tm.chopBias.connect(tm.chopAmt);
      tm.chopBias.start();
      chain.runs.push(tm.chopBias);
    }
    put(tm.chopBias.offset, s.mean - 1);
    run(turnSeries(s, phaseOfStep(step, rowSteps)), 1 / row, tm.chopAmt);
    put(tm.chopEng.gain, 1);
  } else {
    put(tm.chopEng.gain, 0);
  }
  tm.key = clockKey(fx, bpm, beatsPerBar);
}

function buildChain(ctx: BaseAudioContext, buses: Buses, dest: AudioNode): TrackChain {
  const input = ctx.createGain();
  // The noise remover comes first, so everything after it works on the cleaned-up signal.
  const gate = buildGate(ctx, input);
  const hpf = biquad(ctx, "highpass", 10, 0.707);
  const eqLow = biquad(ctx, "lowshelf", 110);
  const eqMid = biquad(ctx, "peaking", 1400, 0.9);
  const eqHigh = biquad(ctx, "highshelf", 7500);
  gate.vca.connect(hpf);
  hpf.connect(eqLow);
  eqLow.connect(eqMid);
  eqMid.connect(eqHigh);
  // The de-esser sits after the EQ (a brighter EQ makes more "s") and before the compressor (which would bring it up).
  const deess = buildDeess(ctx, eqHigh);

  // Compressor on a dry/wet switch so "off" is a true bypass (no lookahead colour).
  const comp = ctx.createDynamicsCompressor();
  comp.knee.value = 12;
  comp.attack.value = 0.006;
  comp.release.value = 0.18;
  const compDry = ctx.createGain();
  const compWet = ctx.createGain();
  compWet.gain.value = 0;
  const compOut = ctx.createGain();
  deess.shelf.connect(compDry);
  compDry.connect(compOut);
  deess.shelf.connect(comp);
  comp.connect(compWet);
  compWet.connect(compOut);

  // Drive: a place with a straight path through it, like the four below; it is built when a track first switches it on (ensureDrive).
  const drive = slot(ctx, compOut);

  const filter = biquad(ctx, "lowpass", 18000, 0.707);
  drive.out.connect(filter);

  // Lo-fi, Toy, Cassette and Phaser: four places in a row, each a straight path until a track switches
  // its plugin on (ensureLofi, ensureToy, ensureTape, ensurePhaser). A track that never does pays for a
  // few gains and nothing else.
  const lofi = slot(ctx, filter);
  const toy = slot(ctx, lofi.out);
  const tape = slot(ctx, toy.out);
  const phaser = slot(ctx, tape.out);

  // Tremolo: a gain; the slow wave that moves it is made the first time it is wanted (ensureTrem).
  const tremGain = ctx.createGain();
  phaser.out.connect(tremGain);

  // Stereo chorus: two modulated delays panned apart, LFO in opposite phase.
  // fxSum is the dry sound plus the chorus; fxOut adds the width to it and is what the sends and the fader take.
  const fxSum = ctx.createGain();
  const fxOut = ctx.createGain();
  tremGain.connect(fxSum);
  const chorusWet = ctx.createGain();
  chorusWet.gain.value = 0;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.62;
  const chorusDepthL = ctx.createGain();
  const chorusDepthR = ctx.createGain();
  chorusDepthL.gain.value = 0;
  chorusDepthR.gain.value = 0;
  lfo.connect(chorusDepthL);
  lfo.connect(chorusDepthR);
  const dl = ctx.createDelay(0.08);
  dl.delayTime.value = 0.017;
  const dr = ctx.createDelay(0.08);
  dr.delayTime.value = 0.024;
  chorusDepthL.connect(dl.delayTime);
  chorusDepthR.connect(dr.delayTime);
  const pl = ctx.createStereoPanner();
  pl.pan.value = -0.85;
  const pr = ctx.createStereoPanner();
  pr.pan.value = 0.85;
  tremGain.connect(dl);
  tremGain.connect(dr);
  dl.connect(pl);
  dr.connect(pr);
  pl.connect(chorusWet);
  pr.connect(chorusWet);
  chorusWet.connect(fxSum);
  lfo.start();

  // Width joins here when a track first switches it on (ensureWidth).
  fxSum.connect(fxOut);

  // Half Speed and Chop keep time with the song, so their waves are started with it (clockStart) and the
  // gains here only say how much of each there is. Until a clock runs the sound passes untouched.
  const timeOut = ctx.createGain();
  const halfBypass = ctx.createGain();
  const halfEngDry = ctx.createGain();
  halfEngDry.gain.value = 0;
  const halfEngWet = ctx.createGain();
  halfEngWet.gain.value = 0;
  const halfMixDry = ctx.createGain();
  halfMixDry.gain.value = 0;
  const halfMixWet = ctx.createGain();
  halfMixWet.gain.value = 1;
  fxOut.connect(halfBypass);
  halfBypass.connect(timeOut);
  // (the two branches that share the sound between as-it-is and slowed are joined up by ensureHalf)
  halfEngDry.connect(halfMixDry);
  halfEngWet.connect(halfMixWet);
  const chopGain = ctx.createGain();
  timeOut.connect(chopGain);
  const chopAmt = ctx.createGain();
  chopAmt.gain.value = 0;
  const chopEng = ctx.createGain();
  chopEng.gain.value = 0;
  chopAmt.connect(chopEng);
  chopEng.connect(chopGain.gain);
  const timed = chopGain;

  // Tempo delay with a damped feedback loop.
  const delaySend = ctx.createGain();
  delaySend.gain.value = 0;
  const delay = ctx.createDelay(2);
  delay.delayTime.value = 0.3;
  const delayFb = ctx.createGain();
  delayFb.gain.value = 0.35;
  const delayTone = biquad(ctx, "lowpass", 4200, 0.5);
  timed.connect(delaySend);
  delaySend.connect(delay);
  delay.connect(delayTone);
  delayTone.connect(delayFb);
  delayFb.connect(delay);

  const volume = ctx.createGain();
  const autoVol = ctx.createGain();
  const panner = ctx.createStereoPanner();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  // Compare: everything the rack makes goes through `rackOut`; `rackDry` is the sound as it came in.
  // One of the two is up. The rack keeps running while it is not heard, so switching back is instant.
  const rackOut = ctx.createGain();
  const rackDry = ctx.createGain();
  rackDry.gain.value = 0;
  timed.connect(rackOut);
  delayTone.connect(rackOut);
  rackOut.connect(volume);
  // (the dry path is joined up the first time Compare is used: see applyChainParams)
  volume.connect(autoVol);
  autoVol.connect(panner);
  panner.connect(dest);
  autoVol.connect(analyser);
  // the reverbs are fed from here, so that they can be shut with the rack whatever a lane is doing to them
  const sendTap = ctx.createGain();
  autoVol.connect(sendTap);

  const sends = {} as Record<ReverbType, GainNode>;
  for (const type of REVERBS) {
    const s = ctx.createGain();
    s.gain.value = 0;
    sendTap.connect(s);
    s.connect(buses.reverb[type]);
    sends[type] = s;
  }

  return {
    input,
    gate,
    deess,
    dyn: { gateOn: false, deessCut: 0, compOn: false },
    hpf,
    eqLow,
    eqMid,
    eqHigh,
    comp,
    compDry,
    compWet,
    drive,
    driveNodes: null,
    filter,
    chorusWet,
    chorusDepthL,
    chorusDepthR,
    lofi,
    lofiNodes: null,
    phaser,
    phaserNodes: null,
    tremGain,
    tremNodes: null,
    fxSum,
    fxOut,
    widthNodes: null,
    toy,
    toyNodes: null,
    tape,
    tapeNodes: null,
    rackOut,
    rackDry,
    rackDryWired: false,
    sendTap,
    time: { src: fxOut, timeOut, halfBypass, halfEngDry, halfEngWet, halfMixDry, halfMixWet, half: null, chopGain, chopAmt, chopEng, chopBias: null, waves: new Map(), key: "" },
    delay,
    delayFb,
    delaySend,
    volume,
    autoVol,
    panner,
    analyser,
    sends,
    open: [],
    runs: [lfo],
    autoKey: "",
    meter: new Float32Array(analyser.fftSize),
  };
}

// ---------------------------------------------------------------------------
// Automation: a lane with points takes its parameter over from the knob.

/** Take a channel strip out for good. What runs by itself in it is stopped, or it would go on being worked out unheard. */
function dropChain(chain: TrackChain) {
  for (const n of [...chain.runs, ...chain.time.waves.keys()]) {
    try {
      n.stop();
    } catch {
      /* never started, or over already */
    }
    n.disconnect();
  }
  chain.input.disconnect();
  chain.panner.disconnect();
  chain.sendTap.disconnect();
}

interface AutoTarget {
  param: AudioParam;
  /** lane value 0..1 → what the audio parameter wants */
  map: (v: number) => number;
  points: AutoPoint[];
}

function autoTargets(chain: TrackChain, track: DawTrack): AutoTarget[] {
  const out: AutoTarget[] = [];
  const add = (id: AutoParam, param: AudioParam, map: (v: number) => number) => {
    const points = autoPoints(track, id);
    if (points.length) out.push({ param, map, points });
  };
  add("volume", chain.autoVol.gain, faderGain);
  add("pan", chain.panner.pan, (v) => clamp(v * 2 - 1, -1, 1));
  add("cutoff", chain.filter.frequency, cutoffHz);
  add("reverb", chain.sends[track.fx.reverbType].gain, (v) => v * 0.95);
  add("delay", chain.delaySend.gain, (v) => v * 0.9);
  return out;
}

function autoKeyOf(track: DawTrack): string {
  return AUTO_PARAMS.filter((a) => isAutomated(track, a.id))
    .map((a) => (a.id === "reverb" ? `reverb:${track.fx.reverbType}` : a.id))
    .join(",");
}

/** Forget everything scheduled on the parameters a lane can drive (a lane appeared, went, or moved to another reverb). */
function autoRelease(chain: TrackChain, t: number) {
  const params = [chain.autoVol.gain, chain.panner.pan, chain.filter.frequency, chain.delaySend.gain, ...REVERBS.map((type) => chain.sends[type].gain)];
  for (const param of params) {
    const now = param.value;
    param.cancelScheduledValues(t);
    param.setValueAtTime(now, t);
  }
}

/** Hold every automated parameter at its value for `step` from time `t`, dropping whatever was scheduled after. */
function autoPin(chain: TrackChain, track: DawTrack, step: number, t: number) {
  for (const a of autoTargets(chain, track)) {
    const v = a.map(autoValueAt(a.points, step) ?? 0);
    a.param.cancelScheduledValues(t);
    a.param.setValueAtTime(v, t);
  }
}

/**
 * Schedule the lanes across [from, to) steps, `t0` being the time of `from`.
 * Straight lines run between breakpoints; `grain` adds anchors in between so
 * curved mappings (the fader law, the filter's log scale) stay true over
 * long stretches — live playback asks in short windows and needs none.
 */
function autoRamp(chain: TrackChain, track: DawTrack, from: number, to: number, t0: number, sd: number, grain = Number.POSITIVE_INFINITY) {
  if (to <= from) return;
  for (const a of autoTargets(chain, track)) {
    const stops: number[] = [];
    for (const p of a.points) if (p.step > from + 1e-6 && p.step < to - 1e-6) stops.push(p.step);
    stops.push(to);
    let prev = from;
    for (const stop of stops) {
      const va = autoValueAt(a.points, prev) ?? 0;
      const vb = autoValueAt(a.points, stop) ?? 0;
      if (Number.isFinite(grain) && Math.abs(vb - va) > 1e-6) {
        const pieces = Math.min(4000, Math.ceil((stop - prev) / grain));
        for (let k = 1; k < pieces; k++) {
          const s = prev + ((stop - prev) * k) / pieces;
          a.param.linearRampToValueAtTime(a.map(autoValueAt(a.points, s) ?? 0), t0 + (s - from) * sd);
        }
      }
      a.param.linearRampToValueAtTime(a.map(vb), t0 + (stop - from) * sd);
      prev = stop;
    }
  }
}

function applyChainParams(chain: TrackChain, track: DawTrack, audible: boolean, bpm: number, ctx: BaseAudioContext, instant = false, rackOff = false) {
  const t = ctx.currentTime;
  const tc = instant ? 0.0001 : 0.02;
  const set = (p: AudioParam, v: number) => {
    if (instant) p.setValueAtTime(v, t);
    else p.setTargetAtTime(v, t, tc);
  };
  const fx = track.fx;
  // Compare: the track as it came in, with its fader and pan, and nothing of the rack
  if (rackOff && !chain.rackDryWired) {
    chain.input.connect(chain.rackDry);
    chain.rackDry.connect(chain.volume);
    chain.rackDryWired = true;
  }
  set(chain.rackOut.gain, rackOff ? 0 : 1);
  set(chain.rackDry.gain, rackOff ? 1 : 0);
  set(chain.sendTap.gain, rackOff ? 0 : 1);
  const auto = (id: AutoParam) => isAutomated(track, id);
  // An automated parameter belongs to its lane (autoPin / autoRamp); the knob is left out of it.
  set(chain.volume.gain, audible ? (auto("volume") ? 1 : faderGain(track.volume)) : 0);
  if (!auto("volume")) set(chain.autoVol.gain, 1);
  if (!auto("pan")) set(chain.panner.pan, clamp(track.pan, -1, 1));
  // Noise remover. Switched on while the song plays, its detector needs a moment to hear the track
  // before the channel is handed to it, or the sound would dip for an instant.
  const gateSince = wireDetector(chain.gate.det, fx.gateOn) && !instant ? t + 0.06 : t;
  const setGate = (p: AudioParam, v: number) => {
    if (instant) p.setValueAtTime(v, t);
    else p.setTargetAtTime(v, gateSince, tc);
  };
  set(chain.gate.pre.gain, 0.5 / (Math.pow(10, gateThresholdDb(fx.gateAmt) / 20) * MEAN_OF_PEAK));
  set(chain.gate.fb.gain, fx.gateOn ? Math.pow(0.1, 0.01 / gateFadeSec(fx.gateFade)) : 0);
  setGate(chain.gate.depth.gain, fx.gateOn ? 1 - GATE_FLOOR : 0);
  setGate(chain.gate.vca.gain, fx.gateOn ? GATE_FLOOR : 1);
  // EQ; switched off it is flat, with its settings kept.
  const cutOn = fx.eqOn && fx.lowCut >= 0.01;
  set(chain.hpf.frequency, cutOn ? lowCutHz(fx.lowCut) : 10);
  set(chain.hpf.Q, cutOn ? 0.707 : FLAT_Q);
  set(chain.eqLow.gain, fx.eqOn ? fx.eqLow * 12 : 0);
  set(chain.eqMid.gain, fx.eqOn ? fx.eqMid * 12 : 0);
  set(chain.eqHigh.gain, fx.eqOn ? fx.eqHigh * 12 : 0);
  // De-esser.
  wireDetector(chain.deess.det, fx.deessOn);
  const ess = deessHz(fx.deessTone);
  set(chain.deess.hp.frequency, ess);
  set(chain.deess.shelf.frequency, ess * 0.85);
  set(chain.deess.pre.gain, 0.5 / (Math.pow(10, deessThresholdDb(fx.deessAmt) / 20) * MEAN_OF_PEAK));
  set(chain.deess.depth.gain, fx.deessOn ? -deessMaxCutDb(fx.deessAmt) : 0);
  chain.dyn.gateOn = fx.gateOn;
  chain.dyn.deessCut = fx.deessOn ? deessMaxCutDb(fx.deessAmt) : 0;
  chain.dyn.compOn = fx.compOn;
  const compThreshold = -10 - fx.compAmt * 28;
  const compRatio = 2 + fx.compAmt * 8;
  set(chain.compDry.gain, fx.compOn ? 0 : 1);
  set(chain.compWet.gain, fx.compOn ? 1 : 0);
  set(chain.comp.threshold, compThreshold);
  set(chain.comp.ratio, compRatio);
  // Drive. A small turn of the knob moves the lane that sounds; a jump, as from one preset to another, goes to the other lane.
  if (fx.driveOn) {
    const d = ensureDrive(chain, ctx);
    const key = Math.round(fx.driveAmt * 40);
    let lane = d.lanes[d.at];
    const fresh = lane.key < 0;
    if (!fresh && Math.abs(key - lane.key) > 2) {
      d.at = d.at === 0 ? 1 : 0;
      lane = d.lanes[d.at];
    }
    const moves = !fresh && lane.key >= 0 && Math.abs(key - lane.key) <= 2;
    if (lane.key !== key) {
      lane.key = key;
      lane.shaper.curve = driveCurve(fx.driveAmt);
    }
    // a lane that isn't heard yet is ready before it comes up
    const put = (q: AudioParam, v: number) => (moves ? set(q, v) : q.setValueAtTime(v, t));
    put(lane.pre.gain, DRIVE_PRE(fx.driveAmt));
    put(lane.post.gain, driveTrim(fx.driveAmt));
    if (instant || fresh) for (const l of d.lanes) l.up.gain.setValueAtTime(l === lane ? 1 : 0, t);
    else for (const l of d.lanes) set(l.up.gain, l === lane ? 1 : 0);
  }
  set(chain.drive.dry.gain, fx.driveOn ? 0 : 1);
  set(chain.drive.wet.gain, fx.driveOn ? 1 : 0);
  // A lane on the cutoff keeps driving the filter; the switch only bypasses the knobs. Open (or off),
  // the filter is parked at the top of what the context can carry with no bump under it: until
  // 1.103.0 an "open" filter sat at 18 kHz and lifted the top octave by a decibel or so.
  const filterOut = !auto("cutoff") && (!fx.filterOn || (fx.cutoff > 0.995 && fx.reso < 0.01));
  if (!auto("cutoff")) set(chain.filter.frequency, filterOut ? ctx.sampleRate * 0.49 : cutoffHz(fx.cutoff));
  set(chain.filter.Q, filterOut ? FLAT_Q : 0.707 + fx.reso * 12);
  // The plugins below are built the first time a track switches them on. Off, the sound takes the
  // straight path through their place in the chain, and nothing of theirs is running.
  // Lo-fi: all of the sound goes through the staircase, which is rebuilt only when its amount has changed
  if (fx.crushOn) {
    const n = ensureLofi(chain, ctx);
    const key = Math.round(fx.crushAmt * 200);
    if (n.key !== key) {
      n.key = key;
      n.crush.curve = crushCurve(fx.crushAmt);
    }
    set(n.tone.frequency, Math.min(crushToneHz(fx.crushAmt), ctx.sampleRate * 0.49));
  }
  set(chain.lofi.dry.gain, fx.crushOn ? 0 : 1);
  set(chain.lofi.wet.gain, fx.crushOn ? 1 : 0);
  // Phaser: the dry sound beside the swept copy, the two scaled so that in step they come to what went in
  if (fx.phaserOn) {
    const n = ensurePhaser(chain, ctx);
    set(n.depth.gain, 500 + fx.phaserAmt * 1500);
    set(n.lfo.frequency, phaserRateHz(fx.phaserRate));
  }
  const phTrim = fx.phaserOn ? phaserTrim(fx.phaserAmt) : 1;
  set(chain.phaser.dry.gain, phTrim);
  set(chain.phaser.wet.gain, fx.phaserOn ? phaserWetOf(fx.phaserAmt) * phTrim : 0);
  // Tremolo: dips from full level down by `trem`, never above full
  const trem = fx.tremOn ? tremDip(fx.tremAmt) : 0;
  if (fx.tremOn) {
    const n = ensureTrem(chain, ctx);
    set(n.depth.gain, trem / 2);
    set(n.lfo.frequency, tremRateHz(fx.tremRate));
  } else if (chain.tremNodes) {
    set(chain.tremNodes.depth.gain, 0);
  }
  set(chain.tremGain.gain, 1 - trem / 2);
  // Toy: built the first time it is switched on; off, the sound takes the straight path
  if (fx.toyOn) {
    const n = ensureToy(chain, ctx);
    const top = ctx.sampleRate * 0.49;
    set(n.low.frequency, toyLowHz(fx.toyTone));
    set(n.peak.frequency, Math.min(toyPeakHz(fx.toyTone), top));
    set(n.top.frequency, Math.min(toyTopHz(fx.toyTone), top));
  }
  const toy = toyMix(fx.toyAmt);
  set(chain.toy.dry.gain, fx.toyOn ? toy.dry : 1);
  set(chain.toy.wet.gain, fx.toyOn ? toy.wet : 0);
  // Cassette: all of the sound goes through the tape
  if (fx.tapeOn) {
    const n = ensureTape(chain, ctx);
    const satKey = Math.round(fx.tapeAge * 100);
    if (n.satKey !== satKey) {
      n.satKey = satKey;
      n.sat.curve = tapeCurve(fx.tapeAge);
    }
    set(n.bump.gain, tapeBumpDb(fx.tapeAge));
    set(n.tone.frequency, Math.min(tapeToneHz(fx.tapeAge), ctx.sampleRate * 0.49));
    const wow = tapeWowSec(fx.tapeWobble);
    set(n.wow1.gain, wow * 0.6);
    set(n.wow2.gain, wow * 0.4);
    set(n.flutter.gain, tapeFlutterSec(fx.tapeWobble));
    set(n.hiss.gain, tapeHissGain(fx.tapeHiss));
  }
  set(chain.tape.dry.gain, fx.tapeOn ? 0 : 1);
  set(chain.tape.wet.gain, fx.tapeOn ? 1 : 0);
  // Half Speed and Chop: how much of each. When they run is the clock's business (clockStart).
  const halfMix = clamp(fx.halfMix, 0, 1);
  set(chain.time.halfMixDry.gain, 1 - halfMix);
  set(chain.time.halfMixWet.gain, halfMix);
  set(chain.time.chopAmt.gain, fx.chopOn ? chopDepth(fx.chopDepth) : 0);
  // Width
  if (fx.widthOn) {
    const n = ensureWidth(chain, ctx);
    const wide = widthSide(fx.widthAmt);
    set(n.l.gain, wide);
    set(n.r.gain, -wide);
  } else if (chain.widthNodes) {
    set(chain.widthNodes.l.gain, 0);
    set(chain.widthNodes.r.gain, 0);
  }
  set(chain.chorusWet.gain, fx.chorusOn ? 0.15 + fx.chorusAmt * 0.55 : 0);
  const depth = fx.chorusOn ? 0.0012 + fx.chorusAmt * 0.004 : 0;
  set(chain.chorusDepthL.gain, depth);
  set(chain.chorusDepthR.gain, -depth);
  set(chain.delay.delayTime, clamp(delaySteps(fx.delayDiv) * stepDurSec(bpm), 0.02, 1.95));
  set(chain.delayFb.gain, clamp(fx.delayFb, 0, 0.9));
  if (!auto("delay")) set(chain.delaySend.gain, fx.delayOn ? fx.delayAmt * 0.9 : 0);
  for (const type of REVERBS) {
    if (auto("reverb") && fx.reverbType === type) continue; // the lane drives the chosen space
    set(chain.sends[type].gain, !auto("reverb") && fx.reverbOn && fx.reverbType === type ? fx.reverbAmt * 0.95 : 0);
  }
}

/** Output limiter threshold in dBFS. */
const LIMIT_DB = -1.5;

/**
 * How late a sound leaves the master channel, in seconds: its two compressors look 6 ms ahead each, and the filters of
 * the oversampled clipper hold on to 192 samples. Measured on whole mixes in Chrome (1.112.0): 16 ms at 48 kHz.
 */
export function masterDelaySec(sampleRate: number): number {
  return 0.012 + 192 / sampleRate;
}

/**
 * How much louder the master channel makes a voice, for the live voice that doesn't go through it. Its compressor adds
 * make-up gain that a voice at a singing level gets about half of (measured across the presets: 0.44 to 0.57).
 */
export function liveVoiceGain(preset: Pick<MasterPreset, "threshold" | "ratio" | "push">, volume: number): number {
  return dbToGain(0.5 * (autoMakeupDb(preset.threshold, preset.ratio) + preset.push)) * masterGain(volume);
}

interface MasterChain {
  input: GainNode;
  low: BiquadFilterNode;
  mid: BiquadFilterNode;
  high: BiquadFilterNode;
  same: [GainNode, GainNode];
  cross: [GainNode, GainNode];
  comp: DynamicsCompressorNode;
  push: GainNode;
  volume: GainNode;
  analysers: [AnalyserNode, AnalyserNode];
  meter: Float32Array<ArrayBuffer>;
}

function buildMaster(ctx: BaseAudioContext, dest: AudioNode): MasterChain {
  const input = ctx.createGain();
  input.channelCount = 2;
  input.channelCountMode = "explicit";
  const low = biquad(ctx, "lowshelf", 100);
  const mid = biquad(ctx, "peaking", 2500, 0.7);
  const high = biquad(ctx, "highshelf", 9000);
  input.connect(low);
  low.connect(mid);
  mid.connect(high);

  // Width as a mid/side matrix: L' = aL + bR, R' = bL + aR.
  const split = ctx.createChannelSplitter(2);
  const merge = ctx.createChannelMerger(2);
  const same: [GainNode, GainNode] = [ctx.createGain(), ctx.createGain()];
  const cross: [GainNode, GainNode] = [ctx.createGain(), ctx.createGain()];
  cross[0].gain.value = 0;
  cross[1].gain.value = 0;
  high.connect(split);
  split.connect(same[0], 0);
  same[0].connect(merge, 0, 0);
  split.connect(cross[0], 1);
  cross[0].connect(merge, 0, 0);
  split.connect(cross[1], 0);
  cross[1].connect(merge, 0, 1);
  split.connect(same[1], 1);
  same[1].connect(merge, 0, 1);

  const comp = ctx.createDynamicsCompressor();
  comp.knee.value = 10;
  const push = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = LIMIT_DB;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.09;
  const pre = ctx.createGain();
  // 0.5 is the soft clipper's input scale; the rest cancels the limiter's own make-up gain
  pre.gain.value = 0.5 * dbToGain(-autoMakeupDb(LIMIT_DB, 20));
  const clip = ctx.createWaveShaper();
  clip.curve = softClipCurve();
  clip.oversample = "4x";
  // The master fader sits before the limiter: turning it up pushes into the
  // limiter instead of past the ceiling, so the output never clips.
  const volume = ctx.createGain();
  merge.connect(comp);
  comp.connect(push);
  push.connect(volume);
  volume.connect(limiter);
  limiter.connect(pre);
  pre.connect(clip);
  clip.connect(dest);

  const mSplit = ctx.createChannelSplitter(2);
  const analysers: [AnalyserNode, AnalyserNode] = [ctx.createAnalyser(), ctx.createAnalyser()];
  analysers[0].fftSize = 1024;
  analysers[1].fftSize = 1024;
  clip.connect(mSplit);
  mSplit.connect(analysers[0], 0);
  mSplit.connect(analysers[1], 1);

  return { input, low, mid, high, same, cross, comp, push, volume, analysers, meter: new Float32Array(1024) };
}

function applyMaster(m: MasterChain, preset: MasterPreset, volume: number, ctx: BaseAudioContext, instant = false) {
  const t = ctx.currentTime;
  const set = (p: AudioParam, v: number) => {
    if (instant) p.setValueAtTime(v, t);
    else p.setTargetAtTime(v, t, 0.03);
  };
  set(m.low.gain, preset.low);
  set(m.mid.gain, preset.mid);
  set(m.high.gain, preset.high);
  const a = (1 + preset.width) / 2;
  const b = (1 - preset.width) / 2;
  set(m.same[0].gain, a);
  set(m.same[1].gain, a);
  set(m.cross[0].gain, b);
  set(m.cross[1].gain, b);
  set(m.comp.threshold, preset.threshold);
  set(m.comp.ratio, Math.max(1, preset.ratio));
  set(m.comp.attack, preset.attack);
  set(m.comp.release, preset.release);
  set(m.push.gain, dbToGain(preset.push));
  set(m.volume.gain, masterGain(volume));
}

// ---------------------------------------------------------------------------
// Instruments

interface Voice {
  /** begin the release phase at `when` */
  release: (when: number) => void;
  /** fast fade (transport stop / voice steal) */
  kill: (when: number) => void;
  started: number;
}

function startVoice(
  ctx: BaseAudioContext,
  out: AudioNode,
  patch: SynthPatch,
  knobs: DawSynthKnobs,
  midi: number,
  when: number,
  velocity: number,
  holdSec: number | null,
  glide?: { fromFreq: number; sec: number },
): Voice {
  const freq = midiToFreq(midi);
  const vel = clamp(velocity, 0.05, 1);
  const toneMult = Math.pow(2, (clamp(knobs.tone, 0, 1) - 0.6) * 4);
  const relSec = Math.max(0.02, patch.amp.r * (clamp(knobs.release, 0.05, 2) / 0.3));
  const attack = Math.max(0.0015, patch.amp.a + clamp(knobs.attack, 0, 0.4));
  const peak = patch.gain * (0.3 + 0.7 * Math.pow(vel, 1.4));

  const filter = ctx.createBiquadFilter();
  filter.type = patch.filter.type;
  filter.Q.value = patch.filter.q;
  const nyq = ctx.sampleRate * 0.45;
  const base = clamp(patch.filter.freq * toneMult * Math.pow(freq / 261.63, patch.filter.track) * (0.75 + 0.4 * vel), 50, nyq);
  const top = clamp(base * Math.pow(2, patch.filter.env), 50, nyq);
  if (patch.filter.env > 0.01) {
    const settle = base + (top - base) * clamp(patch.fenv.s, 0, 1);
    if (patch.fenv.a > 0.004) {
      filter.frequency.setValueAtTime(base, when);
      filter.frequency.linearRampToValueAtTime(top, when + patch.fenv.a);
      filter.frequency.setTargetAtTime(settle, when + patch.fenv.a, Math.max(0.01, patch.fenv.d / 3));
    } else {
      filter.frequency.setValueAtTime(top, when);
      filter.frequency.setTargetAtTime(settle, when, Math.max(0.01, patch.fenv.d / 3));
    }
  } else {
    filter.frequency.setValueAtTime(base, when);
  }

  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0, when);
  amp.gain.linearRampToValueAtTime(peak, when + attack);
  amp.gain.setTargetAtTime(peak * clamp(patch.amp.s, 0, 1), when + attack, Math.max(0.01, patch.amp.d / 3));
  const gate = ctx.createGain();
  gate.gain.setValueAtTime(1, when);
  if (patch.drive && patch.drive > 0.01) {
    const sh = ctx.createWaveShaper();
    sh.curve = driveCurve(patch.drive);
    filter.connect(sh);
    sh.connect(amp);
  } else {
    filter.connect(amp);
  }
  amp.connect(gate);
  gate.connect(out);

  const sources: (OscillatorNode | AudioBufferSourceNode)[] = [];
  let vibGain: GainNode | null = null;
  if (patch.vibrato && patch.vibrato.cents > 0) {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = patch.vibrato.rate;
    vibGain = ctx.createGain();
    vibGain.gain.setValueAtTime(0, when);
    vibGain.gain.setValueAtTime(0, when + patch.vibrato.delay);
    vibGain.gain.linearRampToValueAtTime(patch.vibrato.cents, when + patch.vibrato.delay + 0.25);
    lfo.connect(vibGain);
    lfo.start(when);
    sources.push(lfo);
  }

  for (const def of patch.oscs) {
    const og = ctx.createGain();
    og.gain.value = def.gain;
    og.connect(filter);
    if (def.wave === "noise") {
      const n = ctx.createBufferSource();
      n.buffer = noiseBuffer(ctx);
      n.loop = true;
      n.connect(og);
      n.start(when, Math.random() * 1.5);
      sources.push(n);
      continue;
    }
    const o = ctx.createOscillator();
    o.type = def.wave;
    const f = freq * (def.ratio ?? 1);
    o.detune.value = (def.detune ?? 0) + knobs.detune;
    if (glide && glide.sec > 0.005 && glide.fromFreq > 0) {
      // 808-style slide: start on the previous note's pitch and ramp to
      // this one. The patch's own pitch drop is skipped — the slide IS
      // the pitch movement for this note.
      o.frequency.setValueAtTime(glide.fromFreq * (def.ratio ?? 1), when);
      o.frequency.exponentialRampToValueAtTime(f, when + glide.sec);
    } else if (patch.pitchEnv) {
      o.frequency.setValueAtTime(f * Math.pow(2, patch.pitchEnv.semis / 12), when);
      o.frequency.exponentialRampToValueAtTime(f, when + patch.pitchEnv.time);
    } else {
      o.frequency.setValueAtTime(f, when);
    }
    if (vibGain) vibGain.connect(o.detune);
    if (def.fm) {
      const mod = ctx.createOscillator();
      const mf = f * def.fm.ratio;
      mod.frequency.setValueAtTime(mf, when);
      const mg = ctx.createGain();
      const dev = def.fm.index * mf * (0.55 + 0.6 * vel);
      mg.gain.setValueAtTime(dev, when);
      mg.gain.setTargetAtTime(dev * 0.12, when, Math.max(0.01, def.fm.decay / 3));
      mod.connect(mg);
      mg.connect(o.frequency);
      mod.start(when);
      sources.push(mod);
    }
    o.connect(og);
    o.start(when);
    sources.push(o);
  }

  let done = false;
  const stopAll = (at: number) => {
    for (const s of sources) {
      try {
        s.stop(at);
      } catch {
        /* already stopped */
      }
    }
  };
  const release = (at: number) => {
    if (done) return;
    done = true;
    const t = Math.max(at, when + 0.005);
    gate.gain.setValueAtTime(1, t);
    gate.gain.setTargetAtTime(0, t, relSec / 4);
    stopAll(t + relSec * 1.6 + 0.05);
  };
  const kill = (at: number) => {
    done = true;
    try {
      gate.gain.cancelScheduledValues(at);
      gate.gain.setTargetAtTime(0, at, 0.012);
    } catch {
      /* context closed */
    }
    stopAll(at + 0.1);
  };
  if (holdSec !== null) release(when + Math.max(0.02, holdSec));
  return { release, kill, started: when };
}

/** Pads are rendered near full scale; this leaves a kit about 6 dB of headroom on its channel. */
const DRUM_TRIM = 0.5;

function drumGain(velocity: number): number {
  return DRUM_TRIM * (0.2 + 0.8 * Math.pow(clamp(velocity, 0.05, 1), 1.5));
}

function playDrum(ctx: BaseAudioContext, chain: TrackChain, kit: KitBuffers | undefined, drum: DrumId, when: number, velocity: number) {
  const buf = kit?.get(drum);
  if (!buf) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const g = ctx.createGain();
  g.gain.setValueAtTime(drumGain(velocity), when);
  src.connect(g);
  g.connect(chain.input);
  src.start(when);
  const chokes = DRUM_CHOKES[drum];
  if (chokes && chokes.length) {
    for (const v of chain.open) {
      if (chokes.includes(v.drum) && v.at < when - 0.002) v.gain.gain.setTargetAtTime(0, when, 0.012);
    }
  }
  if (drum === "ohat" || drum === "crash" || drum === "ride") {
    chain.open.push({ drum, gain: g, at: when });
    if (chain.open.length > 12) chain.open.splice(0, chain.open.length - 12);
  }
}

interface ActiveSource {
  src: AudioBufferSourceNode;
  gain: GainNode;
}

/** A take that is sounding, or about to: what is played from where, so it can be changed for another version of itself on the way. */
interface PlayingTake extends ActiveSource {
  trackId: string;
  region: AudioRegion;
  buf: AudioBuffer;
  /** context time it starts at, and how far into the region that is */
  when: number;
  skipSec: number;
}

function startAudioRegion(
  ctx: BaseAudioContext,
  chain: TrackChain,
  buf: AudioBuffer,
  region: AudioRegion,
  when: number,
  skipSec: number,
): ActiveSource | null {
  const rate = transposeRate(region.transpose);
  const total = region.dur / rate; // seconds on the timeline
  const left = total - skipSec;
  if (left <= 0.004) return null;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const g = ctx.createGain();
  const level = clamp(region.gain, 0, 2);
  const t0 = when - skipSec; // where the region's own time 0 falls
  const fin = Math.max(0.004, Math.min(region.fadeIn, total));
  const fout = Math.max(0.004, Math.min(region.fadeOut, total));
  const end = t0 + total;
  if (skipSec < fin) {
    g.gain.setValueAtTime(level * (skipSec / fin), when);
    g.gain.linearRampToValueAtTime(level, t0 + fin);
  } else {
    g.gain.setValueAtTime(level, when);
  }
  const foutStart = Math.max(when, end - fout);
  g.gain.setValueAtTime(level * clamp((end - foutStart) / fout, 0, 1), foutStart);
  g.gain.linearRampToValueAtTime(0, end);
  src.connect(g);
  g.connect(chain.input);
  src.start(when, clamp(region.offset + skipSec * rate, 0, Math.max(0, buf.duration - 0.001)), left * rate);
  return { src, gain: g };
}

function reverseBuffer(ctx: BaseAudioContext, buf: AudioBuffer): AudioBuffer {
  const out = ctx.createBuffer(buf.numberOfChannels, buf.length, buf.sampleRate);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const src = buf.getChannelData(c);
    const dst = out.getChannelData(c);
    for (let i = 0, n = src.length; i < n; i++) dst[i] = src[n - 1 - i];
  }
  return out;
}

function click(ctx: BaseAudioContext, out: AudioNode, when: number, accent: boolean) {
  const o = ctx.createOscillator();
  o.type = "square";
  o.frequency.setValueAtTime(accent ? 1760 : 1175, when);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(accent ? 0.34 : 0.22, when + 0.001);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.045);
  o.connect(g);
  g.connect(out);
  o.start(when);
  o.stop(when + 0.06);
}

// ---------------------------------------------------------------------------
// Offline render (mixdown + stems)

export interface RenderOptions {
  /** steps; defaults to the whole song */
  fromStep?: number;
  toStep?: number;
  /** seconds of tail left for reverb/delay to ring out */
  tailSec?: number;
  sampleRate?: number;
  /** render only this track (stems) */
  soloTrackId?: string;
  /** skip the mastering preset (stems / raw bounce) — the safety limiter always stays */
  raw?: boolean;
}

// ---------------------------------------------------------------------------
// Live engine

export interface RecordedTake {
  buffer: AudioBuffer;
  wav: Blob;
  durationSec: number;
  /** how long was sung, before it was made to fit */
  heardSec: number;
}

/** What AutoPitch should do on a track, or null when it is off (or the track isn't audio). */
export function tuneParamsFor(p: Pick<DawProject, "root" | "scale">, track: DawTrack): TuneParams | null {
  if (track.kind !== "audio" || !track.fx.tuneOn) return null;
  const root = ((Math.round(p.root) % 12) + 12) % 12;
  // Notes picked by hand go to the tuner as steps above the key note, like a scale of their own.
  const picked = track.fx.tuneNotes & 0xfff ? tunePitchClasses(track.fx, root, p.scale).map((pc) => (pc - root + 12) % 12).sort((a, b) => a - b) : null;
  const params: TuneParams = {
    root,
    scale: picked ?? (track.fx.tuneKey === "chromatic" ? null : SCALES[p.scale].intervals),
    strength: clamp(track.fx.tuneAmt, 0, 1),
    speedSec: tuneSpeedSec(track.fx.tuneSpeed),
    style: track.fx.tuneStyle,
  };
  if (track.fx.tuneDetune) params.detuneCents = clamp(track.fx.tuneDetune, -50, 50);
  return params;
}

interface TuneJob {
  signal: { aborted: boolean };
  progress: number;
  done: Promise<void>;
}

type LegacyWindow = Window & { webkitAudioContext?: typeof AudioContext };
type AudioSessionNav = Navigator & { audioSession?: { type: string } };

export class DawEngine {
  private ctx: AudioContext | null = null;
  private master: MasterChain | null = null;
  private buses: Buses | null = null;
  /** what the master channel feeds: the speakers, or the place where the live voice joins it (joinUp) */
  private out: GainNode | null = null;
  private join: GainNode | null = null;
  private clickOut: GainNode | null = null;
  private chains = new Map<string, TrackChain>();
  /** tracks being heard without their rack (Compare) */
  private rackOff = new Set<string>();
  private project: DawProject | null = null;
  /** decoded clips by clip id */
  readonly buffers = new Map<string, AudioBuffer>();
  private reversed = new Map<string, AudioBuffer>();
  /** AutoPitch results by `${clipId}|${tune key}` */
  private tuned = new Map<string, AudioBuffer>();
  /** the last finished tuning of each take on a track, by `${trackId}|${clipId}`: it plays on until the next one is ready */
  private lastTuned = new Map<string, string>();
  /** what AutoPitch hears in a clip, whatever it is set to: listened to once, by clip id */
  private heard = new Map<string, HeardTake>();
  private tuneJobs = new Map<string, TuneJob>();
  private tuneQueue: Promise<void> = Promise.resolve();
  /** fired when a take starts, progresses or finishes tuning (for the "Tuning…" line) */
  onTuneChange: (() => void) | null = null;
  private kits = new Map<string, KitBuffers>();

  playing = false;
  /** playhead while stopped */
  private restStep = 0;
  private timer: number | null = null;
  private anchors: { time: number; step: number }[] = [];
  private schedStep = 0;
  /** Last scheduled note per keys track, for 808 glide (pitch + end step). */
  private glidePrev = new Map<string, { pitch: number; end: number }>();
  private prerollUntil = 0;
  private activeSources = new Set<PlayingTake>();
  private voices = new Set<Voice>();
  private liveVoices = new Map<string, Voice>();
  /** keep rolling past the end of the song (recording) and ignore the loop */
  private holdOpen = false;
  /** fired when playback reaches the end of the song on its own */
  onAutoStop: (() => void) | null = null;

  // the microphone: open while something wants it
  private stream: MediaStream | null = null;
  private wants = new Set<"record" | "hear">();
  private opening: Promise<void> | null = null;
  private inputNode: MediaStreamAudioSourceNode | null = null;
  /** how loud the microphone comes in: everything that listens to it is behind this */
  private micGain: GainNode | null = null;
  private micLevel = 1;
  private micId = "";
  private worklet: AudioWorkletNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private inputAnalyser: AnalyserNode | null = null;
  /** the microphone was taken away: unplugged, or another app has it */
  onInputLost: (() => void) | null = null;
  // hear myself: microphone, AutoPitch, then a channel strip of its own with the effects of the track
  private hear: { trackId: string; chain: TrackChain; gate: GainNode; out: GainNode; tuner: AudioWorkletNode | null; tuneKey: string } | null = null;
  private hearFor: string | null = null;
  private tunerReady: Promise<boolean> | null = null;
  /** the note the live voice is being pulled to right now (MIDI), 0 when there is none */
  liveNote = 0;
  private inputMeter: Float32Array<ArrayBuffer> = new Float32Array(2048);
  private inputBands: Float32Array<ArrayBuffer> = new Float32Array(0);
  private workletReady: Promise<boolean> | null = null;
  private capturing = false;
  private captureFrom = 0; // ctx time of take time-zero
  private chunks: Float32Array[] = [];
  private chunkFrames = 0;
  /** min/max pairs, one per captured block — drawn live while recording */
  recordPeaks: number[] = [];
  /** seconds per recordPeaks pair */
  recordPeakSec = 2048 / 44100;

  // preview
  private previewChain: TrackChain | null = null;
  private previewVoices: Voice[] = [];
  private previewSources: AudioBufferSourceNode[] = [];
  private previewTimer: number | null = null;

  // -- setup ---------------------------------------------------------------

  /** Create (or resume) the audio context. Call from a user gesture. */
  ensure(): AudioContext {
    if (this.ctx) {
      if (this.ctx.state !== "running") void this.ctx.resume().catch(() => undefined);
      return this.ctx;
    }
    const AC = window.AudioContext || (window as LegacyWindow).webkitAudioContext!;
    const ctx = new AC({ latencyHint: "interactive" });
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.connect(ctx.destination);
    this.master = buildMaster(ctx, this.out);
    this.buses = buildBuses(ctx, this.master.input);
    this.clickOut = ctx.createGain();
    this.clickOut.gain.value = 0.9;
    // The clicks don't go through the master, so they wait as long as it holds the song back: until 1.112.0 they came
    // 16 ms before the beat they count.
    const wait = ctx.createDelay(0.1);
    wait.delayTime.value = masterDelaySec(ctx.sampleRate);
    this.clickOut.connect(wait);
    wait.connect(ctx.destination);
    this.setAudioSession("playback");
    if (this.project) this.syncGraph(true);
    return ctx;
  }

  /** iOS: route Web Audio like a music app (ignores the ring/silent switch, allows recording). */
  private setAudioSession(type: "playback" | "play-and-record") {
    try {
      const session = (navigator as AudioSessionNav).audioSession;
      if (session && session.type !== type) session.type = type;
    } catch {
      /* not supported */
    }
  }

  get context(): AudioContext | null {
    return this.ctx;
  }

  get sampleRate(): number {
    return this.ctx?.sampleRate ?? 44100;
  }

  setProject(project: DawProject) {
    const prev = this.project;
    this.project = project;
    if (!this.ctx) return;
    if (this.playing && prev && prev.bpm !== project.bpm) {
      // tempo change mid-play: re-anchor the clock at the current position
      const pos = this.positionSteps();
      this.anchors = [{ time: this.ctx.currentTime, step: pos }];
    }
    this.syncGraph(false);
    this.refreshTakes();
  }

  private syncGraph(instant: boolean) {
    const ctx = this.ctx;
    const p = this.project;
    if (!ctx || !p || !this.buses || !this.master) return;
    for (const track of p.tracks) {
      let chain = this.chains.get(track.id);
      const fresh = !chain;
      if (!chain) {
        chain = buildChain(ctx, this.buses, this.master.input);
        this.chains.set(track.id, chain);
      }
      const key = autoKeyOf(track);
      const lanesChanged = key !== chain.autoKey;
      if (lanesChanged) autoRelease(chain, ctx.currentTime);
      applyChainParams(chain, track, trackAudible(p.tracks, track), p.bpm, ctx, instant || fresh, this.rackOff.has(track.id));
      if (this.playing && chain.time.key !== clockKey(track.fx, p.bpm, p.beatsPerBar)) this.reclock(chain, track);
      if (key && (!this.playing || lanesChanged)) autoPin(chain, track, this.positionSteps(), ctx.currentTime);
      chain.autoKey = key;
      if (track.kind === "drums") this.ensureKit(track.instrument);
    }
    for (const [id, chain] of this.chains) {
      if (!p.tracks.some((t) => t.id === id)) {
        chain.volume.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
        window.setTimeout(() => dropChain(chain), 120);
        this.chains.delete(id);
        this.rackOff.delete(id);
      }
    }
    this.syncHear(false);
    applyMaster(this.master, getMasterPreset(p.master.preset), p.master.volume, ctx, instant);
  }

  /** Kick off (cached) rendering of a kit; resolves when its pads are playable. */
  ensureKit(kitId: string): Promise<void> {
    const id = getKit(kitId).id;
    if (this.kits.has(id)) return Promise.resolve();
    return loadKit(id, this.sampleRate).then(
      (buffers) => {
        this.kits.set(id, buffers);
      },
      () => undefined,
    );
  }

  private chainFor(trackId: string): TrackChain | null {
    return this.chains.get(trackId) ?? null;
  }

  // -- transport -----------------------------------------------------------

  private timeOfStep(step: number): number {
    const a = this.anchors[this.anchors.length - 1];
    return a.time + (step - a.step) * stepDurSec(this.project?.bpm ?? 120);
  }

  /** Playhead in fractional steps. */
  positionSteps(): number {
    if (!this.ctx || !this.project || !this.playing || this.anchors.length === 0) return this.restStep;
    const now = this.ctx.currentTime;
    while (this.anchors.length > 1 && this.anchors[1].time <= now) this.anchors.shift();
    const a = this.anchors[0];
    if (now <= a.time) return a.step;
    return a.step + (now - a.time) / stepDurSec(this.project.bpm);
  }

  /** Count-in beats left before the song starts rolling (0 when not counting in). */
  countInBeats(): number {
    if (!this.ctx || !this.playing || !this.project) return 0;
    const left = this.prerollUntil - this.ctx.currentTime;
    if (left <= 0) return 0;
    return Math.ceil(left / (stepDurSec(this.project.bpm) * STEPS_PER_BEAT) - 0.02);
  }

  setPosition(step: number) {
    const s = Math.max(0, step);
    if (this.playing) this.start(s);
    else {
      this.restStep = s;
      this.pinAutomation(s);
    }
  }

  /** Put every automated parameter where its lane says it is at `step`. */
  /**
   * Compare: hear a track as it came in, without its rack, until this is switched back. It is for
   * listening only: it is not saved with the song, other people in the song do not hear it, and an
   * export always has the effects.
   */
  setRackOff(trackId: string, off: boolean) {
    if (off) this.rackOff.add(trackId);
    else this.rackOff.delete(trackId);
    this.syncGraph(false);
  }

  isRackOff(trackId: string): boolean {
    return this.rackOff.has(trackId);
  }

  /** Song position at a context time, read off the anchors the way positionSteps reads it for now. */
  private stepAtTime(t: number): number {
    const p = this.project;
    if (!p || this.anchors.length === 0) return this.restStep;
    let a = this.anchors[0];
    for (const b of this.anchors) if (b.time <= t) a = b;
    return t <= a.time ? a.step : a.step + (t - a.time) / stepDurSec(p.bpm);
  }

  /** Start every track's Half Speed and Chop for playback that begins at `time` on `step`. */
  private clockAt(step: number, time: number) {
    const ctx = this.ctx;
    const p = this.project;
    if (!ctx || !p) return;
    for (const track of p.tracks) {
      const chain = this.chains.get(track.id);
      if (chain) clockStart(chain, ctx, track.fx, p.bpm, p.beatsPerBar, time, step);
      if (this.hear?.trackId === track.id) clockStart(this.hear.chain, ctx, track.fx, p.bpm, p.beatsPerBar, time, step);
    }
  }

  /** One of those effects was switched or changed (or the tempo was) while the song plays: start its waves afresh from where the song is. */
  private reclock(chain: TrackChain, track: DawTrack) {
    const ctx = this.ctx;
    const p = this.project;
    if (!ctx || !p || this.anchors.length === 0) return;
    // not before the song starts rolling, when a count-in is still running
    const from = Math.max(ctx.currentTime + 0.02, this.anchors[0].time);
    clockStart(chain, ctx, track.fx, p.bpm, p.beatsPerBar, from, this.stepAtTime(from));
    // a loop already scheduled to come round takes over at its own time, as it would have
    for (const a of this.anchors) if (a.time > from) clockStart(chain, ctx, track.fx, p.bpm, p.beatsPerBar, a.time, a.step);
  }

  private pinAutomation(step: number, at?: number) {
    const ctx = this.ctx;
    const p = this.project;
    if (!ctx || !p) return;
    const t = at ?? ctx.currentTime;
    for (const track of p.tracks) {
      const chain = this.chains.get(track.id);
      if (chain && chain.autoKey) autoPin(chain, track, step, t);
    }
  }

  /**
   * Start playback from `fromStep`. With `countIn`, one bar of clicks plays
   * first. Returns the context time at which `fromStep` sounds.
   */
  start(fromStep = this.restStep, opts: { countIn?: boolean; hold?: boolean } = {}): number {
    const ctx = this.ensure();
    const p = this.project;
    if (!p) return ctx.currentTime;
    this.haltTransport();
    this.stopPreview();
    this.holdOpen = !!opts.hold;
    const from = Math.max(0, fromStep);
    const first = ctx.currentTime + 0.08;
    let startTime = first;
    if (opts.countIn && this.clickOut) {
      const beat = stepDurSec(p.bpm) * STEPS_PER_BEAT;
      for (let i = 0; i < p.beatsPerBar; i++) click(ctx, this.clickOut, first + i * beat, i === 0);
      startTime = first + p.beatsPerBar * beat;
    }
    this.prerollUntil = startTime;
    this.anchors = [{ time: startTime, step: from }];
    this.glidePrev.clear();
    this.schedStep = from;
    this.restStep = from;
    this.playing = true;
    this.pinAutomation(from);
    if (startTime > ctx.currentTime + 0.1) this.pinAutomation(from, startTime); // hold through a count-in
    this.clockAt(from, startTime);
    for (const ev of audioCoveringStep(p, from, true)) this.fireAudio(ev, startTime);
    this.timer = window.setInterval(this.tick, TICK_MS);
    this.tick();
    return startTime;
  }

  private tick = () => {
    const ctx = this.ctx;
    const p = this.project;
    if (!ctx || !p || !this.playing) return;
    const horizon = ctx.currentTime + LOOKAHEAD;
    const sd = stepDurSec(p.bpm);
    const loop = !this.holdOpen && p.loop.on && p.loop.end > p.loop.start + 0.25 ? p.loop : null;
    for (let guard = 0; guard < 64; guard++) {
      const t0 = this.timeOfStep(this.schedStep);
      if (t0 >= horizon) break;
      let end = this.schedStep + (horizon - t0) / sd;
      let wrap = false;
      if (loop && this.schedStep < loop.end - 1e-6 && end >= loop.end) {
        end = loop.end;
        wrap = true;
      }
      this.scheduleWindow(p, this.schedStep, end, t0);
      this.schedStep = end;
      if (wrap && loop) {
        const tWrap = this.timeOfStep(loop.end);
        this.anchors.push({ time: tWrap, step: loop.start });
        this.glidePrev.clear();
        this.schedStep = loop.start;
        this.pinAutomation(loop.start, tWrap);
        this.clockAt(loop.start, tWrap);
        this.stopSources(tWrap);
        for (const ev of audioCoveringStep(p, loop.start, true)) this.fireAudio(ev, tWrap);
      }
    }
    if (!this.holdOpen && !loop) {
      const endStep = Math.max(contentEndStep(p), stepsPerBar(p)) + STEPS_PER_BEAT * 2;
      if (this.positionSteps() >= endStep) {
        this.stop();
        this.restStep = 0;
        this.onAutoStop?.();
      }
    }
  };

  private scheduleWindow(p: DawProject, from: number, to: number, t0: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const sd = stepDurSec(p.bpm);
    const { notes, audio } = collectEvents(p, from, to, true);
    for (const ev of notes) {
      const chain = this.chainFor(ev.trackId);
      const track = p.tracks.find((t) => t.id === ev.trackId);
      if (!chain || !track) continue;
      const when = t0 + (ev.step - from) * sd;
      if (track.kind === "drums") {
        const drum = drumForPitch(ev.pitch);
        if (drum) playDrum(ctx, chain, this.kits.get(getKit(track.instrument).id), drum, when, ev.velocity);
      } else {
        const gSec = glideSeconds(track.knobs.glide);
        const prev = this.glidePrev.get(ev.trackId);
        // Glide only from a note that touches this one — a slide across
        // a long silence would sound like a siren, not an 808.
        const glide = gSec > 0.005 && prev && ev.step - prev.end <= 1 ? { fromFreq: midiToFreq(prev.pitch), sec: gSec } : undefined;
        this.trackVoice(startVoice(ctx, chain.input, getPatch(track.instrument), track.knobs, ev.pitch, when, ev.velocity, ev.length * sd, glide));
        this.glidePrev.set(ev.trackId, { pitch: ev.pitch, end: ev.step + ev.length });
      }
    }
    for (const ev of audio) this.fireAudio(ev, t0 + (ev.step - from) * sd);
    for (const track of p.tracks) {
      const chain = this.chains.get(track.id);
      if (chain && chain.autoKey) autoRamp(chain, track, from, to, t0, sd);
    }
    if (p.metronome && this.clickOut) {
      const spb = stepsPerBar(p);
      for (let beat = Math.ceil(from / STEPS_PER_BEAT - 1e-6); beat * STEPS_PER_BEAT < to - 1e-6; beat++) {
        const step = beat * STEPS_PER_BEAT;
        click(ctx, this.clickOut, t0 + (step - from) * sd, step % spb === 0);
      }
    }
  }

  private trackVoice(v: Voice) {
    this.voices.add(v);
    if (this.voices.size > 160) {
      const now = this.ctx?.currentTime ?? 0;
      for (const old of this.voices) if (old.started < now - 12) this.voices.delete(old);
    }
  }

  /**
   * The audio a region plays: the AutoPitch version when its track asks for one and it is ready, else the take as
   * recorded. While you listen (`live`), a take whose tuning was just changed keeps the one it had until the new one is
   * ready, so changing presets never drops the voice back to untuned in between. An export never does that.
   */
  private bufferFor(p: DawProject, trackId: string, region: AudioRegion, ctx: BaseAudioContext, live = false): AudioBuffer | null {
    const raw = this.buffers.get(region.clipId);
    if (!raw) return null;
    const track = p.tracks.find((t) => t.id === trackId);
    const params = track ? tuneParamsFor(p, track) : null;
    let tunedKey = params ? `${region.clipId}|${tuneCacheKey(params)}` : "";
    let tuned = tunedKey ? this.tuned.get(tunedKey) : undefined;
    if (live && params && !tuned) {
      tunedKey = this.lastTuned.get(`${trackId}|${region.clipId}`) ?? "";
      tuned = this.tuned.get(tunedKey);
    }
    const buf = tuned ?? raw;
    if (!region.reverse) return buf;
    const revKey = tuned ? tunedKey : region.clipId;
    let rev = this.reversed.get(revKey);
    if (!rev) {
      rev = reverseBuffer(ctx, buf);
      this.reversed.set(revKey, rev);
    }
    return rev;
  }

  private fireAudio(ev: AudioEvent, when: number) {
    const ctx = this.ctx;
    const buf = ctx && this.project ? this.bufferFor(this.project, ev.trackId, ev.region, ctx, true) : null;
    if (ctx && buf) this.playTake(ev.trackId, ev.region, buf, Math.max(when, ctx.currentTime), ev.skipSec);
  }

  /** @param ease seconds it takes to come in, when it takes over from another version of itself */
  private playTake(trackId: string, region: AudioRegion, buf: AudioBuffer, when: number, skipSec: number, ease = 0) {
    const ctx = this.ctx;
    const chain = this.chainFor(trackId);
    if (!ctx || !chain) return;
    const active = startAudioRegion(ctx, chain, buf, region, when, skipSec);
    if (!active) return;
    if (ease > 0) {
      const over = ctx.createGain();
      over.gain.setValueAtTime(0, when);
      over.gain.linearRampToValueAtTime(1, when + ease);
      active.gain.disconnect();
      active.gain.connect(over);
      over.connect(chain.input);
    }
    const take: PlayingTake = { ...active, trackId, region, buf, when, skipSec };
    this.activeSources.add(take);
    active.src.onended = () => this.activeSources.delete(take);
  }

  /** Takes that are sounding change over to the tuning they should have by now, right where they are. */
  private refreshTakes() {
    const ctx = this.ctx;
    const p = this.project;
    if (!ctx || !p || !this.playing) return;
    const now = ctx.currentTime + 0.012;
    for (const a of [...this.activeSources]) {
      const buf = this.bufferFor(p, a.trackId, a.region, ctx, true);
      if (!buf || buf === a.buf) continue;
      const begun = a.when < now;
      const at = begun ? now : a.when;
      const ease = begun ? 0.025 : 0;
      this.activeSources.delete(a);
      a.src.onended = null;
      try {
        if (begun) {
          a.gain.gain.cancelScheduledValues(at);
          a.gain.gain.setTargetAtTime(0, at, ease / 3);
          a.src.stop(at + ease * 2);
        } else {
          a.src.stop();
          a.gain.disconnect();
        }
      } catch {
        /* over already */
      }
      this.playTake(a.trackId, a.region, buf, at, a.skipSec + (at - a.when), ease);
    }
  }

  private stopSources(at: number) {
    for (const a of this.activeSources) {
      try {
        a.gain.gain.cancelScheduledValues(at);
        a.gain.gain.setTargetAtTime(0, at, 0.004);
        a.src.stop(at + 0.03);
      } catch {
        /* already ended */
      }
    }
    this.activeSources.clear();
  }

  private haltTransport() {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    const now = this.ctx?.currentTime ?? 0;
    this.stopSources(now);
    for (const v of this.voices) v.kill(now);
    this.voices.clear();
    for (const chain of this.chains.values()) clockStop(chain, now);
    this.playing = false;
    this.prerollUntil = 0;
    this.anchors = [];
    this.hearClock();
  }

  /** Stop and leave the playhead where it is. */
  stop() {
    const pos = this.positionSteps();
    this.haltTransport();
    this.restStep = pos;
    this.holdOpen = false;
    this.pinAutomation(pos);
  }

  // -- live playing --------------------------------------------------------

  /** Play a note on a track right now. Drums fire a pad; keys hold until noteOff. */
  noteOn(trackId: string, pitch: number, velocity = 0.85) {
    const ctx = this.ensure();
    const p = this.project;
    const track = p?.tracks.find((t) => t.id === trackId);
    if (!p || !track) return;
    if (!this.chains.has(trackId)) this.syncGraph(false);
    const chain = this.chainFor(trackId);
    if (!chain) return;
    const when = ctx.currentTime + 0.004;
    if (track.kind === "drums") {
      const drum = drumForPitch(pitch);
      const kit = this.kits.get(getKit(track.instrument).id);
      if (!kit) {
        void this.ensureKit(track.instrument).then(() => {
          const k = this.kits.get(getKit(track.instrument).id);
          if (drum && this.ctx) playDrum(this.ctx, chain, k, drum, this.ctx.currentTime + 0.004, velocity);
        });
        return;
      }
      if (drum) playDrum(ctx, chain, kit, drum, when, velocity);
      return;
    }
    if (track.kind !== "keys") return;
    const key = `${trackId}:${pitch}`;
    this.liveVoices.get(key)?.kill(when);
    if (this.liveVoices.size >= 24) {
      const oldest = this.liveVoices.entries().next().value;
      if (oldest) {
        oldest[1].kill(when);
        this.liveVoices.delete(oldest[0]);
      }
    }
    this.liveVoices.set(key, startVoice(ctx, chain.input, getPatch(track.instrument), track.knobs, pitch, when, velocity, null));
  }

  noteOff(trackId: string, pitch: number) {
    if (!this.ctx) return;
    const key = `${trackId}:${pitch}`;
    const voice = this.liveVoices.get(key);
    if (voice) {
      voice.release(this.ctx.currentTime);
      this.liveVoices.delete(key);
    }
  }

  allNotesOff() {
    if (!this.ctx) return;
    for (const v of this.liveVoices.values()) v.release(this.ctx.currentTime);
    this.liveVoices.clear();
  }

  // -- preview (loop browser, sound browser) --------------------------------

  /** Audition a pattern through a neutral chain without touching the project. */
  async preview(kind: "drums" | "keys", instrument: string, notes: { pitch: number; start: number; length: number; velocity: number }[], bpm: number) {
    const ctx = this.ensure();
    if (!this.buses || !this.master) return;
    this.stopPreview();
    if (!this.previewChain) {
      this.previewChain = buildChain(ctx, this.buses, this.master.input);
      const stub: DawTrack = {
        id: "__preview",
        kind: "keys",
        name: "",
        color: "",
        volume: 0.74,
        pan: 0,
        mute: false,
        solo: false,
        fx: { ...defaultFx(), reverbOn: true, reverbAmt: 0.14, reverbType: "plate" },
        instrument: "",
        knobs: defaultKnobs(),
        monitor: false,
        auto: {},
        autoLane: "",
        regions: [],
      };
      applyChainParams(this.previewChain, stub, true, bpm, ctx, true);
    }
    const chain = this.previewChain;
    const sd = stepDurSec(bpm);
    let kit: KitBuffers | undefined;
    if (kind === "drums") {
      await this.ensureKit(instrument);
      kit = this.kits.get(getKit(instrument).id);
    }
    const t0 = ctx.currentTime + 0.06;
    let end = 0;
    for (const n of notes) {
      const when = t0 + n.start * sd;
      end = Math.max(end, n.start + n.length);
      if (kind === "drums") {
        const drum = drumForPitch(n.pitch);
        if (!drum || !kit?.get(drum)) continue;
        const src = ctx.createBufferSource();
        src.buffer = kit.get(drum)!;
        const g = ctx.createGain();
        g.gain.value = drumGain(n.velocity);
        src.connect(g);
        g.connect(chain.input);
        src.start(when);
        this.previewSources.push(src);
      } else {
        this.previewVoices.push(startVoice(ctx, chain.input, getPatch(instrument), defaultKnobs(), n.pitch, when, n.velocity, n.length * sd));
      }
    }
    this.previewTimer = window.setTimeout(() => {
      this.previewTimer = null;
      this.previewVoices = [];
      this.previewSources = [];
      this.onPreviewEnd?.();
    }, (end * sd + 0.3) * 1000);
  }

  onPreviewEnd: (() => void) | null = null;

  get previewing(): boolean {
    return this.previewTimer !== null;
  }

  stopPreview() {
    if (this.previewTimer !== null) {
      clearTimeout(this.previewTimer);
      this.previewTimer = null;
    }
    const now = this.ctx?.currentTime ?? 0;
    for (const v of this.previewVoices) v.kill(now);
    for (const s of this.previewSources) {
      try {
        s.stop(now);
      } catch {
        /* already ended */
      }
    }
    this.previewVoices = [];
    this.previewSources = [];
  }

  // -- meters --------------------------------------------------------------

  private static peakOf(an: AnalyserNode, scratch: Float32Array<ArrayBuffer>): number {
    an.getFloatTimeDomainData(scratch);
    let peak = 0;
    for (let i = 0; i < scratch.length; i++) {
      const v = Math.abs(scratch[i]);
      if (v > peak) peak = v;
    }
    return peak;
  }

  /** Post-fader peak of a track, 0..1+. */
  getLevel(trackId: string): number {
    const chain = this.chains.get(trackId);
    const level = chain ? DawEngine.peakOf(chain.analyser, chain.meter) : 0;
    const live = this.hear?.trackId === trackId ? this.hear.chain : null;
    return live ? Math.max(level, DawEngine.peakOf(live.analyser, live.meter)) : level;
  }

  /**
   * How far each dynamics effect is turning a track down at this moment, in
   * dB (0 = not at all). For the meters in the effect editors.
   */
  getDynamics(trackId: string): { gate: number; deess: number; comp: number } {
    const chain = this.hear?.trackId === trackId ? this.hear.chain : this.chains.get(trackId);
    if (!chain) return { gate: 0, deess: 0, comp: 0 };
    const mean = (tap: AnalyserNode) => {
      const buf = chain.meter.length >= tap.fftSize ? chain.meter : new Float32Array(tap.fftSize);
      tap.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < tap.fftSize; i++) sum += buf[i];
      return clamp(sum / tap.fftSize, 0, 1);
    };
    const open = chain.dyn.gateOn ? mean(chain.gate.tap) : 1;
    return {
      gate: chain.dyn.gateOn ? Math.max(0, -20 * Math.log10(GATE_FLOOR + open * (1 - GATE_FLOOR))) : 0,
      deess: chain.dyn.deessCut > 0 ? mean(chain.deess.tap) * chain.dyn.deessCut : 0,
      comp: chain.dyn.compOn ? Math.max(0, -chain.comp.reduction) : 0,
    };
  }

  /** Master output peaks [left, right], 0..1. */
  getMasterLevels(): [number, number] {
    const m = this.master;
    if (!m) return [0, 0];
    return [DawEngine.peakOf(m.analysers[0], m.meter), DawEngine.peakOf(m.analysers[1], m.meter)];
  }

  /** Mic input peak while the input is open, 0..1. */
  getInputLevel(): number {
    return this.inputAnalyser ? DawEngine.peakOf(this.inputAnalyser, this.inputMeter) : 0;
  }

  /** What the microphone hears right now, in dB per band of `bandHz`. Null while it is closed. */
  getInputSpectrum(): { db: Float32Array; bandHz: number } | null {
    const an = this.inputAnalyser;
    if (!an) return null;
    if (this.inputBands.length !== an.frequencyBinCount) this.inputBands = new Float32Array(an.frequencyBinCount);
    an.getFloatFrequencyData(this.inputBands);
    return { db: this.inputBands, bandHz: this.sampleRate / an.fftSize };
  }

  // -- clips ---------------------------------------------------------------

  async decode(data: ArrayBuffer): Promise<AudioBuffer> {
    const ctx = this.ensure();
    return await ctx.decodeAudioData(data.slice(0));
  }

  async loadClip(clipId: string, blob: Blob): Promise<AudioBuffer> {
    const buffer = await this.decode(await blob.arrayBuffer());
    this.setClip(clipId, buffer);
    return buffer;
  }

  /** Samples made by the studio itself (harmonies, doubles) as something the engine can play. */
  makeBuffer(channels: readonly Float32Array[], sampleRate: number): AudioBuffer {
    const buffer = this.ensure().createBuffer(channels.length, Math.max(1, channels[0].length), sampleRate);
    channels.forEach((c, i) => buffer.copyToChannel(c as Float32Array<ArrayBuffer>, i));
    return buffer;
  }

  setClip(clipId: string, buffer: AudioBuffer) {
    this.buffers.set(clipId, buffer);
    this.reversed.delete(clipId);
    this.heard.delete(clipId);
  }

  dropClip(clipId: string) {
    this.buffers.delete(clipId);
    this.heard.delete(clipId);
    for (const map of [this.reversed, this.tuned]) for (const key of [...map.keys()]) if (key === clipId || key.startsWith(`${clipId}|`)) map.delete(key);
  }

  // -- microphone ----------------------------------------------------------

  get inputOpen(): boolean {
    return !!this.stream;
  }

  /** How late the song is heard, and what is sung to it comes in, in seconds: the master channel, the way out and the way in. */
  latencyEstimate(): number {
    const ctx = this.ctx;
    return ctx ? masterDelaySec(ctx.sampleRate) + this.deviceLatency() : 0;
  }

  /** The way from the microphone to your ears and the device's share of it, as far as the browser tells. */
  deviceLatency(): number {
    const ctx = this.ctx;
    if (!ctx) return 0;
    const out = (ctx.baseLatency || 0) + ((ctx as AudioContext & { outputLatency?: number }).outputLatency || 0);
    let inp = 0;
    try {
      const s = this.stream?.getAudioTracks()[0]?.getSettings() as (MediaTrackSettings & { latency?: number }) | undefined;
      inp = typeof s?.latency === "number" ? s.latency : 0;
    } catch {
      /* not reported */
    }
    return clamp(out + inp, 0, 0.5);
  }

  /** Which microphone to use ("" = the one the system would pick) and how loud it comes in. For the next time it opens, and now if it is open. */
  setMic(id: string, db: number) {
    this.micLevel = dbToGain(clamp(db, -24, 36));
    if (this.micGain && this.ctx) this.micGain.gain.setTargetAtTime(this.micLevel, this.ctx.currentTime, 0.02);
    if (id === this.micId) return;
    this.micId = id;
    if (!this.stream || this.capturing) return;
    // another microphone while it is open: hang up and dial again
    const hear = this.hearFor;
    const record = this.wants.has("record");
    this.shutInput();
    if (record) void this.openInput().catch(() => this.onInputLost?.());
    if (hear) void this.hearOn(hear).catch(() => this.onInputLost?.());
  }

  /** What the open microphone calls itself, and its id. */
  get micInfo(): { id: string; label: string } | null {
    const track = this.stream?.getAudioTracks()[0];
    if (!track) return null;
    let id = "";
    try {
      id = track.getSettings().deviceId ?? "";
    } catch {
      /* not told */
    }
    return { id, label: track.label };
  }

  /** Ask for the microphone, to record. Throws when permission is denied. Give it back with releaseInput. */
  async openInput(): Promise<void> {
    await this.want("record");
  }

  /** Recording is over: the microphone closes, unless you are still hearing yourself through it. */
  releaseInput() {
    this.capturing = false;
    this.wants.delete("record");
    if (!this.wants.size) this.shutInput();
  }

  private async want(what: "record" | "hear"): Promise<void> {
    this.ensure();
    this.wants.add(what);
    try {
      if (this.opening || !this.stream) await (this.opening ??= this.openMic().finally(() => (this.opening = null)));
    } catch (err) {
      this.wants.delete(what);
      throw err;
    }
    // called off again while the browser was still asking
    if (!this.wants.size) this.shutInput();
  }

  private async openMic(): Promise<void> {
    const ctx = this.ensure();
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't record audio.");
    this.setAudioSession("play-and-record");
    const how: MediaTrackConstraints = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 1 } };
    let stream: MediaStream;
    try {
      // "ideal": when that microphone isn't plugged in any more, another one is better than none
      stream = await navigator.mediaDevices.getUserMedia({ audio: this.micId ? { ...how, deviceId: { ideal: this.micId } } : how });
    } catch (err) {
      this.setAudioSession("playback");
      throw err;
    }
    this.stream = stream;
    stream.getAudioTracks()[0]?.addEventListener("ended", () => {
      if (this.stream !== stream) return;
      this.closeInput();
      this.onInputLost?.();
    });
    if (ctx.state !== "running") await ctx.resume().catch(() => undefined);
    const input = ctx.createMediaStreamSource(stream);
    this.inputNode = input;
    const level = ctx.createGain();
    level.gain.value = this.micLevel;
    input.connect(level);
    this.micGain = level;
    this.inputAnalyser = ctx.createAnalyser();
    this.inputAnalyser.fftSize = 2048;
    this.inputAnalyser.smoothingTimeConstant = 0;
    level.connect(this.inputAnalyser);

    const sink = ctx.createGain();
    sink.gain.value = 0;
    sink.connect(ctx.destination);
    const onBlock = (frame: number, data: Float32Array) => this.onInputBlock(frame, data);
    let viaWorklet = false;
    if (ctx.audioWorklet && typeof AudioWorkletNode !== "undefined") {
      if (!this.workletReady) {
        this.workletReady = ctx.audioWorklet.addModule("/daw/recorder-worklet.js").then(
          () => true,
          () => false,
        );
      }
      if ((await this.workletReady) && this.stream === stream) {
        try {
          const node = new AudioWorkletNode(ctx, "daw-recorder", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: "explicit" });
          node.port.onmessage = (e: MessageEvent<{ frame: number; data: Float32Array }>) => onBlock(e.data.frame, e.data.data);
          level.connect(node);
          node.connect(sink);
          this.worklet = node;
          viaWorklet = true;
        } catch {
          viaWorklet = false;
        }
      }
    }
    if (this.stream !== stream) return; // closed again meanwhile
    if (!viaWorklet) {
      // Older WebViews: fall back to the (deprecated but universal) script processor.
      const size = 4096;
      const proc = ctx.createScriptProcessor(size, 1, 1);
      proc.onaudioprocess = (e) => {
        const data = new Float32Array(e.inputBuffer.getChannelData(0));
        onBlock(Math.round((ctx.currentTime - size / ctx.sampleRate) * ctx.sampleRate), data);
      };
      level.connect(proc);
      proc.connect(sink);
      this.processor = proc;
    }
    this.recordPeakSec = (viaWorklet ? 2048 : 4096) / ctx.sampleRate;
  }

  // -- hear myself ------------------------------------------------------------

  /**
   * Hear the microphone through a track's effects from now on, until hearOff: with the song playing or not, while you
   * change presets, while you record. It has a channel strip of its own, set the way the track's is set, so a muted
   * track, another one on solo, a volume lane or the takes that are playing don't get in its way.
   * Throws when the microphone can't be had.
   */
  async hearOn(trackId: string): Promise<void> {
    if (this.hear) return this.hearThrough(trackId);
    this.hearFor = trackId;
    try {
      await this.want("hear");
    } catch (err) {
      this.hearFor = null;
      throw err;
    }
    const ctx = this.ctx;
    if (!ctx || !this.hearFor) return;
    if (!this.tunerReady) {
      this.tunerReady =
        ctx.audioWorklet && typeof AudioWorkletNode !== "undefined"
          ? ctx.audioWorklet.addModule("/daw/tuner-worklet.js?v=1").then(
              () => true,
              () => {
                this.tunerReady = null; // it didn't load: no AutoPitch this time, and another try the next
                return false;
              },
            )
          : Promise.resolve(false);
    }
    const canTune = await this.tunerReady;
    const mic = this.micGain;
    if (!this.hearFor || !mic || !this.buses || !this.master || this.hear) return;
    // Past the master channel, which would hold the voice back for another 16 ms. Only its reverb goes through there.
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(this.joinUp(ctx));
    const chain = buildChain(ctx, this.buses, out);
    const gate = ctx.createGain();
    gate.gain.value = 0;
    gate.gain.setTargetAtTime(1, ctx.currentTime + 0.02, 0.02);
    let tuner: AudioWorkletNode | null = null;
    if (canTune) {
      try {
        tuner = new AudioWorkletNode(ctx, "daw-tuner", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: "explicit" });
        tuner.port.onmessage = (e: MessageEvent<{ note: number }>) => {
          this.liveNote = e.data.note;
        };
        const broken = tuner;
        tuner.onprocessorerror = () => {
          // it fell over: better untuned than silent
          const h = this.hear;
          if (h?.tuner !== broken) return;
          h.tuner = null;
          this.liveNote = 0;
          broken.disconnect();
          this.micGain?.connect(h.gate);
        };
      } catch {
        tuner = null;
      }
    }
    if (tuner) mic.connect(tuner);
    (tuner ?? mic).connect(gate);
    gate.connect(chain.input);
    this.hear = { trackId: this.hearFor, chain, gate, out, tuner, tuneKey: "" };
    this.syncHear(true);
  }

  /**
   * Where the live voice meets the song. The song alone never goes over full scale (its master sees to that); the two
   * together can, so while you hear yourself both pass a clipper that rounds the peaks off and holds nothing back.
   */
  private joinUp(ctx: AudioContext): GainNode {
    if (this.join) return this.join;
    const join = ctx.createGain();
    join.gain.value = 0.5; // the input scale of the curve
    const round = ctx.createWaveShaper();
    round.curve = softClipCurve();
    join.connect(round);
    round.connect(ctx.destination);
    this.out?.disconnect();
    this.out?.connect(join);
    this.join = join;
    return join;
  }

  /** The track whose effects you hear yourself through, or null when that is off. */
  get hearing(): string | null {
    return this.hear?.trackId ?? null;
  }

  /** Whether AutoPitch can work on the live voice in this browser. */
  get hearTunes(): boolean {
    return !!this.hear?.tuner;
  }

  /** Another track is being worked on: hear yourself through that one. */
  hearThrough(trackId: string) {
    if (this.hearFor) this.hearFor = trackId;
    if (!this.hear || this.hear.trackId === trackId) return;
    this.hear.trackId = trackId;
    this.syncHear(false);
  }

  /** Stop hearing yourself. The microphone closes, unless it is recording: a moment later, so the voice fades instead of clicking off, or `now`. */
  hearOff(now = false) {
    this.hearFor = null;
    this.wants.delete("hear");
    this.dropHear();
    if (this.wants.size) return;
    if (now || !this.stream) this.shutInput();
    else
      window.setTimeout(() => {
        if (!this.wants.size) this.shutInput();
      }, 60);
  }

  private dropHear() {
    const h = this.hear;
    const ctx = this.ctx;
    this.hear = null;
    this.liveNote = 0;
    if (!h || !ctx) return;
    // out in a moment, echoes and all, rather than cut off
    h.gate.gain.setTargetAtTime(0, ctx.currentTime, 0.008);
    h.chain.volume.gain.setTargetAtTime(0, ctx.currentTime + 0.05, 0.06);
    window.setTimeout(() => {
      h.tuner?.port.postMessage("stop");
      h.tuner?.disconnect();
      h.gate.disconnect();
      dropChain(h.chain);
      h.out.disconnect();
      if (this.hear || !this.join) return;
      // nobody is singing along any more: the song goes straight out again
      this.join.disconnect();
      this.join = null;
      this.out?.disconnect();
      this.out?.connect(ctx.destination);
    }, 450);
  }

  /** Set the live strip the way its track is set now. */
  private syncHear(instant: boolean) {
    const h = this.hear;
    const ctx = this.ctx;
    const p = this.project;
    const track = p?.tracks.find((t) => t.id === h?.trackId);
    if (!h || !ctx || !p || !track) return;
    // The knobs, not the lanes: a lane says where the song is, and this is you, now.
    applyChainParams(h.chain, { ...track, auto: {} }, true, p.bpm, ctx, instant, this.rackOff.has(track.id));
    const gain = liveVoiceGain(getMasterPreset(p.master.preset), p.master.volume);
    if (instant) h.out.gain.setValueAtTime(gain, ctx.currentTime);
    else h.out.gain.setTargetAtTime(gain, ctx.currentTime, 0.03);
    const params = tuneParamsFor(p, track);
    const key = params ? tuneCacheKey(params) : "off";
    if (key !== h.tuneKey) {
      h.tuneKey = key;
      h.tuner?.port.postMessage(params ? { on: true, ...params } : { on: false });
      if (!params) this.liveNote = 0;
    }
    if (h.chain.time.key !== clockKey(track.fx, p.bpm, p.beatsPerBar) && !(h.chain.time.key === "" && clockKey(track.fx, p.bpm, p.beatsPerBar) === "off")) this.hearClock();
  }

  /** Half Speed and Chop keep time with the song. While it stands still they keep the same time by themselves, so a preset with one of them sounds like itself. */
  private hearClock() {
    const h = this.hear;
    const ctx = this.ctx;
    const p = this.project;
    const track = p?.tracks.find((t) => t.id === h?.trackId);
    if (!h || !ctx || !p || !track) return;
    if (this.playing && this.anchors.length) {
      this.reclock(h.chain, track);
      return;
    }
    // A twentieth of a second before a bar begins: then Half Speed eases in instead of cutting the voice off.
    const barSteps = p.beatsPerBar * STEPS_PER_BEAT;
    clockStart(h.chain, ctx, track.fx, p.bpm, p.beatsPerBar, ctx.currentTime + 0.02, barSteps * 16 - 0.05 / stepDurSec(p.bpm));
  }

  private onInputBlock(frame: number, data: Float32Array) {
    if (!this.capturing || !this.ctx) return;
    const sr = this.ctx.sampleRate;
    const startFrame = Math.round(this.captureFrom * sr);
    let block = data;
    if (frame + data.length <= startFrame) return; // still before the punch-in
    if (frame < startFrame) block = data.subarray(startFrame - frame);
    this.chunks.push(block);
    this.chunkFrames += block.length;
    let lo = 0;
    let hi = 0;
    for (let i = 0; i < block.length; i++) {
      const v = block[i];
      if (v < lo) lo = v;
      else if (v > hi) hi = v;
    }
    this.recordPeaks.push(lo, hi);
  }

  /** Begin keeping input from `atTime` (context clock, already latency-compensated by the caller). */
  beginCapture(atTime: number) {
    this.chunks = [];
    this.chunkFrames = 0;
    this.recordPeaks = [];
    this.captureFrom = atTime;
    this.capturing = true;
  }

  get isCapturing(): boolean {
    return this.capturing;
  }

  /** Seconds captured so far. */
  capturedSec(): number {
    return this.ctx ? this.chunkFrames / this.ctx.sampleRate : 0;
  }

  /** Stop capturing and return the take (null when nothing was recorded). */
  /** @param fit how long the recording is to be, from how long it is: longer is filled with silence, shorter is cut */
  endCapture(fit?: (seconds: number) => number): RecordedTake | null {
    const ctx = this.ctx;
    this.capturing = false;
    if (!ctx || this.chunkFrames < ctx.sampleRate * 0.05) {
      this.chunks = [];
      this.chunkFrames = 0;
      return null;
    }
    const heard = this.chunkFrames / ctx.sampleRate;
    const frames = fit ? Math.max(1, Math.round(fit(heard) * ctx.sampleRate)) : this.chunkFrames;
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const out = buffer.getChannelData(0);
    let off = 0;
    for (const c of this.chunks) {
      if (off >= frames) break;
      out.set(off + c.length > frames ? c.subarray(0, frames - off) : c, off);
      off += c.length;
    }
    this.chunks = [];
    this.chunkFrames = 0;
    // 3 ms edge fades so a take never starts or ends on a click
    const fade = Math.min(out.length >> 1, Math.floor(ctx.sampleRate * 0.003));
    for (let i = 0; i < fade; i++) {
      const g = i / fade;
      out[i] *= g;
      out[out.length - 1 - i] *= g;
    }
    const wav = new Blob([encodeWav([out], ctx.sampleRate, 16).buffer as ArrayBuffer], { type: "audio/wav" });
    return { buffer, wav, durationSec: buffer.duration, heardSec: heard };
  }

  /** Release the microphone, whatever it was open for. */
  closeInput() {
    this.wants.clear();
    this.hearFor = null;
    this.shutInput();
  }

  private shutInput() {
    this.capturing = false;
    this.dropHear();
    try {
      this.worklet?.port.postMessage("stop");
      this.worklet?.disconnect();
      this.processor?.disconnect();
      this.inputNode?.disconnect();
      this.micGain?.disconnect();
    } catch {
      /* already torn down */
    }
    if (this.processor) this.processor.onaudioprocess = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.inputNode = null;
    this.micGain = null;
    this.worklet = null;
    this.processor = null;
    this.inputAnalyser = null;
    this.setAudioSession("playback");
  }

  // -- export --------------------------------------------------------------

  /** Render the song (or one track) offline through the same graph as live playback. */
  // -- AutoPitch ------------------------------------------------------------

  /** Every (take, tuning) the project wants right now. */
  private tuneWanted(p: DawProject): Map<string, { clipId: string; params: TuneParams; trackId: string }> {
    const wanted = new Map<string, { clipId: string; params: TuneParams; trackId: string }>();
    for (const track of p.tracks) {
      const params = tuneParamsFor(p, track);
      if (!params) continue;
      const key = tuneCacheKey(params);
      for (const r of track.regions) {
        if (r.type !== "audio" || !this.buffers.has(r.clipId)) continue;
        wanted.set(`${r.clipId}|${key}`, { clipId: r.clipId, params, trackId: track.id });
      }
    }
    return wanted;
  }

  /** Note which finished tuning every take has now, for the time after the next change until that one is ready. */
  private settleTuned(p: DawProject) {
    const slots = new Set<string>();
    for (const track of p.tracks) {
      const params = tuneParamsFor(p, track);
      if (!params) continue;
      const key = tuneCacheKey(params);
      for (const r of track.regions) {
        if (r.type !== "audio") continue;
        const slot = `${track.id}|${r.clipId}`;
        slots.add(slot);
        if (this.tuned.has(`${r.clipId}|${key}`)) this.lastTuned.set(slot, `${r.clipId}|${key}`);
      }
    }
    for (const slot of [...this.lastTuned.keys()]) if (!slots.has(slot)) this.lastTuned.delete(slot);
  }

  /**
   * Tune every take whose track has AutoPitch on (and that isn't tuned with
   * these settings yet). Work runs one take at a time in short slices so the
   * studio stays responsive; takes play as recorded until their tuned
   * version is ready. Resolves when everything wanted is tuned.
   */
  async ensureTuned(p: DawProject | null = this.project): Promise<void> {
    if (!p) return;
    const wanted = this.tuneWanted(p);
    this.settleTuned(p);
    for (const [key, job] of this.tuneJobs) if (!wanted.has(key)) job.signal.aborted = true;
    const waits: Promise<void>[] = [];
    for (const [key, w] of wanted) {
      if (this.tuned.has(key)) continue;
      // One that was called off and is wanted again after all (there and back between two presets) has to start over.
      const job = this.tuneJobs.get(key);
      waits.push((job && !job.signal.aborted ? job : this.startTune(key, w.clipId, w.params)).done);
    }
    // keep a few results nobody wants right now (switching a style back is instant) and the ones still playing until
    // the next is ready, drop the rest
    const playing = new Set(this.lastTuned.values());
    const spare = [...this.tuned.keys()].filter((k) => !wanted.has(k) && !playing.has(k));
    for (const k of spare.slice(0, Math.max(0, spare.length - 4))) {
      this.tuned.delete(k);
      this.reversed.delete(k);
    }
    if (waits.length) await Promise.all(waits);
  }

  private startTune(key: string, clipId: string, params: TuneParams): TuneJob {
    const job: TuneJob = { signal: { aborted: false }, progress: 0, done: Promise.resolve() };
    const run = async () => {
      const raw = this.buffers.get(clipId);
      if (job.signal.aborted || !raw) return;
      const channels = Array.from({ length: raw.numberOfChannels }, (_, c) => raw.getChannelData(c));
      let last = performance.now();
      const tick = async () => {
        if (performance.now() - last < 14) return;
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        last = performance.now();
        this.onTuneChange?.();
      };
      // Listening to a take is most of the work, and what is heard doesn't depend on the settings: it is kept, so the
      // next preset is there several times sooner. It is also finished when this tuning is no longer wanted meanwhile,
      // because the one that replaced it needs the same.
      let heard = this.heard.get(clipId) ?? null;
      const known = !!heard;
      if (!heard) {
        heard = await hearTake(channels, raw.sampleRate, { tick, onProgress: (f) => (job.progress = f * 0.8) });
        if (!heard || this.buffers.get(clipId) !== raw) return;
        this.heard.set(clipId, heard);
      }
      if (job.signal.aborted) return;
      const res = await tuneTake(channels, raw.sampleRate, heard, params, { signal: job.signal, tick, onProgress: (f) => (job.progress = known ? f : 0.8 + f * 0.2) });
      if (!res || job.signal.aborted) return;
      const buf = new AudioBuffer({ length: raw.length, numberOfChannels: raw.numberOfChannels, sampleRate: raw.sampleRate });
      res.channels.forEach((data, c) => buf.copyToChannel(data as Float32Array<ArrayBuffer>, c));
      this.tuned.set(key, buf);
      this.reversed.delete(key);
      if (this.project) this.settleTuned(this.project);
      this.refreshTakes();
    };
    job.done = this.tuneQueue = this.tuneQueue
      .then(run)
      .catch(() => undefined)
      .then(() => {
        if (this.tuneJobs.get(key) === job) this.tuneJobs.delete(key);
        this.onTuneChange?.();
      });
    this.tuneJobs.set(key, job);
    this.onTuneChange?.();
    return job;
  }

  /**
   * Name the key of what is sung on a track, from its takes (the first two
   * minutes of them). Null when there is no take, or too little clear
   * pitch in them to tell.
   */
  async learnKey(trackId: string): Promise<LearnedKey | null> {
    const track = this.project?.tracks.find((t) => t.id === trackId);
    if (!track) return null;
    const seen = new Set<string>();
    const pitches: PitchTrack[] = [];
    let sec = 0;
    let last = performance.now();
    for (const r of track.regions) {
      if (r.type !== "audio" || seen.has(r.clipId)) continue;
      const raw = this.buffers.get(r.clipId);
      if (!raw) continue;
      seen.add(r.clipId);
      const known = this.heard.get(r.clipId);
      if (known) {
        pitches.push(known.track);
        sec += raw.duration;
        if (sec >= 120) break;
        continue;
      }
      const channels = Array.from({ length: raw.numberOfChannels }, (_, c) => raw.getChannelData(c));
      pitches.push(
        await analysePitch(channels, raw.sampleRate, {
          tick: async () => {
            if (performance.now() - last < 14) return;
            await new Promise<void>((resolve) => setTimeout(resolve, 0));
            last = performance.now();
          },
        }),
      );
      sec += raw.duration;
      if (sec >= 120) break;
    }
    return pitches.length ? learnKey(pitches) : null;
  }

  /** For the "Tuning…" line on a track: is anything still being tuned for it, and how far along. */
  tuneState(trackId: string): { on: boolean; busy: boolean; progress: number; ready: number; total: number } {
    const p = this.project;
    const state = { on: false, busy: false, progress: 0, ready: 0, total: 0 };
    if (!p) return state;
    for (const [key, w] of this.tuneWanted(p)) {
      if (w.trackId !== trackId) continue;
      state.on = true;
      state.total += 1;
      if (this.tuned.has(key)) {
        state.ready += 1;
        continue;
      }
      state.busy = true;
      state.progress = Math.max(state.progress, this.tuneJobs.get(key)?.progress ?? 0);
    }
    return state;
  }

  async render(project: DawProject, opts: RenderOptions = {}): Promise<AudioBuffer> {
    const sampleRate = opts.sampleRate ?? 44100;
    let p = project;
    if (opts.soloTrackId) {
      p = { ...project, tracks: project.tracks.map((t) => ({ ...t, mute: false, solo: t.id === opts.soloTrackId })) };
    }
    const from = Math.max(0, opts.fromStep ?? 0);
    const to = Math.max(from + 1, opts.toStep ?? Math.max(contentEndStep(p), stepsPerBar(p)));
    await this.ensureTuned(p); // an export never goes out half tuned
    const tail = opts.tailSec ?? 2.5;
    const lead = 0.02;
    const dur = lead + stepsToSec(to - from, p.bpm) + tail;
    const off = new OfflineAudioContext(2, Math.ceil(dur * sampleRate), sampleRate);
    const master = buildMaster(off, off.destination);
    applyMaster(master, getMasterPreset(opts.raw ? "raw" : p.master.preset), p.master.volume, off, true);
    const buses = buildBuses(off, master.input);
    const chains = new Map<string, TrackChain>();
    const kits = new Map<string, KitBuffers>();
    for (const track of p.tracks) {
      if (!trackAudible(p.tracks, track)) continue;
      const chain = buildChain(off, buses, master.input);
      applyChainParams(chain, track, true, p.bpm, off, true);
      clockStart(chain, off, track.fx, p.bpm, p.beatsPerBar, lead, from);
      chains.set(track.id, chain);
      if (track.kind === "drums") {
        const id = getKit(track.instrument).id;
        if (!kits.has(id)) kits.set(id, await loadKit(id, sampleRate));
      }
    }
    const sd = stepDurSec(p.bpm);
    const timeOf = (step: number) => lead + (step - from) * sd;
    const { notes, audio } = collectEvents(p, from, to);
    // Previous note per track (chronological), for 808 glide in the render.
    const prevOf = new Map<(typeof notes)[number], { pitch: number; end: number }>();
    {
      const last = new Map<string, { pitch: number; end: number }>();
      for (const ev of [...notes].sort((a, b) => a.step - b.step)) {
        const prev = last.get(ev.trackId);
        if (prev) prevOf.set(ev, prev);
        last.set(ev.trackId, { pitch: ev.pitch, end: ev.step + ev.length });
      }
    }
    for (const ev of notes) {
      const chain = chains.get(ev.trackId);
      const track = p.tracks.find((t) => t.id === ev.trackId);
      if (!chain || !track) continue;
      if (track.kind === "drums") {
        const drum = drumForPitch(ev.pitch);
        if (drum) playDrum(off, chain, kits.get(getKit(track.instrument).id), drum, timeOf(ev.step), ev.velocity);
      } else {
        const gSec = glideSeconds(track.knobs.glide);
        const prev = prevOf.get(ev);
        const glide = gSec > 0.005 && prev && ev.step - prev.end <= 1 ? { fromFreq: midiToFreq(prev.pitch), sec: gSec } : undefined;
        startVoice(off, chain.input, getPatch(track.instrument), track.knobs, ev.pitch, timeOf(ev.step), ev.velocity, ev.length * sd, glide);
      }
    }
    for (const track of p.tracks) {
      const chain = chains.get(track.id);
      if (!chain || !autoKeyOf(track)) continue;
      autoPin(chain, track, from, 0);
      autoRamp(chain, track, from, to, lead, sd, 0.5);
    }
    const fire = (ev: AudioEvent) => {
      const chain = chains.get(ev.trackId);
      const buf = this.bufferFor(p, ev.trackId, ev.region, off);
      if (!chain || !buf) return;
      // regions that run past the export range are cut where the range ends
      const maxSrc = (stepsToSec(to - ev.step, p.bpm) + ev.skipSec) * transposeRate(ev.region.transpose);
      const region = ev.region.dur > maxSrc ? { ...ev.region, dur: Math.max(0.01, maxSrc), fadeOut: 0.01 } : ev.region;
      startAudioRegion(off, chain, buf, region, timeOf(ev.step), ev.skipSec);
    };
    for (const ev of audioCoveringStep(p, from)) fire(ev);
    for (const ev of audio) fire(ev);
    return await off.startRendering();
  }

  /** Tear everything down (leaving the studio). */
  dispose() {
    this.haltTransport();
    this.stopPreview();
    this.allNotesOff();
    this.closeInput();
    for (const job of this.tuneJobs.values()) job.signal.aborted = true;
  }
}

/**
 * One sound through one track's effects, offline, with nothing else in the
 * way: no master chain and no other tracks. What comes back is what the
 * rack does to the signal, so its effects can be measured (and are, in the
 * studio's tests). The reverbs are part of it.
 */
export async function renderThroughRack(input: Float32Array, sampleRate: number, fx: DawFx, opts: { bpm?: number; beatsPerBar?: number; tailSec?: number } = {}): Promise<Float32Array[]> {
  const frames = input.length + Math.ceil((opts.tailSec ?? 0) * sampleRate);
  const off = new OfflineAudioContext(2, Math.max(1, frames), sampleRate);
  const buses = buildBuses(off, off.destination);
  const chain = buildChain(off, buses, off.destination);
  const track: DawTrack = { ...createTrack("audio"), fx, volume: 0.8, pan: 0, mute: false, solo: false };
  applyChainParams(chain, track, true, opts.bpm ?? 120, off, true);
  // the sound starts on the first beat of a bar
  clockStart(chain, off, fx, opts.bpm ?? 120, opts.beatsPerBar ?? 4, 0, 0);
  const buf = new AudioBuffer({ length: input.length, numberOfChannels: 1, sampleRate });
  buf.copyToChannel(input as Float32Array<ArrayBuffer>, 0);
  const src = off.createBufferSource();
  src.buffer = buf;
  src.connect(chain.input);
  src.start(0);
  const out = await off.startRendering();
  return [out.getChannelData(0), out.getChannelData(1)];
}
