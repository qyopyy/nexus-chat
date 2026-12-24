/**
 * Pure logic for the v1.87.0 games batch:
 *  1. Nexus Sokoban — box-pushing puzzles with undo-friendly state steps.
 *  2. Slide Puzzle — 4×4 fifteen-puzzle with guaranteed-solvable shuffles.
 *  3. Code Breaker — Mastermind-style code guessing with exact/partial pegs.
 *  4. Tower of Hanoi — classic disk stacking with optimal-move par.
 * No DOM, no storage — components own presentation and persistence.
 */

/* ── 1. Sokoban ─────────────────────────────────────────────────────── */

export type SokobanLevel = { name: string; par: number; rows: string[] };
export type SokobanState = {
  walls: Set<string>;
  goals: Set<string>;
  boxes: Set<string>;
  player: string;
  width: number;
  height: number;
};

const key = (x: number, y: number) => `${x},${y}`;

export const SOKOBAN_LEVELS: SokobanLevel[] = [
  {
    name: "Warm-up warehouse",
    par: 6,
    rows: ["#####", "#   #", "#.$@#", "#   #", "#####"],
  },
  {
    name: "Two crates",
    par: 30,
    rows: ["######", "#    #", "# ## #", "# $$ #", "# @  #", "# .. #", "######"],
  },
  {
    name: "Corner store",
    par: 40,
    rows: ["#######", "#     #", "# $ $ #", "#  @  #", "# . . #", "#     #", "#######"],
  },
];

export function parseSokoban(level: SokobanLevel): SokobanState {
  const walls = new Set<string>();
  const goals = new Set<string>();
  const boxes = new Set<string>();
  let player = key(1, 1);
  const height = level.rows.length;
  const width = Math.max(...level.rows.map((r) => r.length));
  level.rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch === "#") walls.add(key(x, y));
      if (ch === "." || ch === "*" || ch === "+") goals.add(key(x, y));
      if (ch === "$" || ch === "*") boxes.add(key(x, y));
      if (ch === "@" || ch === "+") player = key(x, y);
    });
  });
  return { walls, goals, boxes, player, width, height };
}

export type SokobanDir = "up" | "down" | "left" | "right";
const DIRS: Record<SokobanDir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

/** Move the player one step; returns the new state, or null when blocked. Pushes a box when legal. */
export function sokobanMove(state: SokobanState, dir: SokobanDir): { state: SokobanState; pushed: boolean } | null {
  const [px, py] = state.player.split(",").map(Number) as [number, number];
  const [dx, dy] = DIRS[dir];
  const next = key(px + dx, py + dy);
  if (state.walls.has(next)) return null;
  const boxes = new Set(state.boxes);
  let pushed = false;
  if (boxes.has(next)) {
    const beyond = key(px + dx * 2, py + dy * 2);
    if (state.walls.has(beyond) || boxes.has(beyond)) return null;
    boxes.delete(next);
    boxes.add(beyond);
    pushed = true;
  }
  return { state: { ...state, boxes, player: next }, pushed };
}

export function sokobanWon(state: SokobanState): boolean {
  if (state.goals.size === 0) return false;
  for (const g of state.goals) if (!state.boxes.has(g)) return false;
  return true;
}

/** A box in a non-goal corner can never move again — warn the player early. */
export function sokobanDeadlocked(state: SokobanState): boolean {
  for (const b of state.boxes) {
    if (state.goals.has(b)) continue;
    const [x, y] = b.split(",").map(Number) as [number, number];
    const vertical = state.walls.has(key(x, y - 1)) || state.walls.has(key(x, y + 1));
    const horizontal = state.walls.has(key(x - 1, y)) || state.walls.has(key(x + 1, y));
    if (vertical && horizontal) return true;
  }
  return false;
}

/* ── 2. Slide Puzzle (fifteen) ──────────────────────────────────────── */

export const SLIDE_SIZE = 4;
/** tiles[15] is the blank (0). Solved = 1..15 in order, blank last. */
export function slideSolved(): number[] {
  return [...Array.from({ length: 15 }, (_, i) => i + 1), 0];
}

export function slideIsSolved(tiles: number[]): boolean {
  return tiles.every((t, i) => t === (i + 1) % 16);
}

function slideInversions(tiles: number[]): number {
  const flat = tiles.filter((t) => t !== 0);
  let inv = 0;
  for (let i = 0; i < flat.length; i++) for (let j = i + 1; j < flat.length; j++) if (flat[i]! > flat[j]!) inv++;
  return inv;
}

/** 4×4 solvability: inversions + blank row from bottom must be odd. */
export function slideSolvable(tiles: number[]): boolean {
  const blankRowFromBottom = SLIDE_SIZE - Math.floor(tiles.indexOf(0) / SLIDE_SIZE);
  return (slideInversions(tiles) + blankRowFromBottom) % 2 === 1;
}

/** Shuffle by random legal moves from solved — always solvable, never pre-solved. */
export function slideShuffle(seed: number, moves = 80): number[] {
  let state = slideSolved();
  let rand = seed >>> 0 || 1;
  const next = () => (rand = (rand * 1664525 + 1013904223) >>> 0) / 4294967296;
  let lastBlank = -1;
  for (let m = 0; m < moves; m++) {
    const blank = state.indexOf(0);
    const options = slideNeighbours(blank).filter((i) => i !== lastBlank);
    const pick = options[Math.floor(next() * options.length)]!;
    lastBlank = blank;
    state = slideMove(state, pick) ?? state;
  }
  return slideIsSolved(state) ? slideShuffle(seed + 7, moves) : state;
}

export function slideNeighbours(index: number): number[] {
  const x = index % SLIDE_SIZE;
  const y = Math.floor(index / SLIDE_SIZE);
  const out: number[] = [];
  if (x > 0) out.push(index - 1);
  if (x < SLIDE_SIZE - 1) out.push(index + 1);
  if (y > 0) out.push(index - SLIDE_SIZE);
  if (y < SLIDE_SIZE - 1) out.push(index + SLIDE_SIZE);
  return out;
}

/** Slide the tile at `index` into the blank when adjacent; else null. */
export function slideMove(tiles: number[], index: number): number[] | null {
  const blank = tiles.indexOf(0);
  if (!slideNeighbours(blank).includes(index)) return null;
  const next = [...tiles];
  next[blank] = next[index]!;
  next[index] = 0;
  return next;
}

/* ── 3. Code Breaker ────────────────────────────────────────────────── */

export const CODE_COLORS = ["red", "orange", "green", "blue", "purple", "pink"] as const;
export type CodeDifficulty = { id: string; label: string; length: number; tries: number; repeats: boolean };
export const CODE_DIFFICULTIES: CodeDifficulty[] = [
  { id: "classic", label: "Classic · 4 pegs · 10 tries", length: 4, tries: 10, repeats: true },
  { id: "sharp", label: "Sharp · 5 pegs · 9 tries · no repeats", length: 5, tries: 9, repeats: false },
  { id: "master", label: "Master · 6 pegs · 8 tries", length: 6, tries: 8, repeats: true },
];

export function codeSecret(seed: number, difficulty: CodeDifficulty): string[] {
  let rand = seed >>> 0 || 1;
  const next = () => (rand = (rand * 1664525 + 1013904223) >>> 0) / 4294967296;
  const out: string[] = [];
  while (out.length < difficulty.length) {
    const c = CODE_COLORS[Math.floor(next() * CODE_COLORS.length)]!;
    if (!difficulty.repeats && out.includes(c)) continue;
    out.push(c);
  }
  return out;
}

/** exact = right colour right slot; partial = right colour wrong slot (each secret peg counted once). */
export function codeScore(secret: string[], guess: string[]): { exact: number; partial: number } {
  let exact = 0;
  const secretRest: string[] = [];
  const guessRest: string[] = [];
  secret.forEach((s, i) => {
    if (guess[i] === s) exact++;
    else {
      secretRest.push(s);
      guessRest.push(guess[i]!);
    }
  });
  let partial = 0;
  for (const g of guessRest) {
    const at = secretRest.indexOf(g);
    if (at >= 0) {
      partial++;
      secretRest.splice(at, 1);
    }
  }
  return { exact, partial };
}

export function codeWon(secret: string[], guess: string[]): boolean {
  return secret.length === guess.length && secret.every((s, i) => guess[i] === s);
}

/* ── 4. Tower of Hanoi ──────────────────────────────────────────────── */

export type HanoiState = number[][]; // pegs of disk sizes, bottom-first (largest first)

export function hanoiStart(disks: number): HanoiState {
  return [Array.from({ length: disks }, (_, i) => disks - i), [], []];
}

export function hanoiPar(disks: number): number {
  return 2 ** disks - 1;
}

/** Move the top disk of `from` onto `to`; returns new state or null when illegal. */
export function hanoiMove(state: HanoiState, from: number, to: number): HanoiState | null {
  if (from === to) return null;
  const src = state[from];
  const dst = state[to];
  if (!src || !dst || src.length === 0) return null;
  const disk = src[src.length - 1]!;
  const top = dst[dst.length - 1];
  if (top !== undefined && top < disk) return null;
  const next = state.map((peg) => [...peg]);
  next[from] = next[from]!.slice(0, -1);
  next[to] = [...next[to]!, disk];
  return next;
}

export function hanoiWon(state: HanoiState, disks: number): boolean {
  return state[2]?.length === disks;
}
