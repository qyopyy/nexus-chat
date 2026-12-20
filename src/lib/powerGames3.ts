/** Batch 5 games — pure logic for Checkers and Nexus Circuit. */

// ── Checkers (player = red, bottom; bot = black, top) ──────────────────────
export type CheckerPiece = { color: "red" | "black"; king: boolean } | null;
export type CheckerBoard = CheckerPiece[];
export type CheckerMove = { from: number; to: number; capture?: number };

export function checkersStart(): CheckerBoard {
  const b: CheckerBoard = Array(64).fill(null);
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      if ((r + c) % 2 === 0) continue;
      if (r < 3) b[r * 8 + c] = { color: "black", king: false };
      if (r > 4) b[r * 8 + c] = { color: "red", king: false };
    }
  return b;
}
const dirs = (p: NonNullable<CheckerPiece>) =>
  p.king ? [[-1, -1], [-1, 1], [1, -1], [1, 1]] : p.color === "red" ? [[-1, -1], [-1, 1]] : [[1, -1], [1, 1]];

export function checkersMoves(board: CheckerBoard, color: "red" | "black"): CheckerMove[] {
  const captures: CheckerMove[] = [];
  const quiet: CheckerMove[] = [];
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (!p || p.color !== color) continue;
    const r = Math.floor(i / 8), c = i % 8;
    for (const [dr, dc] of dirs(p)) {
      const r1 = r + dr, c1 = c + dc;
      if (r1 < 0 || r1 > 7 || c1 < 0 || c1 > 7) continue;
      const j = r1 * 8 + c1;
      if (!board[j]) quiet.push({ from: i, to: j });
      else if (board[j]!.color !== color) {
        const r2 = r + 2 * dr, c2 = c + 2 * dc;
        if (r2 >= 0 && r2 < 8 && c2 >= 0 && c2 < 8 && !board[r2 * 8 + c2])
          captures.push({ from: i, to: r2 * 8 + c2, capture: j });
      }
    }
  }
  return captures.length ? captures : quiet; // captures are forced
}
export function checkersApply(board: CheckerBoard, move: CheckerMove): { board: CheckerBoard; crowned: boolean } {
  const next = [...board];
  const piece = next[move.from]!;
  next[move.from] = null;
  if (move.capture !== undefined) next[move.capture] = null;
  const row = Math.floor(move.to / 8);
  const crowned = !piece.king && (piece.color === "red" ? row === 0 : row === 7);
  next[move.to] = { color: piece.color, king: piece.king || crowned };
  return { board: next, crowned };
}
/** Bot: greedy 2-ply — take captures/kings, avoid handing back a bigger capture. */
export function checkersBotMove(board: CheckerBoard, rand = Math.random): CheckerMove | null {
  const moves = checkersMoves(board, "black");
  if (!moves.length) return null;
  const value = (b: CheckerBoard) =>
    b.reduce((s, p) => s + (p ? (p.color === "black" ? 1 : -1) * (p.king ? 1.7 : 1) : 0), 0);
  let best = -Infinity;
  let pool: CheckerMove[] = [];
  for (const m of moves) {
    const after = checkersApply(board, m).board;
    const replies = checkersMoves(after, "red");
    const worstReply = replies.length
      ? Math.min(...replies.map((r) => value(checkersApply(after, r).board)))
      : value(after) + 5; // red has no move → black wins
    const score = worstReply + (m.capture !== undefined ? 0.2 : 0) + rand() * 0.05;
    if (score > best + 0.001) { best = score; pool = [m]; }
    else if (Math.abs(score - best) <= 0.001) pool.push(m);
  }
  return pool[Math.floor(rand() * pool.length)];
}
export function checkersScore(board: CheckerBoard, won: boolean, captures: number, kings: number) {
  const reds = board.filter((p) => p?.color === "red").length;
  return Math.max(0, (won ? 1500 : 0) + captures * 120 + kings * 200 + reds * 25);
}

// ── Nexus Circuit (Lights-Out style, guaranteed solvable) ──────────────────
export function circuitLevel(seed: number, size: number, presses: number): boolean[] {
  let s = (seed * 2654435761) >>> 0 || 1;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  let grid = Array(size * size).fill(false);
  const used = new Set<number>();
  for (let n = 0; n < presses; n++) {
    let i = Math.floor(rand() * size * size);
    if (used.has(i)) i = (i + 1) % (size * size);
    used.add(i);
    grid = circuitPress(grid, size, i);
  }
  if (grid.every((v) => !v)) grid = circuitPress(grid, size, 0);
  return grid;
}
export function circuitPress(grid: boolean[], size: number, i: number): boolean[] {
  const next = [...grid];
  const r = Math.floor(i / size), c = i % size;
  for (const [dr, dc] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const rr = r + dr, cc = c + dc;
    if (rr >= 0 && rr < size && cc >= 0 && cc < size) next[rr * size + cc] = !next[rr * size + cc];
  }
  return next;
}
export function circuitScore(level: number, moves: number, par: number, seconds: number) {
  return Math.max(50, 600 + level * 250 - Math.max(0, moves - par) * 30 - Math.floor(seconds / 5) * 5);
}
