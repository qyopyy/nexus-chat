/** Batch 1.42.0 games — pure logic for Word Grid, Pixel Logic, Color Flood
 *  and Type Rush. No DOM, no storage: components own state, these own rules. */

import { rng, shuffle } from "./powerGames.ts";

// ── Word Grid (daily 5-letter guess) ─────────────────────────────────────

export const WORD_LIST = [
  "nexus", "beats", "music", "vocal", "tempo", "mixer", "synth", "piano",
  "drums", "bass", "groove", "melody", "rhythm", "studio", "vinyl", "audio",
  "sound", "track", "remix", "dance", "party", "night", "dream", "light",
  "storm", "wave", "echo", "glow", "neon", "pixel", "quest", "level",
  "score", "bonus", "power", "magic", "flame", "frost", "solar", "lunar",
  "orbit", "comet", "star", "moon", "cloud", "rain", "snow", "wind",
  "fire", "ocean", "river", "stone", "gold", "ruby", "jade", "onyx",
  "apple", "grape", "lemon", "mango", "peach", "melon", "berry", "plum",
  "tiger", "eagle", "shark", "whale", "zebra", "panda", "koala", "otter",
  "happy", "brave", "swift", "quiet", "loud", "proud", "kind", "wise",
  "fresh", "crisp", "vivid", "rapid", "solid", "prime", "ultra", "mega",
  "cyber", "retro", "hyper", "turbo", "astro", "cosmo", "nova", "void",
] as const;

export type Mark = "hit" | "near" | "miss";

/** Wordle-style marking with correct duplicate-letter handling. */
export function markGuess(answer: string, guess: string): Mark[] {
  const a = answer.toLowerCase();
  const g = guess.toLowerCase();
  const out: Mark[] = Array(5).fill("miss");
  const rest = new Map<string, number>();
  for (let i = 0; i < 5; i++) {
    if (g[i] === a[i]) out[i] = "hit";
    else rest.set(a[i]!, (rest.get(a[i]!) ?? 0) + 1);
  }
  for (let i = 0; i < 5; i++) {
    if (out[i] === "hit") continue;
    const left = rest.get(g[i]!) ?? 0;
    if (left > 0) {
      out[i] = "near";
      rest.set(g[i]!, left - 1);
    }
  }
  return out;
}

export function validWordGuess(guess: string): boolean {
  return /^[a-z]{5}$/.test(guess.toLowerCase());
}

/** Everyone gets the same word on the same local day; seed = YYYYMMDD. */
export function dailyWord(date = new Date()): { word: string; seed: number } {
  const seed = date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
  const idx = Math.floor(rng(seed)() * WORD_LIST.length);
  return { word: WORD_LIST[idx]!, seed };
}

export function wordGridScore(won: boolean, guessesUsed: number, seconds: number): number {
  if (!won) return Math.max(0, 60 - seconds);
  return Math.max(150, 1200 - (guessesUsed - 1) * 160 - seconds * 2);
}

/** Best-known mark per letter, for the on-screen keyboard. */
export function letterStates(answer: string, guesses: string[]): Record<string, Mark> {
  const rank: Record<Mark, number> = { miss: 0, near: 1, hit: 2 };
  const out: Record<string, Mark> = {};
  for (const g of guesses) {
    const marks = markGuess(answer, g);
    for (let i = 0; i < 5; i++) {
      const ch = g[i]!.toLowerCase();
      if (!out[ch] || rank[marks[i]!] > rank[out[ch]!]) out[ch] = marks[i]!;
    }
  }
  return out;
}

// ── Pixel Logic (picross / nonogram) ─────────────────────────────────────

/** Hand-made 5×5 and 10×10 pictures; every row/column is uniquely solvable
 *  by construction (the solution IS the picture). */
export const PICROSS_ART: { name: string; rows: string[] }[] = [
  { name: "Heart", rows: ["01100", "11110", "11111", "01110", "00100"] },
  { name: "Note", rows: ["00111", "00101", "00101", "00101", "11101", "11101", "11100"] },
  { name: "Rocket", rows: ["00100", "01110", "01110", "11111", "10101", "01010"] },
  {
    name: "Skull",
    rows: [
      "01111110", "11111111", "10111101", "11111111", "01111110", "00111100", "00100100", "00111100",
    ],
  },
  {
    name: "Crown",
    rows: [
      "10000001", "11000011", "11100111", "11111111", "11111111", "01111110", "01111110", "00000000",
    ],
  },
];

export function picrossClues(lines: boolean[][]): number[][] {
  return lines.map((line) => {
    const clues: number[] = [];
    let run = 0;
    for (const cell of line) {
      if (cell) run += 1;
      else if (run) { clues.push(run); run = 0; }
    }
    if (run) clues.push(run);
    return clues.length ? clues : [0];
  });
}

export type PicrossPuzzle = { name: string; size: number; solution: boolean[][]; rowClues: number[][]; colClues: number[][] };

export function picrossPuzzle(index: number): PicrossPuzzle {
  const art = PICROSS_ART[((index % PICROSS_ART.length) + PICROSS_ART.length) % PICROSS_ART.length]!;
  const size = art.rows.length;
  const solution = art.rows.map((r) => {
    const cells = r.split("").map((c) => c === "1");
    while (cells.length < size) cells.push(false);
    return cells.slice(0, size);
  });
  const cols = Array.from({ length: size }, (_, x) => solution.map((row) => row[x]!));
  return { name: art.name, size, solution, rowClues: picrossClues(solution), colClues: picrossClues(cols) };
}

export function picrossComplete(solution: boolean[][], marks: boolean[][]): boolean {
  return solution.every((row, y) => row.every((cell, x) => cell === !!marks[y]?.[x]));
}

export function picrossScore(size: number, seconds: number, mistakes: number): number {
  return Math.max(50, size * size * 40 - seconds * 3 - mistakes * 120);
}

// ── Color Flood ───────────────────────────────────────────────────────────

export const FLOOD_COLORS = 5;
export const FLOOD_SIZE = 10;
export const FLOOD_MOVES = 22;

export function floodBoard(seed: number, size = FLOOD_SIZE, colors = FLOOD_COLORS): number[] {
  const rand = rng(seed);
  return Array.from({ length: size * size }, () => Math.floor(rand() * colors));
}

/** Recolour the region connected to (0,0); returns the new board. */
export function floodStep(board: number[], size: number, color: number): number[] {
  const from = board[0]!;
  if (from === color) return board;
  const next = [...board];
  const stack = [0];
  const seen = new Set([0]);
  while (stack.length) {
    const i = stack.pop()!;
    next[i] = color;
    const x = i % size;
    const y = Math.floor(i / size);
    const nb = [x > 0 ? i - 1 : -1, x < size - 1 ? i + 1 : -1, y > 0 ? i - size : -1, y < size - 1 ? i + size : -1];
    for (const n of nb) {
      if (n >= 0 && !seen.has(n) && board[n] === from) {
        seen.add(n);
        stack.push(n);
      }
    }
  }
  return next;
}

export function floodWon(board: number[]): boolean {
  return board.every((c) => c === board[0]);
}

export function floodScore(won: boolean, movesUsed: number, size = FLOOD_SIZE): number {
  if (!won) return movesUsed * 4;
  return Math.max(120, 900 - movesUsed * 25 + size * 10);
}

// ── Type Rush ─────────────────────────────────────────────────────────────

export const TYPE_PASSAGES = [
  "the beat drops and the whole room moves as one",
  "make the music you wish existed in the world",
  "practice a little every day and the stage gets closer",
  "good friends and loud speakers make any night better",
  "write the song sing the song share the song",
  "every master was once a beginner who kept going",
  "turn the volume up and let the bassline breathe",
  "a great melody can carry a thousand quiet words",
] as const;

export function typePassage(seed: number): string {
  return TYPE_PASSAGES[Math.floor(rng(seed)() * TYPE_PASSAGES.length)]!;
}

export type TypeStats = { wpm: number; accuracy: number; correct: number; total: number; done: boolean };

export function typeStats(passage: string, typed: string, seconds: number): TypeStats {
  const total = typed.length;
  let correct = 0;
  for (let i = 0; i < total; i++) if (typed[i] === passage[i]) correct += 1;
  const minutes = Math.max(seconds, 1) / 60;
  const wpm = Math.round((correct / 5) / minutes);
  return {
    wpm,
    accuracy: total ? Math.round((correct / total) * 100) : 100,
    correct,
    total,
    done: typed.length >= passage.length,
  };
}

export function typeRushScore(stats: TypeStats): number {
  if (!stats.done) return 0;
  return Math.max(50, Math.round(stats.wpm * 10 * (stats.accuracy / 100)));
}

export { rng, shuffle };
