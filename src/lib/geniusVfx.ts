/**
 * Genius VFX engine (1.90.0; occult scenes + Spin style 1.91.0) — pure
 * analysis + choreography logic.
 *
 * The Genius player taps the playing <audio> element with a Web Audio
 * AnalyserNode (owned by GeniusPanel — one graph per element, created
 * there). This module turns the analyser's byte-frequency frames into a
 * per-frame signal — bass / mid / treble band energies, overall energy,
 * a beat pulse from an energy-spike onset detector, and (1.96.0) a
 * flash pulse fired only by strong beats and onsets — and decides,
 * for the "Auto" VFX choice, which scene the song's current section
 * calls for. Everything here is deterministic signal processing over the
 * real audio: no pre-baked animation, no ML model, and the UI copy says
 * exactly that ("reacts to your song's beat & energy").
 *
 * When Web Audio is unavailable (autoplay policy, tainted source), the
 * fallback signal derives the same shape from the lyric timestamps:
 * a pulse on every line change that decays while the line plays.
 */

import {
  activeLineIndex,
  geniusPulse,
  isGeniusVfxId,
  type GeniusVfxId,
  type GeniusVfxSceneId,
  type LyricLine,
} from "./genius.ts";

export const clamp01 = (n: number): number => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

/* ── band energies ──────────────────────────────────────────────────── */

export type BandEnergies = {
  /** 20–250 Hz: kick, bass, the "weight" of the song. */
  bass: number;
  /** 250 Hz–4 kHz: voice, melody, body. */
  mid: number;
  /** 4–16 kHz: hats, air, sizzle. */
  treble: number;
  /** Mean of the three bands. */
  energy: number;
};

const BANDS: { key: "bass" | "mid" | "treble"; lo: number; hi: number; gain: number }[] = [
  { key: "bass", lo: 20, hi: 250, gain: 1.15 },
  { key: "mid", lo: 250, hi: 4000, gain: 1.1 },
  { key: "treble", lo: 4000, hi: 16000, gain: 1.35 },
];

/**
 * Average an AnalyserNode byte-frequency frame into band energies.
 * `freq` has fftSize/2 bins spanning 0..sampleRate/2 Hz. Pure: the same
 * frame in always gives the same energies out.
 */
export function bandEnergies(freq: ArrayLike<number>, sampleRate: number, fftSize: number): BandEnergies {
  const out: BandEnergies = { bass: 0, mid: 0, treble: 0, energy: 0 };
  const bins = freq?.length ?? 0;
  if (!bins || !(sampleRate > 0) || !(fftSize > 0)) return out;
  const binHz = sampleRate / fftSize;
  for (const band of BANDS) {
    let sum = 0;
    let n = 0;
    const first = Math.max(0, Math.floor(band.lo / binHz));
    const last = Math.min(bins - 1, Math.ceil(band.hi / binHz) - 1);
    for (let i = first; i <= last; i++) {
      sum += freq[i] ?? 0;
      n++;
    }
    out[band.key] = n ? clamp01((sum / n / 255) * band.gain) : 0;
  }
  out.energy = clamp01((out.bass + out.mid + out.treble) / 3);
  return out;
}

/* ── beat / onset detection ─────────────────────────────────────────── */

export type BeatEvent = { beat: boolean; /** 0..1 — how far the spike clears the local average. */ strength: number };

/**
 * Energy-spike onset detector over the bass band: a beat fires when the
 * current bass energy clears the rolling average of the recent past by
 * `ratio`, is loud enough to matter (`minEnergy`), and the refractory
 * window since the last beat has passed (so a sustained loud passage
 * doesn't machine-gun). Feed it one bass value per animation frame.
 */
export function createBeatDetector(opts?: { history?: number; ratio?: number; minEnergy?: number; refractoryMs?: number }) {
  const historySize = Math.max(4, opts?.history ?? 43);
  const ratio = opts?.ratio ?? 1.35;
  const minEnergy = opts?.minEnergy ?? 0.22;
  const refractoryMs = opts?.refractoryMs ?? 240;
  const history: number[] = [];
  let lastBeatAt = -Infinity;
  return {
    update(bass: number, nowMs: number): BeatEvent {
      const v = clamp01(bass);
      let beat = false;
      let strength = 0;
      if (history.length >= 8) {
        const avg = history.reduce((a, b) => a + b, 0) / history.length;
        if (v > avg * ratio && v >= minEnergy && nowMs - lastBeatAt >= refractoryMs) {
          beat = true;
          strength = clamp01((v - avg) / Math.max(0.05, 1 - avg));
          lastBeatAt = nowMs;
        }
      }
      history.push(v);
      if (history.length > historySize) history.shift();
      return { beat, strength };
    },
    reset() {
      history.length = 0;
      lastBeatAt = -Infinity;
    },
  };
}

/* ── flash pulse (1.96.0) ───────────────────────────────────────────── */

export type FlashInput = {
  /** A detected beat fired this frame. */
  beat: boolean;
  /** 0..1 — how far the beat's spike cleared the local average. */
  strength: number;
  /** A strong treble onset fired this frame (hats, snares, drops). */
  onset: boolean;
};

/** A beat only flashes when it is a real hit, not background thump. */
export const FLASH_BEAT_MIN_STRENGTH = 0.35;
/** Flash decay horizon: bright attack, gone in a few hundred ms. */
export const FLASH_DECAY_MS = 170;

/**
 * One step of the shared flash pulse: fast attack, smooth exponential
 * decay. Pure — (current value, what fired this frame, frame dt) → next
 * value, always in 0..1. Scenes read `sig.flashPulse` to strobe their
 * cores, sigils and apparitions; because the only inputs are detected
 * beats (refractory-bounded) and treble onsets, the flash rate can
 * never exceed the music's own hit rate.
 */
export function flashStep(current: number, input: FlashInput, dtMs: number): number {
  let v = clamp01(current);
  if (input.beat && input.strength >= FLASH_BEAT_MIN_STRENGTH) {
    v = Math.max(v, 0.55 + clamp01(input.strength) * 0.45);
  }
  if (input.onset) v = Math.max(v, 0.75);
  const dt = Number.isFinite(dtMs) ? Math.min(100, Math.max(0, dtMs)) : 0;
  return clamp01(v * Math.exp(-dt / FLASH_DECAY_MS));
}

/* ── per-frame signal ───────────────────────────────────────────────── */

export type VfxSignal = BandEnergies & {
  /** 1 on a detected beat, decaying over ~250 ms — drives bursts/rings. */
  beatPulse: number;
  /** 1 on any sharp onset (beat or treble spike), decaying faster. */
  onsetPulse: number;
  /**
   * 1 on a STRONG beat or onset only, decaying over ~170 ms — the
   * flashing channel (1.96.0). Fires far more selectively than the beat
   * pulse, and because it is driven by the beat detector its rate is
   * bounded by the detector's refractory window: it can never become a
   * free-running strobe.
   */
  flashPulse: number;
};

const ZERO_SIGNAL: VfxSignal = { bass: 0, mid: 0, treble: 0, energy: 0, beatPulse: 0, onsetPulse: 0, flashPulse: 0 };
export const zeroSignal = (): VfxSignal => ({ ...ZERO_SIGNAL });

/**
 * Stateful frame processor: analyser frame in → smoothed VfxSignal out.
 * Bands use fast-attack / slow-release smoothing so effects punch on
 * hits and breathe out instead of jittering; pulses decay by wall time.
 */
export function createSignalProcessor() {
  const detector = createBeatDetector();
  let smooth: BandEnergies = { bass: 0, mid: 0, treble: 0, energy: 0 };
  let beatPulse = 0;
  let onsetPulse = 0;
  let flashPulse = 0;
  let prevTreble = 0;
  let lastMs: number | null = null;
  const smoothBand = (cur: number, next: number, dt: number) => {
    const k = next > cur ? 1 - Math.exp(-dt / 28) : 1 - Math.exp(-dt / 130);
    return cur + (next - cur) * k;
  };
  return {
    push(freq: ArrayLike<number>, sampleRate: number, fftSize: number, nowMs: number): VfxSignal {
      const dt = lastMs == null ? 16 : Math.min(100, Math.max(1, nowMs - lastMs));
      lastMs = nowMs;
      const raw = bandEnergies(freq, sampleRate, fftSize);
      smooth = {
        bass: smoothBand(smooth.bass, raw.bass, dt),
        mid: smoothBand(smooth.mid, raw.mid, dt),
        treble: smoothBand(smooth.treble, raw.treble, dt),
        energy: smoothBand(smooth.energy, raw.energy, dt),
      };
      const ev = detector.update(raw.bass, nowMs);
      if (ev.beat) beatPulse = Math.max(beatPulse, 0.45 + ev.strength * 0.55);
      // Treble onsets (hats, snares, drops) get their own faster pulse.
      const trebleJump = raw.treble - prevTreble;
      if (trebleJump > 0.16 && raw.treble > 0.3) onsetPulse = Math.max(onsetPulse, 0.7);
      // The flash channel (1.96.0): only strong beats and hard onsets.
      const strongOnset = trebleJump > 0.22 && raw.treble > 0.45;
      flashPulse = flashStep(flashPulse, { beat: ev.beat, strength: ev.strength, onset: strongOnset }, dt);
      prevTreble = raw.treble;
      beatPulse *= Math.exp(-dt / 240);
      onsetPulse *= Math.exp(-dt / 130);
      return { ...smooth, beatPulse: clamp01(beatPulse), onsetPulse: clamp01(onsetPulse), flashPulse };
    },
    reset() {
      detector.reset();
      smooth = { bass: 0, mid: 0, treble: 0, energy: 0 };
      beatPulse = 0;
      onsetPulse = 0;
      flashPulse = 0;
      prevTreble = 0;
      lastMs = null;
    },
  };
}

/**
 * Fallback signal for when Web Audio can't tap the element: the same
 * VfxSignal shape derived from the lyric timeline — a beat pulse on
 * every line change, energy that swells at the line start and settles
 * while the line plays (the geniusPulse shape). Feed it the audio
 * element's currentTime once per frame.
 */
export function createFallbackSignal(lines: LyricLine[]) {
  let prevIdx = -1; // "no active line" — a page with no synced lines never pulses
  let changeAt = 0;
  return {
    push(timeSec: number): VfxSignal {
      const idx = activeLineIndex(lines, timeSec);
      if (idx !== prevIdx) {
        prevIdx = idx;
        changeAt = timeSec;
      }
      const sinceMs = Math.max(0, (timeSec - changeAt) * 1000);
      const pulse = geniusPulse({ sinceLineChangeMs: sinceMs });
      const energy = clamp01(0.18 + pulse * 0.5);
      return {
        bass: clamp01(energy * 0.95),
        mid: clamp01(energy * 0.7),
        treble: clamp01(energy * 0.45),
        energy,
        beatPulse: clamp01(pulse * pulse),
        onsetPulse: clamp01(pulse),
        // A line change is the fallback's strong hit — it flashes too,
        // with a slightly steeper falloff than the onset pulse.
        flashPulse: clamp01(Math.pow(pulse, 1.5)),
      };
    },
  };
}

/* ── Auto choreography ──────────────────────────────────────────────── */

export type SectionLevel = "calm" | "rising" | "peak";

/** Section intensity from a rolling energy average (0..1). */
export function sectionLevel(rollingEnergy: number): SectionLevel {
  if (rollingEnergy >= 0.62) return "peak";
  if (rollingEnergy >= 0.36) return "rising";
  return "calm";
}

/** Which scenes fit each section intensity — calm verses, heavy choruses.
 *  The dark/occult scenes (1.91.0) slot in by temperament: Ritual Circle
 *  is the calm one, Blood Moon rises, Pentagram and Hellgate are peak.
 *  The flashing scenes (1.96.0) need hits to feed on, so they live in
 *  rising and peak only — Poltergeist, the most chaotic, is peak-only. */
export const AUTO_POOLS: Record<SectionLevel, GeniusVfxSceneId[]> = {
  calm: ["ember", "aurora", "ritual", "fireflies", "ocean", "petals"],
  rising: ["aurora", "neon", "starfall", "bloodmoon", "ritual", "neonrain", "fireflies", "ocean", "ghost", "apparition", "jacklantern"],
  peak: ["inferno", "glitch", "neon", "pentagram", "hellgate", "lightning", "glyphrain", "ghost", "apparition", "poltergeist", "jacklantern"],
};

export type AutoState = {
  scene: GeniusVfxSceneId;
  /** When the current scene took over (same clock as update's nowMs). */
  sinceMs: number;
  /** How many rotations have happened — picks the next scene in a pool. */
  cycle: number;
};

export const initialAutoState = (): AutoState => ({ scene: "ember", sinceMs: 0, cycle: 0 });

/** Don't yank the scene away mid-phrase… */
export const AUTO_MIN_DWELL_MS = 5000;
/** …but rotate within a long section so the show keeps moving. */
export const AUTO_ROTATE_MS = 16000;

/**
 * One choreography step. Pure: (state, rolling energy, now) → next state.
 * - Current scene outside the section's pool → switch to the pool's next
 *   scene, once the minimum dwell has passed — EXCEPT a jump to peak,
 *   which switches immediately (a chorus shouldn't wait out a timer).
 * - Current scene inside the pool but the section has run long → rotate
 *   to the pool's next scene.
 */
export function nextAutoScene(state: AutoState, rollingEnergy: number, nowMs: number): AutoState {
  const level = sectionLevel(rollingEnergy);
  const pool = AUTO_POOLS[level];
  const dwell = nowMs - state.sinceMs;
  if (!pool.includes(state.scene)) {
    if (level === "peak" || dwell >= AUTO_MIN_DWELL_MS) {
      const cycle = state.cycle + 1;
      return { scene: pool[cycle % pool.length], sinceMs: nowMs, cycle };
    }
    return state;
  }
  if (dwell >= AUTO_ROTATE_MS) {
    const cycle = state.cycle + 1;
    return { scene: pool[cycle % pool.length], sinceMs: nowMs, cycle };
  }
  return state;
}

/**
 * Rolling section energy: an exponential average with a ~6 s horizon,
 * so single hits don't flip the section but a real chorus does.
 */
export function createSectionTracker() {
  let rolling = 0;
  let lastMs: number | null = null;
  return {
    push(energy: number, nowMs: number): number {
      const dt = lastMs == null ? 16 : Math.min(250, Math.max(1, nowMs - lastMs));
      lastMs = nowMs;
      const k = 1 - Math.exp(-dt / 2200);
      rolling += (clamp01(energy) - rolling) * k;
      return rolling;
    },
    value: () => rolling,
    reset() {
      rolling = 0;
      lastMs = null;
    },
  };
}

/* ── effective choice ───────────────────────────────────────────────── */

/**
 * The VFX choice as actually rendered: reduced motion or Data Saver
 * force effects fully off (same rule the lyric styles already follow),
 * and an unknown stored value degrades to off rather than guessing.
 */
export function effectiveGeniusVfx(vfx: GeniusVfxId | string | null | undefined, opts: { reduceMotion?: boolean; dataSaver?: boolean }): GeniusVfxId {
  if (opts.reduceMotion || opts.dataSaver) return "off";
  return isGeniusVfxId(vfx) ? vfx : "off";
}
