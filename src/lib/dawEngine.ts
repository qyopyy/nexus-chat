// 999 Studio — Web Audio engine (1.97.0).
//
// All sound is synthesized or recorded live in the browser — no sample
// files. One graph builder serves both the live AudioContext and the
// OfflineAudioContext WAV export, so what you hear is what you export.
//
// Graph per track: source → HPF → presence EQ → drive → lowpass →
// chorus → volume → pan → master; delay/reverb are shared send buses.

import {
  type DawProject,
  type DawTrack,
  type DrumId,
  clamp,
  cutoffHz,
  eventsAtStep,
  loopDurSec,
  midiToFreq,
  stepDurSec,
  totalSteps,
  transposeRate,
  encodeWav,
} from "./daw";

// ---------------------------------------------------------------------------
// Synth presets (original designs — oscillator/filter/envelope recipes)

export interface SynthPreset {
  id: string;
  name: string;
}

export const SYNTH_PRESETS: SynthPreset[] = [
  { id: "chrome-pluck", name: "Chrome Pluck" },
  { id: "glass-keys", name: "Glass Keys" },
  { id: "satin-pad", name: "Satin Pad" },
  { id: "sub-808", name: "808 Sub" },
  { id: "velvet-bass", name: "Velvet Bass" },
];

export function presetName(id: string): string {
  return SYNTH_PRESETS.find((p) => p.id === id)?.name ?? "Chrome Pluck";
}

// ---------------------------------------------------------------------------
// Shared graph pieces

interface Buses {
  delayIn: GainNode;
  reverbIn: GainNode;
  delayNode: DelayNode;
  out: GainNode; // everything sums here → master
}

interface TrackChain {
  input: GainNode;
  hpf: BiquadFilterNode;
  presence: BiquadFilterNode;
  shaper: WaveShaperNode;
  filter: BiquadFilterNode;
  chorusWet: GainNode;
  lfoDepth: GainNode;
  volume: GainNode;
  panner: StereoPannerNode;
  delaySend: GainNode;
  reverbSend: GainNode;
  analyser: AnalyserNode;
  nodes: AudioNode[]; // keep refs alive
}

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const hit = noiseCache.get(ctx);
  if (hit) return hit;
  const len = Math.floor(ctx.sampleRate);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  noiseCache.set(ctx, buf);
  return buf;
}

function impulseResponse(ctx: BaseAudioContext, seconds = 1.9, decay = 2.6): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  for (let c = 0; c < 2; c++) {
    const data = buf.getChannelData(c);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
  }
  return buf;
}

function buildBuses(ctx: BaseAudioContext, out: GainNode): Buses {
  const delayIn = ctx.createGain();
  delayIn.gain.value = 1;
  const delayNode = ctx.createDelay(2);
  delayNode.delayTime.value = 0.32;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.34;
  const delayReturn = ctx.createGain();
  delayReturn.gain.value = 0.9;
  delayIn.connect(delayNode);
  delayNode.connect(feedback);
  feedback.connect(delayNode);
  delayNode.connect(delayReturn);
  delayReturn.connect(out);

  const reverbIn = ctx.createGain();
  reverbIn.gain.value = 1;
  const verb = ctx.createConvolver();
  verb.buffer = impulseResponse(ctx);
  const verbReturn = ctx.createGain();
  verbReturn.gain.value = 0.9;
  reverbIn.connect(verb);
  verb.connect(verbReturn);
  verbReturn.connect(out);

  return { delayIn, reverbIn, delayNode, out };
}

function driveCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 256;
  const curve = new Float32Array(n);
  const k = 1 + amount * 55;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return curve;
}

function buildChain(ctx: BaseAudioContext, buses: Buses, dest: AudioNode): TrackChain {
  const input = ctx.createGain();
  const hpf = ctx.createBiquadFilter();
  hpf.type = "highpass";
  hpf.frequency.value = 0;
  const presence = ctx.createBiquadFilter();
  presence.type = "peaking";
  presence.frequency.value = 3200;
  presence.Q.value = 0.9;
  presence.gain.value = 0;
  const shaper = ctx.createWaveShaper();
  shaper.oversample = "2x";
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 16000;
  filter.Q.value = 0.7;

  // Chorus: dry + LFO-wobbled delay mixed to one output gain.
  const chorusOut = ctx.createGain();
  const dry = ctx.createGain();
  dry.gain.value = 1;
  const chorusDelay = ctx.createDelay(0.1);
  chorusDelay.delayTime.value = 0.019;
  const chorusWet = ctx.createGain();
  chorusWet.gain.value = 0;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.7;
  const lfoDepth = ctx.createGain();
  lfoDepth.gain.value = 0;
  lfo.connect(lfoDepth);
  lfoDepth.connect(chorusDelay.delayTime);
  filter.connect(dry);
  dry.connect(chorusOut);
  filter.connect(chorusDelay);
  chorusDelay.connect(chorusWet);
  chorusWet.connect(chorusOut);
  lfo.start();

  const volume = ctx.createGain();
  const panner = ctx.createStereoPanner();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;

  input.connect(hpf);
  hpf.connect(presence);
  presence.connect(shaper);
  shaper.connect(filter);
  chorusOut.connect(volume);
  volume.connect(panner);
  panner.connect(dest);
  volume.connect(analyser);

  const delaySend = ctx.createGain();
  delaySend.gain.value = 0;
  chorusOut.connect(delaySend);
  delaySend.connect(buses.delayIn);
  const reverbSend = ctx.createGain();
  reverbSend.gain.value = 0;
  chorusOut.connect(reverbSend);
  reverbSend.connect(buses.reverbIn);

  return {
    input,
    hpf,
    presence,
    shaper,
    filter,
    chorusWet,
    lfoDepth,
    volume,
    panner,
    delaySend,
    reverbSend,
    analyser,
    nodes: [input, hpf, presence, shaper, filter, chorusOut, dry, chorusDelay, chorusWet, lfo, lfoDepth, volume, panner, analyser, delaySend, reverbSend],
  };
}

function applyChainParams(chain: TrackChain, track: DawTrack, ctx: BaseAudioContext) {
  const t = ctx.currentTime;
  const fx = track.fx;
  chain.volume.gain.setTargetAtTime(track.mute ? 0 : track.volume, t, 0.02);
  chain.panner.pan.setTargetAtTime(track.pan, t, 0.02);
  chain.shaper.curve = fx.driveOn ? driveCurve(fx.driveAmt) : null;
  chain.filter.frequency.setTargetAtTime(cutoffHz(fx.cutoff), t, 0.02);
  let chorusAmt = fx.chorusOn ? fx.chorusAmt : 0;
  if (track.kind === "audio") chorusAmt = Math.max(chorusAmt, (track.polish ?? 0) * 0.55);
  chain.chorusWet.gain.setTargetAtTime(chorusAmt * 0.55, t, 0.03);
  chain.lfoDepth.gain.setTargetAtTime(chorusAmt * 0.005, t, 0.03);
  chain.delaySend.gain.setTargetAtTime(fx.delayOn ? fx.delayAmt * 0.8 : 0, t, 0.03);
  chain.reverbSend.gain.setTargetAtTime(fx.reverbOn ? fx.reverbAmt * 0.9 : 0, t, 0.03);
  // Vocal polish: presence lift for audio tracks (EQ sheen, not pitch correction).
  chain.presence.gain.setTargetAtTime(track.kind === "audio" ? (track.polish ?? 0) * 7 : 0, t, 0.03);
  chain.hpf.frequency.setTargetAtTime(track.kind === "audio" ? 65 : 0, t, 0.03);
}

// ---------------------------------------------------------------------------
// Drum synthesis

function noiseHit(
  ctx: BaseAudioContext,
  out: AudioNode,
  when: number,
  dur: number,
  filterType: BiquadFilterType,
  freq: number,
  gainPeak: number,
  q = 0.8,
) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = filterType;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gainPeak, when);
  g.gain.exponentialRampToValueAtTime(0.001, when + dur);
  src.connect(f);
  f.connect(g);
  g.connect(out);
  src.start(when, Math.random() * 0.4);
  src.stop(when + dur + 0.05);
}

function toneHit(
  ctx: BaseAudioContext,
  out: AudioNode,
  when: number,
  type: OscillatorType,
  f0: number,
  f1: number,
  dur: number,
  gainPeak: number,
) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, when);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), when + dur * 0.7);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gainPeak, when);
  g.gain.exponentialRampToValueAtTime(0.001, when + dur);
  osc.connect(g);
  g.connect(out);
  osc.start(when);
  osc.stop(when + dur + 0.05);
}

export function renderDrum(ctx: BaseAudioContext, out: AudioNode, drum: DrumId, when: number, velocity = 1) {
  const v = clamp(velocity, 0.05, 1);
  switch (drum) {
    case "kick":
      toneHit(ctx, out, when, "sine", 155, 46, 0.26, 0.95 * v);
      noiseHit(ctx, out, when, 0.02, "highpass", 3000, 0.25 * v);
      break;
    case "snare":
      noiseHit(ctx, out, when, 0.17, "bandpass", 1900, 0.55 * v, 0.7);
      toneHit(ctx, out, when, "triangle", 196, 150, 0.09, 0.4 * v);
      break;
    case "clap": {
      // three fast bursts + a tail reads as a clap
      for (const off of [0, 0.011, 0.023]) {
        noiseHit(ctx, out, when + off, 0.03, "bandpass", 1250, 0.4 * v, 1.6);
      }
      noiseHit(ctx, out, when + 0.03, 0.14, "bandpass", 1250, 0.32 * v, 1.6);
      break;
    }
    case "hat":
      noiseHit(ctx, out, when, 0.05, "highpass", 7600, 0.32 * v);
      break;
    case "ohat":
      noiseHit(ctx, out, when, 0.34, "highpass", 7200, 0.3 * v);
      break;
    case "rim":
      toneHit(ctx, out, when, "square", 1720, 1500, 0.03, 0.16 * v);
      noiseHit(ctx, out, when, 0.025, "bandpass", 3400, 0.3 * v, 2);
      break;
    case "tom":
      toneHit(ctx, out, when, "sine", 185, 88, 0.24, 0.6 * v);
      break;
    case "crash":
      noiseHit(ctx, out, when, 1.15, "highpass", 5800, 0.36 * v);
      noiseHit(ctx, out, when, 0.5, "bandpass", 9000, 0.18 * v, 0.6);
      break;
  }
}

// ---------------------------------------------------------------------------
// Synth voices

interface LiveVoice {
  stop: (when: number) => void;
}

function adsr(gain: GainNode, when: number, peak: number, attack: number, holdUntil: number, release: number) {
  const g = gain.gain;
  g.setValueAtTime(0.0001, when);
  g.exponentialRampToValueAtTime(Math.max(0.0012, peak), when + Math.max(0.002, attack));
  g.setValueAtTime(Math.max(0.0012, peak), Math.max(when + attack, holdUntil));
  g.exponentialRampToValueAtTime(0.0001, holdUntil + Math.max(0.03, release));
}

export function renderNote(
  ctx: BaseAudioContext,
  out: AudioNode,
  track: DawTrack,
  midi: number,
  when: number,
  durSec: number,
  velocity = 0.9,
): LiveVoice {
  const knobs = track.knobs ?? { tone: 0.7, attack: 0, release: 0.3, detune: 0 };
  const toneMult = 0.25 + knobs.tone * 2.4;
  const freq = midiToFreq(midi);
  const peak = 0.34 * clamp(velocity, 0.05, 1);
  const oscs: OscillatorNode[] = [];
  const voiceGain = ctx.createGain();
  const voiceFilter = ctx.createBiquadFilter();
  voiceFilter.type = "lowpass";
  voiceFilter.Q.value = 0.6;
  voiceFilter.connect(voiceGain);
  voiceGain.connect(out);

  const mk = (type: OscillatorType, detuneCents: number, mult = 1, g = 1) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq * mult;
    o.detune.value = detuneCents;
    const og = ctx.createGain();
    og.gain.value = g;
    o.connect(og);
    og.connect(voiceFilter);
    oscs.push(o);
    return o;
  };

  const preset = track.preset ?? "chrome-pluck";
  let attack = 0.004 + knobs.attack;
  let release = knobs.release;
  switch (preset) {
    case "glass-keys":
      voiceFilter.frequency.value = 4200 * toneMult;
      mk("sine", knobs.detune, 1, 0.9);
      mk("triangle", knobs.detune + 4, 2, 0.32);
      release = Math.max(release, 0.45);
      break;
    case "satin-pad":
      voiceFilter.frequency.value = 1150 * toneMult;
      mk("sawtooth", knobs.detune - 7, 1, 0.42);
      mk("sawtooth", knobs.detune + 7, 1, 0.42);
      attack = Math.max(attack, 0.16);
      release = Math.max(release, 0.8);
      break;
    case "sub-808": {
      voiceFilter.frequency.value = 420 * toneMult;
      const o = mk("sine", knobs.detune, 1, 1);
      o.frequency.setValueAtTime(freq * 2.1, when);
      o.frequency.exponentialRampToValueAtTime(freq, when + 0.09);
      release = Math.max(release, 0.35);
      break;
    }
    case "velvet-bass":
      voiceFilter.frequency.value = 950 * toneMult;
      mk("triangle", knobs.detune, 1, 0.85);
      mk("square", knobs.detune, 0.5, 0.3);
      break;
    case "chrome-pluck":
    default:
      voiceFilter.frequency.value = 2700 * toneMult;
      mk("square", knobs.detune, 1, 0.5);
      mk("square", knobs.detune + 9, 1, 0.3);
      release = Math.min(Math.max(release, 0.12), 0.6);
      break;
  }

  const holdUntil = when + Math.max(0.03, durSec);
  adsr(voiceGain, when, peak, attack, holdUntil, release);
  const stopAt = holdUntil + release + 0.1;
  for (const o of oscs) {
    o.start(when);
    o.stop(stopAt);
  }
  return {
    stop: (w: number) => {
      try {
        voiceGain.gain.cancelScheduledValues(w);
        voiceGain.gain.setTargetAtTime(0.0001, w, 0.03);
        for (const o of oscs) o.stop(w + 0.25);
      } catch {
        /* already stopped */
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Step scheduling (shared by live engine + offline export)

export function scheduleStep(
  ctx: BaseAudioContext,
  project: DawProject,
  step: number,
  when: number,
  chains: Map<string, TrackChain>,
  buffers: Map<string, AudioBuffer>,
) {
  const stepDur = stepDurSec(project.bpm);
  for (const ev of eventsAtStep(project, step)) {
    const chain = chains.get(ev.trackId);
    if (!chain) continue;
    const track = project.tracks.find((t) => t.id === ev.trackId);
    if (!track) continue;
    if (ev.type === "drum") {
      renderDrum(ctx, chain.input, ev.drum, when, ev.velocity);
    } else if (ev.type === "note") {
      renderNote(ctx, chain.input, track, ev.note.pitch, when, ev.note.length * stepDur, ev.note.velocity);
    } else if (ev.type === "clip") {
      const buf = buffers.get(ev.clip.id);
      if (!buf) continue;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = transposeRate(ev.clip.transpose);
      src.connect(chain.input);
      src.start(when);
    }
  }
}

function buildProjectChains(ctx: BaseAudioContext, buses: Buses, project: DawProject): Map<string, TrackChain> {
  const chains = new Map<string, TrackChain>();
  for (const track of project.tracks) {
    const chain = buildChain(ctx, buses, buses.out);
    applyChainParams(chain, track, ctx);
    chains.set(track.id, chain);
  }
  buses.delayNode.delayTime.value = stepDurSec(project.bpm) * 3; // dotted 8th
  return chains;
}

// ---------------------------------------------------------------------------
// Live engine

export class DawEngine {
  private ctx: AudioContext | null = null;
  private masterIn: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private buses: Buses | null = null;
  private chains = new Map<string, TrackChain>();
  private project: DawProject | null = null;
  readonly buffers = new Map<string, AudioBuffer>();

  playing = false;
  private timer: number | null = null;
  private nextStep = 0;
  private nextStepTime = 0;
  private playStartedAt = 0;
  private playStartStep = 0;
  onStep: ((stepFloat: number) => void) | null = null;

  private mediaStream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private recordChunks: Blob[] = [];
  recording = false;

  private liveVoices = new Map<string, LiveVoice>();

  ensure(): AudioContext {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return this.ctx;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    this.ctx = ctx;
    this.masterIn = ctx.createGain();
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.masterIn.connect(this.masterGain);
    this.masterGain.connect(comp);
    comp.connect(ctx.destination);
    this.buses = buildBuses(ctx, this.masterIn);
    if (this.project) this.rebuildChains();
    return ctx;
  }

  get context(): AudioContext | null {
    return this.ctx;
  }

  setMasterVolume(v: number) {
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(clamp(v, 0, 1), this.ctx.currentTime, 0.02);
    }
  }

  setProject(project: DawProject) {
    this.project = project;
    if (this.ctx && this.buses) {
      this.buses.delayNode.delayTime.setTargetAtTime(stepDurSec(project.bpm) * 3, this.ctx.currentTime, 0.03);
      this.rebuildChains();
    }
  }

  private rebuildChains() {
    if (!this.ctx || !this.buses || !this.project) return;
    // Reuse chains where possible; params are cheap to re-apply.
    for (const track of this.project.tracks) {
      let chain = this.chains.get(track.id);
      if (!chain) {
        chain = buildChain(this.ctx, this.buses, this.buses.out);
        this.chains.set(track.id, chain);
      }
      applyChainParams(chain, track, this.ctx);
    }
    for (const id of [...this.chains.keys()]) {
      if (!this.project.tracks.some((t) => t.id === id)) this.chains.delete(id);
    }
  }

  private tick = () => {
    if (!this.ctx || !this.project || !this.playing) return;
    const ahead = 0.14;
    const stepDur = stepDurSec(this.project.bpm);
    while (this.nextStepTime < this.ctx.currentTime + ahead) {
      scheduleStep(this.ctx, this.project, this.nextStep, this.nextStepTime, this.chains, this.buffers);
      this.nextStep = (this.nextStep + 1) % totalSteps(this.project);
      this.nextStepTime += stepDur;
    }
    if (this.onStep) this.onStep(this.positionSteps());
  };

  /** Current playhead position in fractional steps (0 when stopped). */
  positionSteps(): number {
    if (!this.ctx || !this.project || !this.playing) return 0;
    const stepDur = stepDurSec(this.project.bpm);
    const total = totalSteps(this.project);
    const pos = this.playStartStep + (this.ctx.currentTime - this.playStartedAt) / stepDur;
    return ((pos % total) + total) % total;
  }

  start(fromStep = 0) {
    const ctx = this.ensure();
    if (!this.project) return;
    this.stopTransport(false);
    this.playing = true;
    const total = totalSteps(this.project);
    this.nextStep = ((Math.floor(fromStep) % total) + total) % total;
    this.nextStepTime = ctx.currentTime + 0.06;
    this.playStartedAt = this.nextStepTime;
    this.playStartStep = this.nextStep;
    this.timer = window.setInterval(this.tick, 25);
    this.tick();
  }

  private stopTransport(notify = true) {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.playing = false;
    if (notify && this.onStep) this.onStep(0);
  }

  stop() {
    this.stopTransport(true);
  }

  // -- live playing ---------------------------------------------------------

  playDrumNow(track: DawTrack, drum: DrumId) {
    const ctx = this.ensure();
    this.rebuildChains();
    const chain = this.chains.get(track.id);
    if (chain) renderDrum(ctx, chain.input, drum, ctx.currentTime + 0.01, 1);
  }

  noteOn(track: DawTrack, midi: number) {
    const ctx = this.ensure();
    this.rebuildChains();
    const chain = this.chains.get(track.id);
    if (!chain) return;
    const key = `${track.id}:${midi}`;
    this.noteOff(track, midi);
    const voice = renderNote(ctx, chain.input, track, midi, ctx.currentTime + 0.01, 4, 0.9);
    this.liveVoices.set(key, voice);
  }

  noteOff(track: DawTrack, midi: number) {
    if (!this.ctx) return;
    const key = `${track.id}:${midi}`;
    const voice = this.liveVoices.get(key);
    if (voice) {
      voice.stop(this.ctx.currentTime);
      this.liveVoices.delete(key);
    }
  }

  getLevel(trackId: string): number {
    const chain = this.chains.get(trackId);
    if (!chain) return 0;
    const data = new Float32Array(chain.analyser.fftSize);
    chain.analyser.getFloatTimeDomainData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
    return Math.min(1, Math.sqrt(sum / data.length) * 2.4);
  }

  // -- recording ------------------------------------------------------------

  async startRecording(): Promise<void> {
    const ctx = this.ensure();
    void ctx;
    this.mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    this.recordChunks = [];
    const mime = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((m) => {
      try {
        return typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m);
      } catch {
        return false;
      }
    });
    this.recorder = mime ? new MediaRecorder(this.mediaStream, { mimeType: mime }) : new MediaRecorder(this.mediaStream);
    this.recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.recordChunks.push(e.data);
    };
    this.recorder.start(120);
    this.recording = true;
  }

  async stopRecording(): Promise<{ blob: Blob; buffer: AudioBuffer; durationSec: number }> {
    const ctx = this.ensure();
    const recorder = this.recorder;
    if (!recorder) throw new Error("Not recording");
    const done = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });
    recorder.stop();
    await done;
    this.recording = false;
    this.mediaStream?.getTracks().forEach((t) => t.stop());
    this.mediaStream = null;
    this.recorder = null;
    const blob = new Blob(this.recordChunks, { type: recorder.mimeType || "audio/webm" });
    const raw = await blob.arrayBuffer();
    const buffer = await ctx.decodeAudioData(raw.slice(0));
    return { blob, buffer, durationSec: buffer.duration };
  }

  async loadClipBuffer(clipId: string, blob: Blob): Promise<AudioBuffer> {
    const ctx = this.ensure();
    const raw = await blob.arrayBuffer();
    const buffer = await ctx.decodeAudioData(raw.slice(0));
    this.buffers.set(clipId, buffer);
    return buffer;
  }

  // -- export ---------------------------------------------------------------

  async exportWav(project: DawProject): Promise<Blob> {
    const sampleRate = 44100;
    const dur = loopDurSec(project);
    const off = new OfflineAudioContext(2, Math.ceil(dur * sampleRate), sampleRate);
    const masterIn = off.createGain();
    const comp = off.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    masterIn.connect(comp);
    comp.connect(off.destination);
    const buses = buildBuses(off, masterIn);
    const chains = buildProjectChains(off, buses, project);
    const stepDur = stepDurSec(project.bpm);
    const total = totalSteps(project);
    for (let s = 0; s < total; s++) {
      scheduleStep(off, project, s, 0.05 + s * stepDur, chains, this.buffers);
    }
    const rendered = await off.startRendering();
    const wav = encodeWav([rendered.getChannelData(0), rendered.getChannelData(1)], sampleRate);
    return new Blob([wav.buffer as ArrayBuffer], { type: "audio/wav" });
  }
}
