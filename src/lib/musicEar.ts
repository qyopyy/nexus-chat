/**
 * Music ear tools (1.52.0) — waveform peaks for the poster maker and the
 * ear-training drill engine. Pure math only; the apps own WebAudio/canvas.
 */

// ───────────────────────────── waveform peaks ───────────────────────────────

/**
 * Downsample interleaved/mono samples into `bars` peak values in 0..1.
 * Each bar is the max absolute value in its window (classic waveform look).
 */
export function computePeaks(samples: ArrayLike<number>, bars: number): number[] {
  const n = Math.max(1, Math.floor(bars));
  const out = new Array<number>(n).fill(0);
  const len = samples.length;
  if (len === 0) return out;
  const per = len / n;
  for (let i = 0; i < n; i++) {
    const start = Math.floor(i * per);
    const end = Math.max(start + 1, Math.floor((i + 1) * per));
    let peak = 0;
    for (let j = start; j < end && j < len; j++) {
      const v = Math.abs(samples[j]);
      if (v > peak) peak = v;
    }
    out[i] = Math.min(1, peak);
  }
  return out;
}

/** Merge multi-channel channel data into one mono peak source (max per index). */
export function mergeChannels(channels: ArrayLike<number>[]): Float32Array {
  const len = Math.max(0, ...channels.map((c) => c.length));
  const out = new Float32Array(len);
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      if (Math.abs(ch[i]) > Math.abs(out[i])) out[i] = ch[i];
    }
  }
  return out;
}

export type PosterTheme = { id: string; name: string; bg: string; bar: string; text: string; sub: string };

export const POSTER_THEMES: PosterTheme[] = [
  { id: "midnight", name: "Midnight", bg: "#0b0b12", bar: "#7c6cff", text: "#ffffff", sub: "#9a97b8" },
  { id: "ember", name: "Ember", bg: "#160b06", bar: "#ff7a3c", text: "#fff4ec", sub: "#c99b7d" },
  { id: "glacier", name: "Glacier", bg: "#06131a", bar: "#3cd6ff", text: "#eefaff", sub: "#7fa8b8" },
  { id: "mono", name: "Mono", bg: "#f4f2ec", bar: "#17171c", text: "#17171c", sub: "#6d6a61" },
  { id: "christmas", name: "Christmas", bg: "#0d1f14", bar: "#e63950", text: "#ffffff", sub: "#9fd4ae" },
];

// ───────────────────────────── ear training ─────────────────────────────────

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;

export type IntervalDef = { semitones: number; name: string; short: string };

export const INTERVALS: IntervalDef[] = [
  { semitones: 1, name: "Minor 2nd", short: "m2" },
  { semitones: 2, name: "Major 2nd", short: "M2" },
  { semitones: 3, name: "Minor 3rd", short: "m3" },
  { semitones: 4, name: "Major 3rd", short: "M3" },
  { semitones: 5, name: "Perfect 4th", short: "P4" },
  { semitones: 6, name: "Tritone", short: "TT" },
  { semitones: 7, name: "Perfect 5th", short: "P5" },
  { semitones: 8, name: "Minor 6th", short: "m6" },
  { semitones: 9, name: "Major 6th", short: "M6" },
  { semitones: 10, name: "Minor 7th", short: "m7" },
  { semitones: 11, name: "Major 7th", short: "M7" },
  { semitones: 12, name: "Octave", short: "P8" },
];

/** Frequency of a MIDI note (A4 = 69 = 440 Hz). */
export function midiFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiName(midi: number): string {
  const n = NOTE_NAMES[((midi % 12) + 12) % 12];
  return `${n}${Math.floor(midi / 12) - 1}`;
}

export type EarQuestion = {
  rootMidi: number;
  interval: IntervalDef;
  direction: "up" | "down";
  targetMidi: number;
  choices: IntervalDef[];
};

export type Rng = () => number;

/** Build one interval question. rng is injected so tests are deterministic. */
export function makeQuestion(rng: Rng, pool: IntervalDef[] = INTERVALS): EarQuestion {
  const rootMidi = 48 + Math.floor(rng() * 17); // C3..E4
  const interval = pool[Math.floor(rng() * pool.length)];
  const direction = rng() < 0.5 ? "up" : "down";
  const targetMidi = direction === "up" ? rootMidi + interval.semitones : rootMidi - interval.semitones;
  const others = pool.filter((i) => i.semitones !== interval.semitones);
  const picks: IntervalDef[] = [interval];
  while (picks.length < Math.min(4, pool.length)) {
    const c = others[Math.floor(rng() * others.length)];
    if (!picks.includes(c)) picks.push(c);
  }
  // shuffle choices
  for (let i = picks.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [picks[i], picks[j]] = [picks[j], picks[i]];
  }
  return { rootMidi, interval, direction, targetMidi, choices: picks };
}

export type EarScore = { asked: number; correct: number; streak: number; best: number };

export const EMPTY_EAR_SCORE: EarScore = { asked: 0, correct: 0, streak: 0, best: 0 };

export function gradeAnswer(score: EarScore, right: boolean): EarScore {
  const streak = right ? score.streak + 1 : 0;
  return {
    asked: score.asked + 1,
    correct: score.correct + (right ? 1 : 0),
    streak,
    best: Math.max(score.best, streak),
  };
}

export function earLevel(score: EarScore): string {
  if (score.asked < 5) return "Warming up";
  const acc = score.correct / score.asked;
  if (acc >= 0.9) return "Golden ears 🏆";
  if (acc >= 0.75) return "Studio sharp";
  if (acc >= 0.55) return "Getting there";
  return "Keep drilling";
}
