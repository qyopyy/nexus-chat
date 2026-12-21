/**
 * Nightly music / creator tools — pure, dependency-free logic.
 *
 * Five small tools live here:
 *  1. Chord progression builder (+ Standard MIDI File export)
 *  2. Lyric desk (syllables, rhyme keys / schemes, section stats)
 *  3. Beat tag writer (tag line + sanitized file name)
 *  4. LUFS checker (pure math over PCM samples — an ESTIMATE, see below)
 *  5. Cover art checker (platform artwork rules as data)
 *
 * Everything is synchronous and side-effect free except the two tiny
 * localStorage helpers at the bottom, which guard `typeof window` and
 * wrap access in try/catch (same pattern as src/lib/activityStreak.ts),
 * so this module is safe to import on the server and in node:test.
 */

/* ------------------------------------------------------------------ */
/* 1. Chord progression builder                                        */
/* ------------------------------------------------------------------ */

export type ChordProg = { key: string; mode: "major" | "minor"; numerals: string[] };

export type ChordInfo = { numeral: string; name: string; notes: string[]; midiNotes: number[] };

export const PROG_PRESETS: { id: string; name: string; numerals: string[] }[] = [
  { id: "pop", name: "Pop — I–V–vi–IV", numerals: ["I", "V", "vi", "IV"] },
  { id: "sad", name: "Sad pop — vi–IV–I–V", numerals: ["vi", "IV", "I", "V"] },
  { id: "jazz", name: "Jazz — ii–V–I", numerals: ["ii", "V", "I"] },
  { id: "lofi", name: "Lo-fi — I–iii–vi–IV", numerals: ["I", "iii", "vi", "IV"] },
  { id: "phonk", name: "Phonk (minor) — i–VII–VI–VII", numerals: ["i", "VII", "VI", "VII"] },
  { id: "minor-epic", name: "Minor epic — i–VI–III–VII", numerals: ["i", "VI", "III", "VII"] },
  { id: "rock", name: "Rock — I–IV–V", numerals: ["I", "IV", "V"] },
];

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;

const KEY_PC: Record<string, number> = {
  C: 0, "B#": 0, "C#": 1, DB: 1, D: 2, "D#": 3, EB: 3, E: 4, FB: 4, "E#": 5, F: 5,
  "F#": 6, GB: 6, G: 7, "G#": 8, AB: 8, A: 9, "A#": 10, BB: 10, B: 11, CB: 11,
};

const SCALES: Record<ChordProg["mode"], number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10], // natural minor
};

const ROMAN_VALUES: Record<string, number> = {
  I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7,
};

/** Pitch class (0–11) for a key name like "C", "F#" or "Eb". NaN when unknown. */
function keyPitchClass(key: string): number {
  const norm = key.trim().replace("♭", "B").replace("♯", "#").toUpperCase();
  return KEY_PC[norm] ?? Number.NaN;
}

function midiName(midi: number): string {
  return NOTE_NAMES[((midi % 12) + 12) % 12] + String(Math.floor(midi / 12) - 1);
}

type ParsedNumeral = { degree: number; accidental: number; wantsSeventh: boolean; diminished: boolean; augmented: boolean };

function parseNumeral(raw: string): ParsedNumeral | null {
  let s = raw.trim();
  if (!s) return null;
  let accidental = 0;
  if (s.startsWith("♭") || s.startsWith("b")) { accidental = -1; s = s.slice(1); }
  else if (s.startsWith("#") || s.startsWith("♯")) { accidental = 1; s = s.slice(1); }
  const diminished = /°|dim/i.test(s);
  const augmented = /\+|aug/i.test(s);
  const wantsSeventh = /7/.test(s);
  const m = /^(VII|VI|IV|III|II|V|I)/i.exec(s);
  if (!m) return null;
  const degree = ROMAN_VALUES[m[1].toUpperCase()];
  return { degree, accidental, wantsSeventh, diminished, augmented };
}

function chordSuffix(intervals: number[], hasSeventh: boolean): string {
  const third = intervals[1];
  const fifth = intervals[2];
  const isMinor = third === 3;
  const isDim = fifth === 6;
  const isAug = fifth === 8;
  if (!hasSeventh) {
    if (isDim) return "dim";
    if (isAug) return "aug";
    return isMinor ? "m" : "";
  }
  const seventh = intervals[3];
  if (isDim) return seventh <= 9 ? "dim7" : "m7b5";
  if (isAug) return seventh === 10 ? "aug7" : "maj7#5";
  if (isMinor) return seventh === 11 ? "m(maj7)" : "m7";
  return seventh === 11 ? "maj7" : "7";
}

/**
 * Resolve Roman numerals in a key to concrete chords.
 * Roots sit in the MIDI 60 area (tonic = 60 + pitch class). Notes are
 * spelled with sharps (enharmonic simplification). Diatonic chords are
 * built by stacking thirds inside the scale, so quality (major / minor /
 * diminished) and the optional diatonic 7th come from the scale itself;
 * an accidental prefix (♭ / #) borrows a chromatic root with the quality
 * implied by the numeral's case instead.
 */
export function chordsFor(
  key: string,
  mode: "major" | "minor",
  numerals: string[],
  sevenths = false,
): ChordInfo[] {
  const pc = keyPitchClass(key);
  if (Number.isNaN(pc)) return [];
  const tonicMidi = 60 + pc;
  const scale = SCALES[mode];
  const out: ChordInfo[] = [];

  const scaleMidi = (degreeIdx: number) =>
    tonicMidi + scale[((degreeIdx % 7) + 7) % 7] + 12 * Math.floor(degreeIdx / 7);

  for (const numeral of numerals) {
    const parsed = parseNumeral(numeral);
    if (!parsed) continue;
    const d = parsed.degree - 1;
    let midiNotes: number[];
    if (parsed.accidental !== 0 || parsed.diminished || parsed.augmented) {
      // Chromatic / explicitly-shaped chord: quality from the numeral's case.
      const isLower = /^[a-z]/.test(numeral.replace(/^[♭b#♯]/, ""));
      const root = scaleMidi(d) + parsed.accidental;
      const third = parsed.diminished ? 3 : isLower ? 3 : 4;
      const fifth = parsed.diminished ? 6 : parsed.augmented ? 8 : 7;
      midiNotes = [root, root + third, root + fifth];
      if (sevenths || parsed.wantsSeventh) midiNotes.push(root + (parsed.diminished ? 9 : isLower ? 10 : 11));
    } else {
      midiNotes = [scaleMidi(d), scaleMidi(d + 2), scaleMidi(d + 4)];
      if (sevenths || parsed.wantsSeventh) midiNotes.push(scaleMidi(d + 6));
    }
    const rootMidi = midiNotes[0];
    const intervals = midiNotes.map((n) => n - rootMidi);
    const name = NOTE_NAMES[((rootMidi % 12) + 12) % 12] + chordSuffix(intervals, midiNotes.length > 3);
    out.push({ numeral, name, notes: midiNotes.map(midiName), midiNotes });
  }
  return out;
}

/* ------------------------- MIDI export ----------------------------- */

export type MidiChord = { midiNotes: number[] };
export type ProgressionMidiInput = { bpm: number; chords: MidiChord[]; beatsPerChord: number };

function pushVarLen(out: number[], value: number): void {
  let v = Math.max(0, Math.floor(value));
  const stack = [v & 0x7f];
  v >>= 7;
  while (v > 0) { stack.unshift((v & 0x7f) | 0x80); v >>= 7; }
  out.push(...stack);
}

function pushAscii(out: number[], text: string): void {
  for (let i = 0; i < text.length; i++) out.push(text.charCodeAt(i) & 0x7f);
}

function pushU32(out: number[], value: number): void {
  out.push((value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff);
}

function pushU16(out: number[], value: number): void {
  out.push((value >> 8) & 0xff, value & 0xff);
}

/**
 * Build a valid Standard MIDI File (format 0, one track, 480 ticks per
 * quarter note) holding the progression: every chord sounds for
 * `beatsPerChord` beats at `bpm`, notes at velocity 96, with a tempo
 * meta event and an end-of-track meta event. Built byte-by-byte.
 */
export function progressionToMidiBytes(input: ProgressionMidiInput): Uint8Array {
  const bpm = input.bpm > 0 ? input.bpm : 120;
  const beats = input.beatsPerChord > 0 ? input.beatsPerChord : 4;
  const ticksPerBeat = 480;
  const chordTicks = Math.round(beats * ticksPerBeat);
  const tempoUs = Math.round(60_000_000 / bpm);

  const track: number[] = [];
  // Tempo meta event at tick 0.
  track.push(0x00, 0xff, 0x51, 0x03, (tempoUs >> 16) & 0xff, (tempoUs >> 8) & 0xff, tempoUs & 0xff);

  let firstNoteOn = true;
  for (const chord of input.chords) {
    const notes = chord.midiNotes.filter((n) => Number.isFinite(n)).map((n) => Math.min(127, Math.max(0, Math.round(n))));
    if (notes.length === 0) continue;
    for (const note of notes) {
      pushVarLen(track, firstNoteOn ? 0 : 0);
      firstNoteOn = false;
      track.push(0x90, note, 96); // note on, channel 0
    }
    notes.forEach((note, i) => {
      pushVarLen(track, i === 0 ? chordTicks : 0);
      track.push(0x80, note, 0); // note off
    });
  }
  track.push(0x00, 0xff, 0x2f, 0x00); // end of track

  const out: number[] = [];
  pushAscii(out, "MThd");
  pushU32(out, 6);
  pushU16(out, 0); // format 0
  pushU16(out, 1); // one track
  pushU16(out, ticksPerBeat);
  pushAscii(out, "MTrk");
  pushU32(out, track.length);
  out.push(...track);
  return new Uint8Array(out);
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Base64-encode bytes without depending on Buffer or btoa. */
export function midiBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64[a >> 2];
    out += B64[((a & 0x03) << 4) | (b >> 4)];
    out += i + 1 < bytes.length ? B64[((b & 0x0f) << 2) | (c >> 6)] : "=";
    out += i + 2 < bytes.length ? B64[c & 0x3f] : "=";
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* 2. Lyric desk                                                       */
/* ------------------------------------------------------------------ */

/**
 * Syllable estimate for one word: count vowel groups (a e i o u y),
 * then drop a silent trailing "e" (but keep consonant+"le", e.g.
 * "table" = 2). Documented values: hello = 2, tonight = 2, sky = 1.
 */
export function syllableCount(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const groups = w.match(/[aeiouy]+/g);
  let count = groups ? groups.length : 0;
  if (count === 0) return 1;
  if (w.endsWith("e") && !/[aeiouy]/.test(w[w.length - 2])) {
    const consonantLe = w.endsWith("le") && w.length > 2 && !/[aeiouy]/.test(w[w.length - 3]);
    if (!consonantLe && count > 1) count -= 1;
  }
  return Math.max(1, count);
}

/** Total estimated syllables across a lyric line. */
export function lineSyllables(line: string): number {
  return line.split(/\s+/).filter(Boolean).reduce((sum, w) => sum + syllableCount(w), 0);
}

/**
 * Rhyme key for a word: the substring from its last vowel group to the
 * end, lowercased and stripped of non-letters. Words that share a key
 * are treated as rhyming ("night" / "light" -> "ight",
 * "day" / "away" -> "ay"). Simplified — no stress or phoneme model.
 */
export function rhymeKey(word: string): string {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return "";
  let lastStart = -1;
  const re = /[aeiouy]+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(w)) !== null) lastStart = m.index;
  if (lastStart < 0) return w;
  return w.slice(lastStart);
}

/** Rhyme scheme for a block of lines, e.g. "ABAB". Empty lines give "-". */
export function rhymeScheme(lines: string[]): string {
  const seen = new Map<string, string>();
  let next = 0;
  let scheme = "";
  for (const line of lines) {
    const words = line.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) { scheme += "-"; continue; }
    const key = rhymeKey(words[words.length - 1]);
    if (!seen.has(key)) seen.set(key, String.fromCharCode(65 + next++));
    scheme += seen.get(key);
  }
  return scheme;
}

export type LyricSection = {
  id: string;
  kind: "verse" | "hook" | "bridge" | "intro" | "outro";
  title: string;
  lines: string[];
};

export type LyricSectionStats = {
  id: string;
  kind: LyricSection["kind"];
  title: string;
  lines: number;
  words: number;
  avgSyllables: number;
  scheme: string;
};

export type LyricStats = {
  lines: number;
  words: number;
  avgSyllables: number;
  sections: LyricSectionStats[];
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Aggregate stats for a lyric sheet, with a rhyme scheme per section. */
export function lyricStats(sections: LyricSection[]): LyricStats {
  let lines = 0;
  let words = 0;
  let syllables = 0;
  const perSection: LyricSectionStats[] = sections.map((s) => {
    const sWords = s.lines.reduce((n, l) => n + l.split(/\s+/).filter(Boolean).length, 0);
    const sSyllables = s.lines.reduce((n, l) => n + lineSyllables(l), 0);
    lines += s.lines.length;
    words += sWords;
    syllables += sSyllables;
    return {
      id: s.id,
      kind: s.kind,
      title: s.title,
      lines: s.lines.length,
      words: sWords,
      avgSyllables: s.lines.length ? round2(sSyllables / s.lines.length) : 0,
      scheme: rhymeScheme(s.lines),
    };
  });
  return {
    lines,
    words,
    avgSyllables: lines ? round2(syllables / lines) : 0,
    sections: perSection,
  };
}

/* ------------------------------------------------------------------ */
/* 3. Beat tag writer                                                  */
/* ------------------------------------------------------------------ */

export const TAG_STYLES: string[] = [
  "classic shout",
  "whisper",
  "pitched up",
  "pitched down",
  "reverb wash",
  "vinyl intro",
  "ad-lib stack",
];

/**
 * The spoken tag line. Uses the custom `shout` when given, otherwise
 * "<producer> on the beat!". The "whisper" style lowercases the line
 * and trails off; every other style is returned as-is (the style is a
 * performance/render direction, not part of the spoken text).
 */
export function beatTagText(opts: { producer: string; shout?: string; style: string }): string {
  const voice = opts.shout?.trim() ? opts.shout.trim() : `${opts.producer.trim()} on the beat!`;
  if (opts.style === "whisper") return `${voice.replace(/!+$/, "").toLowerCase()}…`;
  return /[!?.…]$/.test(voice) ? voice : `${voice}!`;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/#/g, "sharp")
    .replace(/♭/g, "flat")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Sanitized tag file name, e.g. "qyopy-prod-tag-140bpm-fsharp.wav". */
export function beatTagFilename(producer: string, bpm: number, key: string): string {
  const who = slugify(producer) || "producer";
  const musicalKey = slugify(key) || "unknown-key";
  const tempo = Number.isFinite(bpm) && bpm > 0 ? Math.round(bpm) : 0;
  return `${who}-tag-${tempo}bpm-${musicalKey}.wav`;
}

/* ------------------------------------------------------------------ */
/* 4. LUFS checker (pure math — an estimate, not a certified meter)    */
/* ------------------------------------------------------------------ */

export const LUFS_TARGETS: { id: string; name: string; lufs: number }[] = [
  { id: "streaming", name: "Streaming (Spotify / YouTube)", lufs: -14 },
  { id: "loud", name: "Loud / club", lufs: -9 },
  { id: "podcast", name: "Podcast / voice", lufs: -16 },
  { id: "broadcast", name: "Broadcast (EBU R128)", lufs: -23 },
];

/**
 * Integrated loudness ESTIMATE in LUFS for mono PCM samples.
 *
 * Simplified K-weighting: a one-pole high-pass at ~38 Hz followed by a
 * high-shelf approximation (signal + 0.38 × the part above a one-pole
 * low-pass at ~1.68 kHz). Gating is "lite": the mean square is taken
 * over the whole signal with no absolute/relative block gating, and
 * the BS.1770 offset of −0.691 LU is applied. Good for a sanity check
 * against a target, not for delivery certification.
 * Returns null for silence / empty input (where LUFS would be −∞).
 */
export function integratedLufs(samples: Float32Array, sampleRate: number): number | null {
  if (samples.length === 0 || !(sampleRate > 0)) return null;
  const dt = 1 / sampleRate;
  const rcHp = 1 / (2 * Math.PI * 38);
  const aHp = rcHp / (rcHp + dt);
  const aLp = Math.exp((-2 * Math.PI * 1680) / sampleRate);
  let hpPrevIn = 0;
  let hpPrevOut = 0;
  let lpState = 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i];
    const hp = aHp * (hpPrevOut + x - hpPrevIn);
    hpPrevOut = hp;
    hpPrevIn = x;
    lpState += (1 - aLp) * (hp - lpState);
    const weighted = hp + 0.38 * (hp - lpState);
    sum += weighted * weighted;
  }
  const meanSquare = sum / samples.length;
  if (!(meanSquare > 0)) return null;
  return -0.691 + 10 * Math.log10(meanSquare);
}

/**
 * True-peak estimate in dBTP: peak absolute sample after 4× linear
 * interpolation between samples (a cheap oversampling stand-in).
 * −Infinity for empty / silent input.
 */
export function truePeakDb(samples: Float32Array): number {
  if (samples.length === 0) return Number.NEGATIVE_INFINITY;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
    if (i + 1 < samples.length) {
      for (let k = 1; k < 4; k++) {
        const v = Math.abs(samples[i] + (samples[i + 1] - samples[i]) * (k / 4));
        if (v > peak) peak = v;
      }
    }
  }
  return peak > 0 ? 20 * Math.log10(peak) : Number.NEGATIVE_INFINITY;
}

/** Compare a measured LUFS value with a target (delta = measured − target). */
export function lufsVerdict(lufs: number | null, target: number): { label: string; delta: number } {
  if (lufs === null || !Number.isFinite(lufs)) return { label: "Silent / no signal", delta: Number.NEGATIVE_INFINITY };
  const delta = round2(lufs - target);
  if (Math.abs(delta) <= 0.5) return { label: "On target", delta };
  return delta > 0 ? { label: "Too loud", delta } : { label: "Too quiet", delta };
}

/* ------------------------------------------------------------------ */
/* 5. Cover art checker                                                */
/* ------------------------------------------------------------------ */

export type CoverArtCheck = { id: string; label: string; ok: boolean; detail: string };
export type CoverArtResult = { ok: boolean; checks: CoverArtCheck[] };

const MB = 1024 * 1024;

/**
 * Check cover-art metadata against the usual DSP rules: square,
 * at least 1600×1600 (3000×3000 ideal), at most 10000×10000,
 * JPG or PNG, at most 25 MB (warns above 10 MB). Colour mode cannot
 * be read from this metadata, so the RGB check passes with a note
 * reminding the uploader that RGB/sRGB is assumed.
 */
export function checkCoverArt(meta: { width: number; height: number; bytes: number; format: string }): CoverArtResult {
  const format = meta.format.toLowerCase().replace(/^\./, "");
  const formatOk = format === "jpg" || format === "jpeg" || format === "png";
  const minSide = Math.min(meta.width, meta.height);
  const sizeMb = meta.bytes / MB;
  const checks: CoverArtCheck[] = [
    {
      id: "square",
      label: "Square artwork",
      ok: meta.width === meta.height && meta.width > 0,
      detail: meta.width === meta.height ? `${meta.width}×${meta.height}` : `Not square: ${meta.width}×${meta.height}`,
    },
    {
      id: "min-resolution",
      label: "Minimum resolution (1600×1600, 3000×3000 ideal)",
      ok: minSide >= 1600,
      detail:
        minSide >= 3000
          ? `${meta.width}×${meta.height} meets the 3000×3000 ideal`
          : minSide >= 1600
            ? `${meta.width}×${meta.height} passes the minimum but is below the 3000×3000 ideal`
            : `${meta.width}×${meta.height} is below the 1600×1600 minimum`,
    },
    {
      id: "max-resolution",
      label: "Maximum resolution (10000×10000)",
      ok: meta.width <= 10000 && meta.height <= 10000,
      detail: `${meta.width}×${meta.height}`,
    },
    {
      id: "format",
      label: "Format JPG or PNG",
      ok: formatOk,
      detail: formatOk ? format.toUpperCase() : `Unsupported format: ${meta.format}`,
    },
    {
      id: "file-size",
      label: "File size ≤ 25 MB",
      ok: meta.bytes <= 25 * MB,
      detail:
        meta.bytes > 25 * MB
          ? `${sizeMb.toFixed(1)} MB exceeds the 25 MB limit`
          : meta.bytes > 10 * MB
            ? `${sizeMb.toFixed(1)} MB — fine, but above the 10 MB comfort zone`
            : `${sizeMb.toFixed(1)} MB`,
    },
    {
      id: "color-mode",
      label: "RGB colour mode",
      ok: true,
      detail: "RGB assumed — colour mode is not in the metadata; verify the file is RGB/sRGB, not CMYK, before upload.",
    },
  ];
  return { ok: checks.every((c) => c.ok), checks };
}

/* ------------------------------------------------------------------ */
/* localStorage helpers (guarded, try/catch — see header note)         */
/* ------------------------------------------------------------------ */

const LYRIC_KEY = "nexus:lyric-desk";
const PROG_KEY = "nexus:chord-prog";

function safeStorage(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Persist lyric sections on this device. Returns false when storage is unavailable. */
export function saveLyricSections(sections: LyricSection[]): boolean {
  const store = safeStorage();
  if (!store) return false;
  try {
    store.setItem(LYRIC_KEY, JSON.stringify(sections));
    return true;
  } catch {
    return false;
  }
}

/** Load lyric sections saved on this device ([] when none / unavailable). */
export function loadLyricSections(): LyricSection[] {
  const store = safeStorage();
  if (!store) return [];
  try {
    const raw = store.getItem(LYRIC_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LyricSection[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s) => s && typeof s.id === "string" && Array.isArray(s.lines),
    );
  } catch {
    return [];
  }
}

/** Persist the current chord progression on this device. */
export function saveChordProg(prog: ChordProg): boolean {
  const store = safeStorage();
  if (!store) return false;
  try {
    store.setItem(PROG_KEY, JSON.stringify(prog));
    return true;
  } catch {
    return false;
  }
}

/** Load the saved chord progression (null when none / unavailable). */
export function loadChordProg(): ChordProg | null {
  const store = safeStorage();
  if (!store) return null;
  try {
    const raw = store.getItem(PROG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ChordProg>;
    if (typeof parsed.key !== "string" || !Array.isArray(parsed.numerals)) return null;
    return { key: parsed.key, mode: parsed.mode === "minor" ? "minor" : "major", numerals: parsed.numerals.map(String) };
  } catch {
    return null;
  }
}
