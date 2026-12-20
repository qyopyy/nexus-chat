/** Power games — pure logic for the new Games-tab titles. Seeded RNG keeps
 *  boards reproducible and testable; components own timers and rendering. */

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
export function shuffle<T>(arr: T[], rand: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── Sudoku ───────────────────────────────────────────────────────────────────
export type SudokuGrid = number[]; // 81 cells, 0 = empty
function sudokuCandidates(grid: SudokuGrid, idx: number): number[] {
  const row = Math.floor(idx / 9), col = idx % 9;
  const used = new Set<number>();
  for (let i = 0; i < 9; i++) {
    used.add(grid[row * 9 + i]);
    used.add(grid[i * 9 + col]);
    used.add(grid[(Math.floor(row / 3) * 3 + Math.floor(i / 3)) * 9 + Math.floor(col / 3) * 3 + (i % 3)]);
  }
  return [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((n) => !used.has(n));
}
export function countSudokuSolutions(grid: SudokuGrid, limit = 2): number {
  const idx = grid.indexOf(0);
  if (idx === -1) return 1;
  let count = 0;
  for (const n of sudokuCandidates(grid, idx)) {
    grid[idx] = n;
    count += countSudokuSolutions(grid, limit - count);
    grid[idx] = 0;
    if (count >= limit) break;
  }
  return count;
}
export function generateSudoku(seed: number, removals = 42): { puzzle: SudokuGrid; solution: SudokuGrid } {
  const rand = rng(seed);
  // pattern grid, then shuffle bands/stacks/rows/cols/digits (validity-preserving)
  const base = Array.from({ length: 81 }, (_, i) => {
    const r = Math.floor(i / 9), c = i % 9;
    return ((r * 3 + Math.floor(r / 3) + c) % 9) + 1;
  });
  const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rand);
  const permute = () => {
    const bands = shuffle([0, 1, 2], rand);
    return bands.flatMap((b) => shuffle([0, 1, 2], rand).map((o) => b * 3 + o));
  };
  const rows = permute(), cols = permute();
  const solution = Array.from({ length: 81 }, (_, i) => digits[base[rows[Math.floor(i / 9)] * 9 + cols[i % 9]] - 1]);
  const puzzle = [...solution];
  let removed = 0;
  for (const idx of shuffle(Array.from({ length: 81 }, (_, i) => i), rand)) {
    if (removed >= removals) break;
    const backup = puzzle[idx];
    puzzle[idx] = 0;
    if (countSudokuSolutions([...puzzle], 2) !== 1) puzzle[idx] = backup;
    else removed++;
  }
  return { puzzle, solution };
}
export function sudokuConflicts(grid: SudokuGrid, idx: number): boolean {
  const v = grid[idx];
  if (!v) return false;
  const row = Math.floor(idx / 9), col = idx % 9;
  for (let i = 0; i < 81; i++) {
    if (i === idx || grid[i] !== v) continue;
    const r = Math.floor(i / 9), c = i % 9;
    if (r === row || c === col || (Math.floor(r / 3) === Math.floor(row / 3) && Math.floor(c / 3) === Math.floor(col / 3))) return true;
  }
  return false;
}

// ── Word Forge ───────────────────────────────────────────────────────────────
export const WORD_BANK = ("time year people way day man thing woman life child world school state family student group country problem hand part place case week company system program question work government number night point home water room mother area money story fact month lot right study book eye job word business issue side kind head house service friend father power hour game line end member law car city community name team minute idea body back parent face others level office door health person art war history party result change morning reason research girl boy moment air teacher force education music beat bass drum synth vocal chorus verse bridge tempo rhythm melody harmony sample loop remix track album stage crowd light neon pulse echo wave dream star moon fire heart soul king queen love pain gold silver diamond crystal velvet midnight summer winter spring autumn river ocean mountain forest island desert thunder lightning storm cloud rain snow wind flame ember smoke mirror glass chrome").split(" ");
const LETTER_SCORE: Record<string, number> = { q: 10, z: 10, j: 8, x: 8, k: 5, v: 4, f: 4, h: 4, w: 4, y: 4, b: 3, c: 3, m: 3, p: 3, d: 2, g: 2 };
export function wordScore(word: string) {
  const w = word.toLowerCase();
  return w.split("").reduce((s, ch) => s + (LETTER_SCORE[ch] ?? 1), 0) + Math.max(0, w.length - 4) * 3;
}
export function canSpell(word: string, rack: string) {
  const pool = rack.toLowerCase().split("");
  for (const ch of word.toLowerCase()) {
    const i = pool.indexOf(ch);
    if (i === -1) return false;
    pool.splice(i, 1);
  }
  return word.length >= 3;
}
export function isForgeWord(word: string, rack: string) {
  const w = word.trim().toLowerCase();
  return canSpell(w, rack) && WORD_BANK.includes(w);
}
export function forgeRack(seed: number): string {
  const rand = rng(seed);
  const vowels = "aeiou", consonants = "bcdfghjklmnpqrstvwxyz";
  const letters: string[] = [];
  for (let i = 0; i < 3; i++) letters.push(vowels[Math.floor(rand() * vowels.length)]);
  for (let i = 0; i < 7; i++) letters.push(consonants[Math.floor(rand() * consonants.length)]);
  return shuffle(letters, rand).join("");
}
export function possibleWords(rack: string) {
  return WORD_BANK.filter((w) => canSpell(w, rack)).sort((a, b) => wordScore(b) - wordScore(a));
}

// ── Gem Cascade (match-3) ────────────────────────────────────────────────────
export const GEM_SIZE = 8;
export const GEM_KINDS = 6;
export function gemBoard(seed: number): number[] {
  const rand = rng(seed);
  const board = Array.from({ length: GEM_SIZE * GEM_SIZE }, () => Math.floor(rand() * GEM_KINDS));
  // avoid starting matches by re-rolling cells that complete a triple
  for (let i = 0; i < board.length; i++) {
    let guard = 0;
    while (guard++ < 20 && gemMatches(board).includes(i)) board[i] = Math.floor(rand() * GEM_KINDS);
  }
  return board;
}
export function gemMatches(board: number[]): number[] {
  const hit = new Set<number>();
  const at = (r: number, c: number) => board[r * GEM_SIZE + c];
  for (let r = 0; r < GEM_SIZE; r++) {
    for (let c = 0; c < GEM_SIZE; c++) {
      const v = at(r, c);
      if (v < 0) continue;
      if (c + 2 < GEM_SIZE && at(r, c + 1) === v && at(r, c + 2) === v) [0, 1, 2].forEach((o) => hit.add(r * GEM_SIZE + c + o));
      if (r + 2 < GEM_SIZE && at(r + 1, c) === v && at(r + 2, c) === v) [0, 1, 2].forEach((o) => hit.add((r + o) * GEM_SIZE + c));
    }
  }
  return [...hit];
}
export function gemSwap(board: number[], a: number, b: number): number[] | null {
  const ra = Math.floor(a / GEM_SIZE), ca = a % GEM_SIZE, rb = Math.floor(b / GEM_SIZE), cb = b % GEM_SIZE;
  if (Math.abs(ra - rb) + Math.abs(ca - cb) !== 1) return null;
  const next = [...board];
  [next[a], next[b]] = [next[b], next[a]];
  return gemMatches(next).length ? next : null;
}
export function gemResolve(board: number[], seed: number): { board: number[]; cleared: number; cascades: number; score: number } {
  const rand = rng(seed);
  let current = [...board];
  let cleared = 0, cascades = 0, score = 0;
  for (;;) {
    const matches = gemMatches(current);
    if (!matches.length) break;
    cascades++;
    cleared += matches.length;
    score += matches.length * 10 * cascades + Math.max(0, matches.length - 3) * 25;
    for (const i of matches) current[i] = -1;
    for (let c = 0; c < GEM_SIZE; c++) {
      const column = Array.from({ length: GEM_SIZE }, (_, r) => current[r * GEM_SIZE + c]).filter((v) => v >= 0);
      while (column.length < GEM_SIZE) column.unshift(Math.floor(rand() * GEM_KINDS));
      column.forEach((v, r) => { current[r * GEM_SIZE + c] = v; });
    }
  }
  return { board: current, cleared, cascades, score };
}

// ── Echo Pads (sequence memory) ──────────────────────────────────────────────
export function echoSequence(seed: number, length: number): number[] {
  const rand = rng(seed);
  return Array.from({ length }, () => Math.floor(rand() * 4));
}
export function echoCheck(sequence: number[], input: number[]): "ok" | "wrong" | "complete" {
  for (let i = 0; i < input.length; i++) if (input[i] !== sequence[i]) return "wrong";
  return input.length >= sequence.length ? "complete" : "ok";
}
export function echoScore(level: number) {
  return level * level * 25 + level * 50;
}

// ── Lunar Lander ─────────────────────────────────────────────────────────────
export type LanderState = { x: number; y: number; vx: number; vy: number; angle: number; fuel: number };
export const LANDER_START: LanderState = { x: 0.2, y: 0.85, vx: 0.06, vy: 0, angle: 0, fuel: 100 };
export function landerStep(s: LanderState, input: { thrust: boolean; left: boolean; right: boolean }, dt: number): LanderState {
  const angle = Math.max(-1.2, Math.min(1.2, s.angle + ((input.right ? 1 : 0) - (input.left ? 1 : 0)) * 1.8 * dt));
  const burning = input.thrust && s.fuel > 0;
  const ax = burning ? Math.sin(angle) * 0.55 : 0;
  const ay = (burning ? Math.cos(angle) * 0.55 : 0) - 0.22;
  return {
    x: Math.max(0.02, Math.min(0.98, s.x + s.vx * dt)),
    y: s.y + s.vy * dt,
    vx: s.vx + ax * dt,
    vy: s.vy + ay * dt,
    angle,
    fuel: Math.max(0, s.fuel - (burning ? 14 * dt : 0)),
  };
}
export function landerVerdict(s: LanderState, padX = 0.72, padHalf = 0.09): "flying" | "landed" | "crashed" {
  if (s.y > 0.06) return "flying";
  const onPad = Math.abs(s.x - padX) <= padHalf;
  const gentle = Math.abs(s.vy) < 0.09 && Math.abs(s.vx) < 0.07 && Math.abs(s.angle) < 0.25;
  return onPad && gentle ? "landed" : "crashed";
}
export function landerScore(s: LanderState) {
  return Math.max(0, Math.round(500 + s.fuel * 8 - Math.abs(s.vy) * 1500 - Math.abs(s.angle) * 300));
}
