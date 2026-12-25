/**
 * Mega batch 1.95.0 — pure logic for the new games (Battleship, Kakuro,
 * Archery, Dominoes), the new Power Desk tools (Loan & Mortgage, Fuel
 * Cost, BMI & TDEE, Download Time, Screen & PPI, Stopwatch laps,
 * Breathing Coach) and the Radio favourites filter. No DOM, no storage:
 * components own state, these own the rules — the same split as the
 * earlier power batches.
 */

import { rng as seededRng, shuffle } from "./powerGames.ts";

/* ── Battleship ───────────────────────────────────────────────────────
 * 10×10, fleet [5,4,3,3,2]. Placement is random non-overlapping
 * (seeded, always succeeds via retry). The AI hunts on a checkerboard
 * parity until it hits, then targets neighbours of unresolved hits —
 * competent enough to feel fair without being psychic. */

export const BS_SIZE = 10;
export const BS_FLEET = [5, 4, 3, 3, 2] as const;

export type BsCell = { ship: number; hit: boolean }; // ship: -1 = water, else fleet index
export type BsBoard = BsCell[];

export function bsEmptyBoard(): BsBoard {
  return Array.from({ length: BS_SIZE * BS_SIZE }, () => ({ ship: -1, hit: false }));
}

export function bsPlaceFleet(seed: number): BsBoard {
  const rand = seededRng(seed);
  const board = bsEmptyBoard();
  BS_FLEET.forEach((len, shipIdx) => {
    for (let attempt = 0; attempt < 500; attempt++) {
      const horiz = rand() < 0.5;
      const x = Math.floor(rand() * (horiz ? BS_SIZE - len + 1 : BS_SIZE));
      const y = Math.floor(rand() * (horiz ? BS_SIZE : BS_SIZE - len + 1));
      let ok = true;
      for (let i = 0; i < len; i++) {
        const cx = horiz ? x + i : x;
        const cy = horiz ? y : y + i;
        if (board[cy * BS_SIZE + cx]!.ship !== -1) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      for (let i = 0; i < len; i++) {
        const cx = horiz ? x + i : x;
        const cy = horiz ? y : y + i;
        board[cy * BS_SIZE + cx] = { ship: shipIdx, hit: false };
      }
      return;
    }
  });
  return board;
}

export type BsShot = "miss" | "hit" | "sunk" | "repeat";

/** Fire at idx. Returns the outcome; "sunk" when the shot completes a ship. Mutates a copy. */
export function bsFire(board: BsBoard, idx: number): { board: BsBoard; result: BsShot; ship: number } {
  const next = board.map((c) => ({ ...c }));
  const cell = next[idx]!;
  if (cell.hit) return { board: next, result: "repeat", ship: cell.ship };
  cell.hit = true;
  if (cell.ship === -1) return { board: next, result: "miss", ship: -1 };
  const shipCells = next.filter((c) => c.ship === cell.ship);
  const sunk = shipCells.every((c) => c.hit);
  return { board: next, result: sunk ? "sunk" : "hit", ship: cell.ship };
}

export function bsAllSunk(board: BsBoard): boolean {
  return board.every((c) => c.ship === -1 || c.hit);
}

export function bsShipsAfloat(board: BsBoard): number {
  let afloat = 0;
  for (let s = 0; s < BS_FLEET.length; s++) {
    if (board.some((c) => c.ship === s && !c.hit)) afloat++;
  }
  return afloat;
}

/** AI pick: target neighbours of unresolved hits first, else parity hunt. */
export function bsAiPick(board: BsBoard, seed: number): number {
  const rand = seededRng(seed);
  const unshot = (i: number) => !board[i]!.hit;
  // Unresolved hits: hit ship cells whose ship is not fully sunk.
  const sunkShips = new Set<number>();
  for (let s = 0; s < BS_FLEET.length; s++) {
    const cells = board.map((c, i) => ({ c, i })).filter(({ c }) => c.ship === s);
    if (cells.length && cells.every(({ c }) => c.hit)) sunkShips.add(s);
  }
  const openHits = board.map((c, i) => ({ c, i })).filter(({ c }) => c.hit && c.ship !== -1 && !sunkShips.has(c.ship));
  const candidates = new Set<number>();
  for (const { i } of openHits) {
    const x = i % BS_SIZE;
    const y = Math.floor(i / BS_SIZE);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= BS_SIZE || ny >= BS_SIZE) continue;
      const ni = ny * BS_SIZE + nx;
      if (unshot(ni)) candidates.add(ni);
    }
  }
  let pool = [...candidates];
  if (!pool.length) {
    pool = board.map((c, i) => i).filter((i) => unshot(i) && (Math.floor(i / BS_SIZE) + (i % BS_SIZE)) % 2 === 0);
    if (!pool.length) pool = board.map((c, i) => i).filter(unshot);
  }
  return pool[Math.floor(rand() * pool.length)] ?? -1;
}

/** Player score when they win: fewer shots + more of their own fleet afloat = more points. */
export function bsScore(shotsFired: number, ownAfloat: number): number {
  return Math.max(50, 1000 - shotsFired * 9 + ownAfloat * 60);
}

/* ── Kakuro ───────────────────────────────────────────────────────────
 * A fixed 6×6 template of black/white cells. A solution is filled by
 * backtracking (digits unique inside each run), then the run sums
 * become the clues — so every generated puzzle is solvable by
 * construction (the filled grid IS a solution). */

export type KakuroPuzzle = {
  /** 36 entries: -1 = black cell, else the solution digit. */
  solution: number[];
  /** Across clue per cell index (sum of the run starting right of a black cell), 0 = none. */
  across: number[];
  /** Down clue per cell index, 0 = none. */
  down: number[];
  /** White-cell indices the player fills. */
  whites: number[];
};

const KAKURO_TEMPLATE = [
  -1, -1, -1, -1, -1, -1,
  -1, -1, 0, 0, -1, -1,
  -1, 0, 0, 0, 0, -1,
  -1, 0, 0, 0, -1, -1,
  -1, -1, 0, 0, 0, -1,
  -1, -1, -1, -1, -1, -1,
];
const KAKURO_N = 6;

function kakuroRuns(): { cells: number[]; clueCell: number; dir: "across" | "down" }[] {
  const runs: { cells: number[]; clueCell: number; dir: "across" | "down" }[] = [];
  for (let y = 0; y < KAKURO_N; y++) {
    let x = 0;
    while (x < KAKURO_N) {
      if (KAKURO_TEMPLATE[y * KAKURO_N + x] === 0) {
        const cells: number[] = [];
        let cx = x;
        while (cx < KAKURO_N && KAKURO_TEMPLATE[y * KAKURO_N + cx] === 0) {
          cells.push(y * KAKURO_N + cx);
          cx++;
        }
        if (cells.length >= 2) runs.push({ cells, clueCell: y * KAKURO_N + (x - 1), dir: "across" });
        x = cx;
      } else x++;
    }
  }
  for (let x = 0; x < KAKURO_N; x++) {
    let y = 0;
    while (y < KAKURO_N) {
      if (KAKURO_TEMPLATE[y * KAKURO_N + x] === 0) {
        const cells: number[] = [];
        let cy = y;
        while (cy < KAKURO_N && KAKURO_TEMPLATE[cy * KAKURO_N + x] === 0) {
          cells.push(cy * KAKURO_N + x);
          cy++;
        }
        if (cells.length >= 2) runs.push({ cells, clueCell: (y - 1) * KAKURO_N + x, dir: "down" });
        y = cy;
      } else y++;
    }
  }
  return runs;
}

export function kakuroGenerate(seed: number): KakuroPuzzle {
  const runs = kakuroRuns();
  const whites = KAKURO_TEMPLATE.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
  const cellRuns = new Map<number, number[]>();
  runs.forEach((r, ri) => r.cells.forEach((c) => cellRuns.set(c, [...(cellRuns.get(c) ?? []), ri])));
  const rand = seededRng(seed);
  const solution = [...KAKURO_TEMPLATE];

  const fill = (pos: number): boolean => {
    if (pos >= whites.length) return true;
    const cell = whites[pos]!;
    const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rand);
    for (const d of digits) {
      let ok = true;
      for (const ri of cellRuns.get(cell) ?? []) {
        const used = runs[ri]!.cells.map((c) => solution[c]).filter((v) => typeof v === "number" && v > 0);
        if (used.includes(d)) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      solution[cell] = d;
      if (fill(pos + 1)) return true;
      solution[cell] = 0;
    }
    return false;
  };
  fill(0);

  const across = Array(36).fill(0);
  const down = Array(36).fill(0);
  for (const r of runs) {
    const sum = r.cells.reduce((a, c) => a + (solution[c] ?? 0), 0);
    if (r.dir === "across") across[r.clueCell] = sum;
    else down[r.clueCell] = sum;
  }
  return { solution, across, down, whites };
}

export function kakuroScore(mistakes: number, filled: number): number {
  return Math.max(20, filled * 12 - mistakes * 18);
}

/* ── Archery ──────────────────────────────────────────────────────────
 * Aiming needle sweeps side to side (sine); wind pushes the arrow
 * sideways by a per-arrow amount. Release timing decides the ring. */

export function archeryNeedle(tSec: number, speed = 1.6): number {
  // -1..1 sweep
  return Math.sin(tSec * speed * Math.PI);
}

export function archeryWind(seed: number, arrow: number): number {
  const rand = seededRng(seed * 977 + arrow * 131);
  return Math.round((rand() * 2 - 1) * 10); // -10..10 drift units
}

/** Impact offset in "ring units" (0 = dead centre). Ring score from it. */
export function archeryImpact(needle: number, wind: number): number {
  return Math.abs(needle * 5 + wind * 0.32);
}

export function archeryRing(offset: number): { ring: number; label: string } {
  if (offset <= 0.55) return { ring: 10, label: "Bullseye!" };
  if (offset <= 1.1) return { ring: 9, label: "Inner ring" };
  if (offset <= 1.8) return { ring: 8, label: "Great" };
  if (offset <= 2.5) return { ring: 7, label: "Good" };
  if (offset <= 3.2) return { ring: 6, label: "On target" };
  if (offset <= 3.9) return { ring: 5, label: "Outer" };
  if (offset <= 4.6) return { ring: 4, label: "Edge" };
  if (offset <= 5.4) return { ring: 3, label: "Barely" };
  if (offset <= 6.4) return { ring: 2, label: "Grazed" };
  if (offset <= 7.6) return { ring: 1, label: "Just clipped it" };
  return { ring: 0, label: "Missed the target" };
}

export const ARCHERY_ARROWS = 10;

/* ── Dominoes (draw game vs AI) ───────────────────────────────────────
 * Double-six set. Play a tile matching either open end, or draw one
 * from the boneyard; pass only when the boneyard is empty and nothing
 * matches. A round ends when a hand empties or both sides pass back to
 * back; the winner banks the pips left in the other hand. */

export type Domino = [number, number];

export function dominoSet(): Domino[] {
  const out: Domino[] = [];
  for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) out.push([a, b]);
  return out;
}

export function dominoPips(hand: Domino[]): number {
  return hand.reduce((a, t) => a + t[0] + t[1], 0);
}

export function dominoPlayable(tile: Domino, left: number | null, right: number | null): ("left" | "right")[] {
  if (left === null || right === null) return ["left"];
  const ends: ("left" | "right")[] = [];
  if (tile[0] === left || tile[1] === left) ends.push("left");
  if (tile[0] === right || tile[1] === right) ends.push("right");
  return ends;
}

/** Orient a tile for an end, in chain display order [left, right]: the side touching the chain end carries the matching value. */
export function dominoOrient(tile: Domino, end: "left" | "right", leftVal: number | null, rightVal: number | null): Domino {
  const target = end === "left" ? leftVal : rightVal;
  if (target === null) return tile;
  if (end === "left") return tile[1] === target ? tile : [tile[1], tile[0]];
  return tile[0] === target ? tile : [tile[1], tile[0]];
}

/** Greedy AI: play the highest-pip playable tile it holds. */
export function dominoAiMove(hand: Domino[], left: number | null, right: number | null): { index: number; end: "left" | "right" } | null {
  let bestIndex = -1;
  let bestEnd: "left" | "right" = "left";
  let bestPips = -1;
  hand.forEach((tile, index) => {
    for (const end of dominoPlayable(tile, left, right)) {
      const pips = tile[0] + tile[1];
      if (pips > bestPips) {
        bestPips = pips;
        bestIndex = index;
        bestEnd = end;
      }
    }
  });
  return bestIndex >= 0 ? { index: bestIndex, end: bestEnd } : null;
}

export function dominoDeal(seed: number): { player: Domino[]; ai: Domino[]; boneyard: Domino[] } {
  const rand = seededRng(seed);
  const tiles = shuffle(dominoSet(), rand);
  return { player: tiles.slice(0, 7), ai: tiles.slice(7, 14), boneyard: tiles.slice(14) };
}

/* ── Loan & Mortgage Planner ────────────────────────────────────────── */

export type LoanResult = {
  monthly: number;
  totalPaid: number;
  totalInterest: number;
  firstYearInterest: number;
  firstYearPrincipal: number;
};

export function loanPlan(principal: number, annualRatePct: number, years: number): LoanResult {
  const months = Math.max(1, Math.round(years * 12));
  const p = Math.max(0, principal);
  const r = Math.max(0, annualRatePct) / 100 / 12;
  const monthly = r === 0 ? p / months : (p * r) / (1 - Math.pow(1 + r, -months));
  let balance = p;
  let firstYearInterest = 0;
  let firstYearPrincipal = 0;
  let totalInterest = 0;
  for (let m = 0; m < months; m++) {
    const interest = balance * r;
    const principalPaid = Math.min(balance, monthly - interest);
    totalInterest += interest;
    if (m < 12) {
      firstYearInterest += interest;
      firstYearPrincipal += principalPaid;
    }
    balance -= principalPaid;
    if (balance <= 0) break;
  }
  return {
    monthly,
    totalPaid: p + totalInterest,
    totalInterest,
    firstYearInterest,
    firstYearPrincipal,
  };
}

/* ── Fuel Cost Calculator ───────────────────────────────────────────── */

export function fuelCost(distanceKm: number, litresPer100: number, pricePerLitre: number, people = 1) {
  const litres = (Math.max(0, distanceKm) * Math.max(0, litresPer100)) / 100;
  const total = litres * Math.max(0, pricePerLitre);
  const n = Math.max(1, Math.floor(people));
  return { litres, total, perPerson: total / n };
}

/* ── Download Time Calculator ─────────────────────────────────────────
 * (Percent questions already live in Number Lab — not duplicated.) */

export function downloadSeconds(sizeMB: number, mbps: number): number {
  if (mbps <= 0) return Infinity;
  return (Math.max(0, sizeMB) * 8) / mbps;
}

export function fmtTransferTime(sec: number): string {
  if (!Number.isFinite(sec)) return "—";
  if (sec < 60) return `${Math.ceil(sec)}s`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ${Math.round(sec % 60)}s`;
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return `${h}h ${m}m`;
}

/* ── Screen & PPI Studio ────────────────────────────────────────────── */

export function screenSpecs(diagonalIn: number, wPx: number, hPx: number) {
  const diagPx = Math.sqrt(wPx * wPx + hPx * hPx);
  const ppi = diagonalIn > 0 ? diagPx / diagonalIn : 0;
  const aspect = wPx > 0 && hPx > 0 ? wPx / hPx : 0;
  const widthIn = diagonalIn > 0 && aspect > 0 ? diagonalIn * (aspect / Math.sqrt(aspect * aspect + 1)) : 0;
  const heightIn = diagonalIn > 0 && aspect > 0 ? diagonalIn / Math.sqrt(aspect * aspect + 1) : 0;
  return { ppi, widthIn, heightIn, widthCm: widthIn * 2.54, heightCm: heightIn * 2.54 };
}

/* ── BMI & TDEE Coach ───────────────────────────────────────────────── */

export function bmiOf(weightKg: number, heightCm: number): number {
  const m = Math.max(0.01, heightCm / 100);
  return weightKg / (m * m);
}

export function bmiBand(bmi: number): string {
  if (bmi < 18.5) return "Underweight";
  if (bmi < 25) return "Healthy";
  if (bmi < 30) return "Overweight";
  return "Obese";
}

export function healthyWeightRange(heightCm: number): { min: number; max: number } {
  const m = Math.max(0.01, heightCm / 100);
  return { min: 18.5 * m * m, max: 24.9 * m * m };
}

/** Mifflin–St Jeor BMR. */
export function bmrOf(weightKg: number, heightCm: number, age: number, sex: "m" | "f"): number {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  return sex === "m" ? base + 5 : base - 161;
}

export const ACTIVITY_LEVELS = [
  { id: "sedentary", name: "Sedentary (desk, little exercise)", factor: 1.2 },
  { id: "light", name: "Light (1–3 days/week)", factor: 1.375 },
  { id: "moderate", name: "Moderate (3–5 days/week)", factor: 1.55 },
  { id: "active", name: "Active (6–7 days/week)", factor: 1.725 },
  { id: "athlete", name: "Athlete (physical job / twice daily)", factor: 1.9 },
] as const;

export const tdeeOf = (bmr: number, factor: number) => bmr * factor;

/* ── Stopwatch & Laps ─────────────────────────────────────────────────
 * (Roman numerals already live in Number Lab — not duplicated.) */

export type LapStats = { splits: number[]; fastest: number; slowest: number; average: number };

export function lapStats(lapTotalsMs: number[]): LapStats {
  const splits: number[] = [];
  let prev = 0;
  for (const t of lapTotalsMs) {
    splits.push(t - prev);
    prev = t;
  }
  if (!splits.length) return { splits, fastest: 0, slowest: 0, average: 0 };
  return {
    splits,
    fastest: Math.min(...splits),
    slowest: Math.max(...splits),
    average: splits.reduce((a, b) => a + b, 0) / splits.length,
  };
}

export function fmtDuration(ms: number): string {
  const totalSec = Math.max(0, ms) / 1000;
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec % 60);
  const cs = Math.floor((totalSec * 100) % 100);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

/* ── Breathing Coach ────────────────────────────────────────────────── */

export type BreathPattern = { id: string; name: string; blurb: string; phases: { label: string; secs: number }[] };

export const BREATH_PATTERNS: BreathPattern[] = [
  { id: "box", name: "Box breathing", blurb: "In · hold · out · hold, 4 seconds each — the focus reset.", phases: [{ label: "Breathe in", secs: 4 }, { label: "Hold", secs: 4 }, { label: "Breathe out", secs: 4 }, { label: "Hold", secs: 4 }] },
  { id: "relax", name: "4 · 7 · 8", blurb: "In for 4, hold for 7, out for 8 — the wind-down pattern.", phases: [{ label: "Breathe in", secs: 4 }, { label: "Hold", secs: 7 }, { label: "Breathe out", secs: 8 }] },
  { id: "calm", name: "Calm 5 · 5", blurb: "Slow and even: in for 5, out for 5, no holds.", phases: [{ label: "Breathe in", secs: 5 }, { label: "Breathe out", secs: 5 }] },
];

export function breathPhaseAt(pattern: BreathPattern, elapsedSec: number): { index: number; label: string; phaseElapsed: number; cycle: number } {
  const cycleLen = pattern.phases.reduce((a, p) => a + p.secs, 0);
  const cycle = Math.floor(elapsedSec / cycleLen);
  let rest = elapsedSec - cycle * cycleLen;
  for (let i = 0; i < pattern.phases.length; i++) {
    const p = pattern.phases[i]!;
    if (rest < p.secs) return { index: i, label: p.label, phaseElapsed: rest, cycle };
    rest -= p.secs;
  }
  const last = pattern.phases.length - 1;
  return { index: last, label: pattern.phases[last]!.label, phaseElapsed: pattern.phases[last]!.secs, cycle };
}

/* ── Radio favourites (device-local) ───────────────────────────────── */

export function toggleId(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [id, ...ids];
}

export function favFilter<T extends { id: string }>(items: readonly T[], favIds: readonly string[], favsOnly: boolean): T[] {
  if (!favsOnly) return [...items];
  const set = new Set(favIds);
  return items.filter((i) => set.has(i.id));
}
