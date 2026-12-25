// 999 Studio — pure DAW core (1.97.0).
//
// Everything in this module is free of DOM/Web Audio so it can be unit
// tested: project model + validation, music-theory helpers, sequencer
// math (which events fire on which step), demo-project seeding and the
// 16-bit WAV encoder used by the exporter. The Web Audio engine lives in
// dawEngine.ts and the device storage in dawStore.ts.

export const STEPS_PER_BAR = 16; // 16th notes
export const MIN_BPM = 40;
export const MAX_BPM = 240;

export type DrumId = "kick" | "snare" | "clap" | "hat" | "ohat" | "rim" | "tom" | "crash";

export const DRUMS: { id: DrumId; label: string; short: string }[] = [
  { id: "kick", label: "Kick", short: "KCK" },
  { id: "snare", label: "Snare", short: "SNR" },
  { id: "clap", label: "Clap", short: "CLP" },
  { id: "hat", label: "Hat", short: "HAT" },
  { id: "ohat", label: "Open Hat", short: "OHH" },
  { id: "rim", label: "Rim", short: "RIM" },
  { id: "tom", label: "Tom", short: "TOM" },
  { id: "crash", label: "Crash", short: "CRS" },
];

export const DRUM_IDS = DRUMS.map((d) => d.id) as DrumId[];

export type ScaleId =
  | "major"
  | "minor"
  | "harmonicMinor"
  | "dorian"
  | "phrygian"
  | "minorPent"
  | "majorPent"
  | "blues";

export const SCALES: Record<ScaleId, { label: string; intervals: number[] }> = {
  major: { label: "Major", intervals: [0, 2, 4, 5, 7, 9, 11] },
  minor: { label: "Natural Minor", intervals: [0, 2, 3, 5, 7, 8, 10] },
  harmonicMinor: { label: "Harmonic Minor", intervals: [0, 2, 3, 5, 7, 8, 11] },
  dorian: { label: "Dorian", intervals: [0, 2, 3, 5, 7, 9, 10] },
  phrygian: { label: "Phrygian", intervals: [0, 1, 3, 5, 7, 8, 10] },
  minorPent: { label: "Minor Pentatonic", intervals: [0, 3, 5, 7, 10] },
  majorPent: { label: "Major Pentatonic", intervals: [0, 2, 4, 7, 9] },
  blues: { label: "Blues", intervals: [0, 3, 5, 6, 7, 10] },
};

export const SCALE_IDS = Object.keys(SCALES) as ScaleId[];

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function noteName(midi: number): string {
  const pc = ((Math.round(midi) % 12) + 12) % 12;
  return `${NOTE_NAMES[pc]}${Math.floor(Math.round(midi) / 12) - 1}`;
}

/** Pitch classes (0–11) of a scale rooted at `root` (a pitch class). */
export function scalePitchClasses(root: number, scale: ScaleId): number[] {
  const r = ((root % 12) + 12) % 12;
  return SCALES[scale].intervals.map((i) => (r + i) % 12).sort((a, b) => a - b);
}

export function isInScale(midi: number, root: number, scale: ScaleId): boolean {
  const pc = ((Math.round(midi) % 12) + 12) % 12;
  return scalePitchClasses(root, scale).includes(pc);
}

/** Nearest in-scale midi to `midi` (ties resolve downward). */
export function snapToScale(midi: number, root: number, scale: ScaleId): number {
  const m = Math.round(midi);
  if (isInScale(m, root, scale)) return m;
  for (let d = 1; d <= 6; d++) {
    if (isInScale(m - d, root, scale)) return m - d;
    if (isInScale(m + d, root, scale)) return m + d;
  }
  return m;
}

/** Semitone transpose → playbackRate multiplier (real pitch shift by resampling). */
export function transposeRate(semitones: number): number {
  return Math.pow(2, clamp(Math.round(semitones), -24, 24) / 12);
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function clampBpm(bpm: number): number {
  return clamp(Math.round(Number.isFinite(bpm) ? bpm : 120), MIN_BPM, MAX_BPM);
}

let uidCounter = 0;
export function uid(prefix = "id"): string {
  uidCounter += 1;
  const rand = Math.floor(Math.random() * 0xffffffff).toString(36);
  return `${prefix}_${Date.now().toString(36)}${uidCounter.toString(36)}${rand}`;
}

// ---------------------------------------------------------------------------
// Project model

export interface DawFx {
  delayOn: boolean;
  delayAmt: number; // 0..1 send
  reverbOn: boolean;
  reverbAmt: number; // 0..1 send
  driveOn: boolean;
  driveAmt: number; // 0..1
  cutoff: number; // 0..1 → 120Hz..16kHz (log)
  chorusOn: boolean;
  chorusAmt: number; // 0..1 wet
}

export function defaultFx(): DawFx {
  return {
    delayOn: false,
    delayAmt: 0.3,
    reverbOn: false,
    reverbAmt: 0.3,
    driveOn: false,
    driveAmt: 0.3,
    cutoff: 1,
    chorusOn: false,
    chorusAmt: 0.3,
  };
}

/** cutoff knob 0..1 → Hz on a log scale. */
export function cutoffHz(v: number): number {
  const t = clamp(v, 0, 1);
  return Math.round(120 * Math.pow(16000 / 120, t));
}

export interface DawNote {
  id: string;
  pitch: number; // midi
  start: number; // step index (16ths from loop start)
  length: number; // steps, >= 1
  velocity: number; // 0..1
}

export interface DawClipMeta {
  id: string;
  name: string;
  startStep: number;
  /** Natural (untransposed) duration in seconds, as recorded. */
  durationSec: number;
  /** Semitone transpose applied at playback via playbackRate. */
  transpose: number;
}

export interface DawSynthKnobs {
  tone: number; // 0..1 → filter multiplier
  attack: number; // seconds added 0..0.4
  release: number; // seconds 0.05..2
  detune: number; // cents -50..50
}

export function defaultKnobs(): DawSynthKnobs {
  return { tone: 0.7, attack: 0, release: 0.3, detune: 0 };
}

export type TrackKind = "drums" | "keys" | "audio";

export interface DawTrack {
  id: string;
  kind: TrackKind;
  name: string;
  color: string;
  volume: number; // 0..1
  pan: number; // -1..1
  mute: boolean;
  solo: boolean;
  fx: DawFx;
  /** drums only: per-drum step rows, length = totalSteps */
  steps?: Record<DrumId, boolean[]>;
  /** keys only */
  notes?: DawNote[];
  preset?: string;
  knobs?: DawSynthKnobs;
  /** audio only */
  clips?: DawClipMeta[];
  /** audio only: vocal polish strength 0..1 (presence EQ + chorus sheen) */
  polish?: number;
}

export interface DawProject {
  version: 1;
  id: string;
  name: string;
  bpm: number;
  root: number; // pitch class 0..11
  scale: ScaleId;
  bars: number; // loop length in bars, 1..8
  tracks: DawTrack[];
  createdAt: number;
  updatedAt: number;
}

export function totalSteps(p: Pick<DawProject, "bars">): number {
  return clamp(Math.round(p.bars) || 1, 1, 8) * STEPS_PER_BAR;
}

export function stepDurSec(bpm: number): number {
  return 60 / clampBpm(bpm) / 4;
}

export function loopDurSec(p: Pick<DawProject, "bars" | "bpm">): number {
  return totalSteps(p) * stepDurSec(p.bpm);
}

/** Position display: step → "bar.beat" (1-based bar, beat within bar). */
export function stepToBarBeat(step: number): { bar: number; beat: number } {
  const s = Math.max(0, Math.floor(step));
  return { bar: Math.floor(s / STEPS_PER_BAR) + 1, beat: Math.floor((s % STEPS_PER_BAR) / 4) + 1 };
}

export const TRACK_COLORS = ["#E10600", "#FF5A1F", "#FFB300", "#C6FF00", "#00E07A", "#00C2FF", "#7C5CFF", "#FF3D8A"];

export function emptySteps(steps: number): Record<DrumId, boolean[]> {
  const out = {} as Record<DrumId, boolean[]>;
  for (const d of DRUM_IDS) out[d] = new Array<boolean>(steps).fill(false);
  return out;
}

export function createTrack(kind: TrackKind, steps: number, index = 0): DawTrack {
  const base: DawTrack = {
    id: uid("trk"),
    kind,
    name: kind === "drums" ? "Drums" : kind === "keys" ? "Keys" : "Vocals",
    color: TRACK_COLORS[index % TRACK_COLORS.length],
    volume: 0.85,
    pan: 0,
    mute: false,
    solo: false,
    fx: defaultFx(),
  };
  if (kind === "drums") base.steps = emptySteps(steps);
  if (kind === "keys") {
    base.notes = [];
    base.preset = "chrome-pluck";
    base.knobs = defaultKnobs();
  }
  if (kind === "audio") {
    base.clips = [];
    base.polish = 0;
  }
  return base;
}

export function createProject(name: string, bpm = 120, root = 9, scale: ScaleId = "minor", bars = 4): DawProject {
  const now = Date.now();
  const p: DawProject = {
    version: 1,
    id: uid("prj"),
    name: name.trim() || "Untitled 999",
    bpm: clampBpm(bpm),
    root: ((root % 12) + 12) % 12,
    scale: SCALES[scale] ? scale : "minor",
    bars: clamp(Math.round(bars) || 4, 1, 8),
    tracks: [],
    createdAt: now,
    updatedAt: now,
  };
  p.tracks = [createTrack("drums", totalSteps(p), 0), createTrack("keys", totalSteps(p), 1)];
  return p;
}

function setSteps(track: DawTrack, drum: DrumId, steps: number[]) {
  if (!track.steps) return;
  for (const s of steps) if (s >= 0 && s < track.steps[drum].length) track.steps[drum][s] = true;
}

/** Seeded demo so the studio opens with a playing loop (A minor, 140 BPM, 2 bars). */
export function createDemoProject(): DawProject {
  const p = createProject("Midnight 999 (Demo)", 140, 9, "minor", 2);
  const steps = totalSteps(p);
  const drums = p.tracks[0];
  drums.name = "999 Drums";
  // Trap-leaning pattern over 2 bars.
  setSteps(drums, "kick", [0, 7, 10, 16, 22, 26]);
  setSteps(drums, "snare", [8, 24]);
  setSteps(drums, "clap", [8, 24]);
  setSteps(drums, "hat", [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 31]);
  setSteps(drums, "ohat", [14, 30]);
  setSteps(drums, "rim", [3, 19]);
  setSteps(drums, "tom", [27]);
  setSteps(drums, "crash", [0]);
  const keys = p.tracks[1];
  keys.name = "Chrome Keys";
  keys.preset = "chrome-pluck";
  const arp: [number, number][] = [
    // bar 1: Am — A2 C3 E3 A3
    [45, 0], [48, 4], [52, 8], [57, 12],
    // bar 2: F — F2 A2 C3 F3
    [41, 16], [45, 20], [48, 24], [53, 28],
  ];
  keys.notes = arp.map(([pitch, start]) => ({ id: uid("nte"), pitch, start, length: 3, velocity: 0.9 }));
  const bass = createTrack("keys", steps, 2);
  bass.name = "Sub Bass";
  bass.preset = "sub-808";
  bass.color = TRACK_COLORS[5];
  bass.notes = [
    { id: uid("nte"), pitch: 33, start: 0, length: 14, velocity: 1 },
    { id: uid("nte"), pitch: 29, start: 16, length: 14, velocity: 1 },
  ];
  p.tracks.push(bass);
  return p;
}

// ---------------------------------------------------------------------------
// Sequencer: which events fire on a given step

export type DawEvent =
  | { type: "drum"; trackId: string; drum: DrumId; velocity: number }
  | { type: "note"; trackId: string; note: DawNote }
  | { type: "clip"; trackId: string; clip: DawClipMeta };

/** A track is audible unless muted, or any track is solo'd and this isn't. */
export function trackAudible(tracks: DawTrack[], track: DawTrack): boolean {
  if (track.mute) return false;
  const anySolo = tracks.some((t) => t.solo);
  if (anySolo && !track.solo) return false;
  return true;
}

export function eventsAtStep(project: DawProject, step: number): DawEvent[] {
  const out: DawEvent[] = [];
  const s = ((step % totalSteps(project)) + totalSteps(project)) % totalSteps(project);
  for (const track of project.tracks) {
    if (!trackAudible(project.tracks, track)) continue;
    if (track.kind === "drums" && track.steps) {
      for (const d of DRUM_IDS) {
        if (track.steps[d][s]) out.push({ type: "drum", trackId: track.id, drum: d, velocity: 1 });
      }
    } else if (track.kind === "keys" && track.notes) {
      for (const n of track.notes) {
        if (n.start === s) out.push({ type: "note", trackId: track.id, note: n });
      }
    } else if (track.kind === "audio" && track.clips) {
      for (const c of track.clips) {
        if (c.startStep === s) out.push({ type: "clip", trackId: track.id, clip: c });
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Serialization (device-local storage format)

function sanitizeFx(raw: unknown): DawFx {
  const d = defaultFx();
  if (!raw || typeof raw !== "object") return d;
  const r = raw as Partial<DawFx>;
  const num = (v: unknown, fb: number) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, 0, 1) : fb);
  return {
    delayOn: !!r.delayOn,
    delayAmt: num(r.delayAmt, d.delayAmt),
    reverbOn: !!r.reverbOn,
    reverbAmt: num(r.reverbAmt, d.reverbAmt),
    driveOn: !!r.driveOn,
    driveAmt: num(r.driveAmt, d.driveAmt),
    cutoff: num(r.cutoff, d.cutoff),
    chorusOn: !!r.chorusOn,
    chorusAmt: num(r.chorusAmt, d.chorusAmt),
  };
}

function sanitizeTrack(raw: unknown, steps: number, index: number): DawTrack | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<DawTrack>;
  const kind: TrackKind = r.kind === "drums" || r.kind === "audio" ? r.kind : "keys";
  const t: DawTrack = {
    id: typeof r.id === "string" && r.id ? r.id : uid("trk"),
    kind,
    name: typeof r.name === "string" && r.name ? r.name.slice(0, 40) : "Track",
    color: typeof r.color === "string" && r.color ? r.color : TRACK_COLORS[index % TRACK_COLORS.length],
    volume: typeof r.volume === "number" ? clamp(r.volume, 0, 1) : 0.85,
    pan: typeof r.pan === "number" ? clamp(r.pan, -1, 1) : 0,
    mute: !!r.mute,
    solo: !!r.solo,
    fx: sanitizeFx(r.fx),
  };
  if (kind === "drums") {
    t.steps = emptySteps(steps);
    const rawSteps = (r.steps ?? {}) as Partial<Record<DrumId, unknown>>;
    for (const d of DRUM_IDS) {
      const row = rawSteps[d];
      if (Array.isArray(row)) {
        for (let i = 0; i < Math.min(steps, row.length); i++) t.steps[d][i] = !!row[i];
      }
    }
  }
  if (kind === "keys") {
    t.notes = [];
    if (Array.isArray(r.notes)) {
      for (const rn of r.notes as Partial<DawNote>[]) {
        if (!rn || typeof rn.pitch !== "number" || typeof rn.start !== "number") continue;
        t.notes.push({
          id: typeof rn.id === "string" && rn.id ? rn.id : uid("nte"),
          pitch: clamp(Math.round(rn.pitch), 0, 127),
          start: clamp(Math.round(rn.start), 0, steps - 1),
          length: clamp(Math.round(rn.length ?? 2), 1, steps),
          velocity: typeof rn.velocity === "number" ? clamp(rn.velocity, 0.05, 1) : 0.9,
        });
      }
    }
    t.preset = typeof r.preset === "string" && r.preset ? r.preset : "chrome-pluck";
    const k = (r.knobs ?? {}) as Partial<DawSynthKnobs>;
    t.knobs = {
      tone: typeof k.tone === "number" ? clamp(k.tone, 0, 1) : 0.7,
      attack: typeof k.attack === "number" ? clamp(k.attack, 0, 0.4) : 0,
      release: typeof k.release === "number" ? clamp(k.release, 0.05, 2) : 0.3,
      detune: typeof k.detune === "number" ? clamp(k.detune, -50, 50) : 0,
    };
  }
  if (kind === "audio") {
    t.clips = [];
    if (Array.isArray(r.clips)) {
      for (const rc of r.clips as Partial<DawClipMeta>[]) {
        if (!rc || typeof rc.id !== "string" || !rc.id) continue;
        t.clips.push({
          id: rc.id,
          name: typeof rc.name === "string" && rc.name ? rc.name.slice(0, 60) : "Recording",
          startStep: clamp(Math.round(rc.startStep ?? 0), 0, steps - 1),
          durationSec: typeof rc.durationSec === "number" && rc.durationSec > 0 ? rc.durationSec : 1,
          transpose: typeof rc.transpose === "number" ? clamp(Math.round(rc.transpose), -24, 24) : 0,
        });
      }
    }
    t.polish = typeof r.polish === "number" ? clamp(r.polish, 0, 1) : 0;
  }
  return t;
}

export function sanitizeProject(raw: unknown): DawProject | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<DawProject>;
  if (typeof r.id !== "string" || !r.id) return null;
  const bars = clamp(Math.round(typeof r.bars === "number" ? r.bars : 4) || 4, 1, 8);
  const steps = bars * STEPS_PER_BAR;
  const tracks: DawTrack[] = [];
  if (Array.isArray(r.tracks)) {
    r.tracks.forEach((t, i) => {
      const st = sanitizeTrack(t, steps, i);
      if (st) tracks.push(st);
    });
  }
  return {
    version: 1,
    id: r.id,
    name: typeof r.name === "string" && r.name.trim() ? r.name.slice(0, 60) : "Untitled 999",
    bpm: clampBpm(typeof r.bpm === "number" ? r.bpm : 120),
    root: ((Math.round(typeof r.root === "number" ? r.root : 9) % 12) + 12) % 12,
    scale: typeof r.scale === "string" && r.scale in SCALES ? (r.scale as ScaleId) : "minor",
    bars,
    tracks,
    createdAt: typeof r.createdAt === "number" ? r.createdAt : Date.now(),
    updatedAt: typeof r.updatedAt === "number" ? r.updatedAt : Date.now(),
  };
}

export function serializeProject(p: DawProject): string {
  return JSON.stringify(p);
}

export function parseProject(json: string): DawProject | null {
  try {
    return sanitizeProject(JSON.parse(json));
  } catch {
    return null;
  }
}

/* ── Project export / import (1.98.0) ─────────────────────────────────
 * A bundle is a small JSON envelope around one or more projects, for
 * moving work between devices or sharing a beat with a friend. Audio
 * takes are NOT in the bundle — their blobs live in the device's
 * IndexedDB — so an imported project keeps its patterns, notes and
 * mixer, and its audio clips show as silent placeholders until the
 * take exists on that device. The UI says exactly that. */

export type DawBundle = { app: "999-studio"; version: 1; exportedAt: number; projects: DawProject[] };

export function exportProjectsBundle(projects: readonly DawProject[]): string {
  const bundle: DawBundle = { app: "999-studio", version: 1, exportedAt: Date.now(), projects: projects.map((p) => JSON.parse(serializeProject(p)) as DawProject) };
  return JSON.stringify(bundle, null, 2);
}

/**
 * Parse an exported bundle (or a bare single project) back into clean
 * projects. Imported projects get FRESH ids so an import can never
 * overwrite a project already on the device. Returns null when the
 * text isn't a bundle/project at all; `skipped` counts entries that
 * failed sanitizing.
 */
export function parseProjectsBundle(json: string): { projects: DawProject[]; skipped: number } | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  let list: unknown[] | null = null;
  if (raw && typeof raw === "object" && "app" in raw && (raw as DawBundle).app !== "999-studio") return null;
  if (raw && typeof raw === "object" && (raw as DawBundle).app === "999-studio" && Array.isArray((raw as DawBundle).projects)) {
    list = (raw as DawBundle).projects;
  } else if (raw && typeof raw === "object" && Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === "object") {
    list = [raw];
  }
  if (!list) return null;
  const projects: DawProject[] = [];
  let skipped = 0;
  for (const item of list.slice(0, 100)) {
    const p = sanitizeProject(item);
    if (!p) {
      skipped++;
      continue;
    }
    projects.push({ ...p, id: uid("prj"), updatedAt: Date.now() });
  }
  return { projects, skipped };
}

/** Changing the bar count resizes drum rows and drops out-of-range notes/clips. */
export function resizeProject(p: DawProject, bars: number): DawProject {
  const next: DawProject = { ...p, bars: clamp(Math.round(bars) || 1, 1, 8) };
  const steps = totalSteps(next);
  next.tracks = p.tracks.map((t) => {
    const copy: DawTrack = { ...t, fx: { ...t.fx } };
    if (t.kind === "drums" && t.steps) {
      const rows = emptySteps(steps);
      for (const d of DRUM_IDS) {
        for (let i = 0; i < Math.min(steps, t.steps[d].length); i++) rows[d][i] = t.steps[d][i];
      }
      copy.steps = rows;
    }
    if (t.kind === "keys" && t.notes) {
      copy.notes = t.notes.filter((n) => n.start < steps).map((n) => ({ ...n, length: Math.min(n.length, steps - n.start) }));
    }
    if (t.kind === "audio" && t.clips) {
      copy.clips = t.clips.filter((c) => c.startStep < steps);
    }
    return copy;
  });
  return next;
}

// ---------------------------------------------------------------------------
// Waveform + WAV

/** Min/max peak pairs for drawing a waveform. Returns 2*buckets values. */
export function waveformPeaks(samples: ArrayLike<number>, buckets: number): Float32Array {
  const out = new Float32Array(Math.max(1, buckets) * 2);
  const n = samples.length;
  if (n === 0) return out;
  const per = n / buckets;
  for (let b = 0; b < buckets; b++) {
    let lo = 0;
    let hi = 0;
    const start = Math.floor(b * per);
    const end = Math.min(n, Math.floor((b + 1) * per));
    for (let i = start; i < end; i++) {
      const v = samples[i];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    out[b * 2] = lo;
    out[b * 2 + 1] = hi;
  }
  return out;
}

/** Encode channel Float32Arrays as a 16-bit PCM WAV file. */
export function encodeWav(channels: Float32Array[], sampleRate: number): Uint8Array {
  const numCh = Math.max(1, channels.length);
  const frames = channels[0]?.length ?? 0;
  const bytesPerSample = 2;
  const blockAlign = numCh * bytesPerSample;
  const dataSize = frames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numCh, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);
  let off = 44;
  for (let f = 0; f < frames; f++) {
    for (let c = 0; c < numCh; c++) {
      const v = clamp(channels[c]?.[f] ?? 0, -1, 1);
      view.setInt16(off, Math.round(v * 32767), true);
      off += 2;
    }
  }
  return new Uint8Array(buffer);
}
