/** Power games, wave 2 — tower defense + bubble popper pure logic. */
import { rng } from "./powerGames.ts";

// ── Nexus Defense (tower defense) ────────────────────────────────────────────
export const TD_COLS = 12;
export const TD_ROWS = 8;
/** Path cells (col,row) enemies walk: enter left, S-curve, exit right. */
export const TD_PATH: [number, number][] = [
  [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [5, 2], [5, 3], [5, 4],
  [6, 4], [7, 4], [8, 4], [8, 3], [8, 2], [8, 1], [9, 1], [10, 1], [11, 1],
  [11, 2], [11, 3], [11, 4], [11, 5], [11, 6], [11, 7],
];
export type TowerKind = "blaster" | "frost" | "cannon";
export const TOWERS: Record<TowerKind, { name: string; emoji: string; cost: number; range: number; damage: number; rate: number; slow?: number }> = {
  blaster: { name: "Blaster", emoji: "🔫", cost: 50, range: 2.2, damage: 12, rate: 2.5 },
  frost: { name: "Frost", emoji: "❄️", cost: 70, range: 2.0, damage: 4, rate: 1.5, slow: 0.45 },
  cannon: { name: "Cannon", emoji: "💣", cost: 110, range: 2.8, damage: 45, rate: 0.6 },
};
export function tdIsPath(col: number, row: number) {
  return TD_PATH.some(([c, r]) => c === col && r === row);
}
export function tdCanPlace(towers: { col: number; row: number }[], col: number, row: number, gold: number, kind: TowerKind) {
  if (col < 0 || row < 0 || col >= TD_COLS || row >= TD_ROWS) return false;
  if (tdIsPath(col, row)) return false;
  if (towers.some((t) => t.col === col && t.row === row)) return false;
  return gold >= TOWERS[kind].cost;
}
export function tdEnemyHp(wave: number, index: number) {
  return Math.round(38 * Math.pow(1.28, wave - 1) + index * 2);
}
export function tdWaveSize(wave: number) {
  return 6 + wave * 2;
}
export function tdWaveReward(wave: number) {
  return 40 + wave * 12;
}
/** Position along the path at distance d (in cells), centre-based coordinates. */
export function tdPathPos(d: number): { x: number; y: number; done: boolean } {
  if (d <= 0) return { x: TD_PATH[0][0] + 0.5, y: TD_PATH[0][1] + 0.5, done: false };
  let remaining = d;
  for (let i = 1; i < TD_PATH.length; i++) {
    const [x1, y1] = TD_PATH[i - 1];
    const [x2, y2] = TD_PATH[i];
    const seg = Math.hypot(x2 - x1, y2 - y1);
    if (remaining <= seg) {
      const t = seg ? remaining / seg : 0;
      return { x: x1 + (x2 - x1) * t + 0.5, y: y1 + (y2 - y1) * t + 0.5, done: false };
    }
    remaining -= seg;
  }
  const last = TD_PATH[TD_PATH.length - 1];
  return { x: last[0] + 0.5, y: last[1] + 0.5, done: true };
}
export function tdPathLength() {
  let total = 0;
  for (let i = 1; i < TD_PATH.length; i++) total += Math.hypot(TD_PATH[i][0] - TD_PATH[i - 1][0], TD_PATH[i][1] - TD_PATH[i - 1][1]);
  return total;
}

// ── Bubble Pop ───────────────────────────────────────────────────────────────
export const BUBBLE_COLS = 10;
export const BUBBLE_COLORS = 5;
export type BubbleGrid = (number | null)[]; // row-major, offset rows visually
export function bubbleBoard(seed: number, rows = 5): BubbleGrid {
  const rand = rng(seed);
  return Array.from({ length: BUBBLE_COLS * 12 }, (_, i) =>
    Math.floor(i / BUBBLE_COLS) < rows ? Math.floor(rand() * BUBBLE_COLORS) : null,
  );
}
export function bubbleNeighbors(idx: number): number[] {
  const r = Math.floor(idx / BUBBLE_COLS), c = idx % BUBBLE_COLS;
  const offset = r % 2 === 0 ? [[-1, -1], [-1, 0], [0, -1], [0, 1], [1, -1], [1, 0]] : [[-1, 0], [-1, 1], [0, -1], [0, 1], [1, 0], [1, 1]];
  return offset
    .map(([dr, dc]) => [r + dr, c + dc] as const)
    .filter(([rr, cc]) => rr >= 0 && rr < 12 && cc >= 0 && cc < BUBBLE_COLS)
    .map(([rr, cc]) => rr * BUBBLE_COLS + cc);
}
export function bubbleCluster(grid: BubbleGrid, start: number): number[] {
  const color = grid[start];
  if (color === null || color === undefined) return [];
  const seen = new Set([start]);
  const stack = [start];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const n of bubbleNeighbors(cur)) {
      if (!seen.has(n) && grid[n] === color) { seen.add(n); stack.push(n); }
    }
  }
  return [...seen];
}
export function bubbleFloating(grid: BubbleGrid): number[] {
  const anchored = new Set<number>();
  const stack: number[] = [];
  for (let c = 0; c < BUBBLE_COLS; c++) if (grid[c] !== null) { anchored.add(c); stack.push(c); }
  while (stack.length) {
    const cur = stack.pop()!;
    for (const n of bubbleNeighbors(cur)) {
      if (!anchored.has(n) && grid[n] !== null) { anchored.add(n); stack.push(n); }
    }
  }
  return grid.map((v, i) => (v !== null && !anchored.has(i) ? i : -1)).filter((i) => i >= 0);
}
/** Resolve a placed bubble: pop clusters of 3+, drop floaters, score it. */
export function bubbleResolve(grid: BubbleGrid, placed: number): { grid: BubbleGrid; popped: number; dropped: number; score: number } {
  const next = [...grid];
  const cluster = bubbleCluster(next, placed);
  let popped = 0;
  if (cluster.length >= 3) {
    popped = cluster.length;
    for (const i of cluster) next[i] = null;
  }
  const floating = popped ? bubbleFloating(next) : [];
  for (const i of floating) next[i] = null;
  return { grid: next, popped, dropped: floating.length, score: popped * 10 + floating.length * 20 + Math.max(0, popped - 3) * 15 };
}
export function bubbleShotColor(grid: BubbleGrid, seed: number): number {
  const present = [...new Set(grid.filter((v): v is number => v !== null))];
  if (!present.length) return 0;
  return present[Math.floor(rng(seed)() * present.length)];
}
