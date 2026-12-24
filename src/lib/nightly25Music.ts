/**
 * Pure logic for the v1.87.0 music batch:
 * 15. Polyrhythm Explorer — two rhythms against each other (3:4, 5:4…)
 *     with the shared cycle worked out. (Scales/chords, Tap Tempo,
 *     Metronome and the Chord Builder already exist as their own tools.)
 * 16. Lyric Sheet Transposer — shift every chord symbol in a pasted
 *     lyric/chord sheet by N semitones, leaving the words untouched.
 * 17. Vinyl Side Planner — pack tracks onto LP sides (≤ 22 min each)
 *     with per-side totals and a running-time readout.
 */

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
const FLAT_ALIASES: Record<string, string> = { Db: "C#", Eb: "D#", Gb: "F#", Ab: "G#", Bb: "A#" };

export function noteIndex(name: string): number {
  const clean = FLAT_ALIASES[name] ?? name;
  return NOTE_NAMES.indexOf(clean as (typeof NOTE_NAMES)[number]);
}

/* ── 15. Polyrhythm Explorer ────────────────────────────────────────── */

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

export function clampDivision(n: number): number {
  return Math.min(9, Math.max(1, Math.round(Number.isFinite(n) ? n : 1)));
}

/** Steps in one full shared cycle of an a:b polyrhythm (the LCM). */
export function polyCycle(a: number, b: number): number {
  const x = clampDivision(a);
  const y = clampDivision(b);
  return (x * y) / gcd(x, y);
}

/** Grid positions (0..cycle−1) where a voice with `div` hits lands. */
export function polyHits(div: number, cycle: number): number[] {
  const d = clampDivision(div);
  const step = cycle / d;
  const out: number[] = [];
  for (let i = 0; i < d; i++) out.push(Math.round(i * step));
  return out;
}

/** Positions where both voices land together (the anchor points). */
export function polyAlignments(a: number, b: number): number[] {
  const cycle = polyCycle(a, b);
  const hitsB = new Set(polyHits(b, cycle));
  return polyHits(a, cycle).filter((h) => hitsB.has(h));
}

export const POLY_PRESETS: { label: string; a: number; b: number; note: string }[] = [
  { label: "3 : 2", a: 3, b: 2, note: "The triplet feel behind countless grooves — clap 3 over 2 to internalise it." },
  { label: "3 : 4", a: 3, b: 4, note: "The classic 'pass the goddamn butter' rhythm: three over a full bar of four." },
  { label: "5 : 4", a: 5, b: 4, note: "Five over four — the Take Five-adjacent lilt, great for hi-hat patterns." },
  { label: "7 : 4", a: 7, b: 4, note: "Seven over four: prog and math-rock territory, anchors only on the downbeat." },
];

/* ── 16. Lyric Sheet Transposer ─────────────────────────────────────── */

const CHORD_RE = /\b([A-G](?:#|b)?)(maj7|m7|maj|min|dim|aug|sus2|sus4|add9|m|7|9|11|13|6)?(\/[A-G](?:#|b)?)?\b/g;

export function transposeNote(name: string, semitones: number, preferFlats = false): string {
  const idx = noteIndex(name);
  if (idx < 0) return name;
  const next = NOTE_NAMES[(((idx + semitones) % 12) + 12) % 12]!;
  if (!preferFlats) return next;
  const flats: Record<string, string> = { "C#": "Db", "D#": "Eb", "F#": "Gb", "G#": "Ab", "A#": "Bb" };
  return flats[next] ?? next;
}

/**
 * Transpose chord symbols line by line. A line is treated as a chord line
 * when at least half its word tokens are chords — lyric lines pass through
 * untouched, so words starting with A–G aren't mangled.
 */
export function transposeChordLine(line: string, semitones: number, preferFlats = false): string {
  const tokens = line.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return line;
  let chords = 0;
  for (const t of tokens) {
    CHORD_RE.lastIndex = 0;
    if (CHORD_RE.test(t) && /^[A-G]/.test(t)) chords++;
  }
  if (chords / tokens.length < 0.5) return line;
  CHORD_RE.lastIndex = 0;
  return line.replace(CHORD_RE, (full, root: string, suffix: string | undefined, bass: string | undefined) => {
    const newRoot = transposeNote(root, semitones, preferFlats);
    const newBass = bass ? `/${transposeNote(bass.slice(1), semitones, preferFlats)}` : "";
    return `${newRoot}${suffix ?? ""}${newBass}`;
  });
}

export function transposeSheet(text: string, semitones: number, preferFlats = false): string {
  const shift = ((semitones % 12) + 12) % 12;
  if (shift === 0) return text;
  return text.split("\n").map((l) => transposeChordLine(l, shift, preferFlats)).join("\n");
}

export function semitoneLabel(fromKey: string, semitones: number): string {
  const idx = noteIndex(fromKey);
  if (idx < 0) return "";
  return NOTE_NAMES[(((idx + semitones) % 12) + 12) % 12]!;
}

/* ── 17. Vinyl Side Planner ─────────────────────────────────────────── */

export type VinylTrack = { title: string; seconds: number };

export const VINYL_SIDE_MAX_SECONDS = 22 * 60; // beyond ~22 min a side loses level/fidelity

export function parseDuration(text: string): number | null {
  const m = /^(\d{1,3}):([0-5]\d)$/.exec(text.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** First-fit packing in track order — the running order is the album's, sides just break where they must. */
export function planVinylSides(tracks: VinylTrack[], maxSeconds = VINYL_SIDE_MAX_SECONDS): { sides: { tracks: VinylTrack[]; total: number }[]; totalSeconds: number; overlong: string[] } {
  const sides: { tracks: VinylTrack[]; total: number }[] = [];
  const overlong: string[] = [];
  let current: VinylTrack[] = [];
  let total = 0;
  const flush = () => {
    if (current.length) sides.push({ tracks: current, total });
    current = [];
    total = 0;
  };
  for (const t of tracks) {
    if (t.seconds > maxSeconds) overlong.push(t.title);
    if (total + t.seconds > maxSeconds && current.length) flush();
    current.push(t);
    total += t.seconds;
  }
  flush();
  return { sides, totalSeconds: tracks.reduce((a, t) => a + t.seconds, 0), overlong };
}
