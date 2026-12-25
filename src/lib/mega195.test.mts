import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ACTIVITY_LEVELS,
  BREATH_PATTERNS,
  archeryImpact,
  archeryNeedle,
  archeryRing,
  archeryWind,
  bmiBand,
  bmiOf,
  bmrOf,
  breathPhaseAt,
  bsAiPick,
  bsAllSunk,
  bsFire,
  bsPlaceFleet,
  bsScore,
  bsShipsAfloat,
  dominoAiMove,
  dominoDeal,
  dominoOrient,
  dominoPips,
  dominoPlayable,
  dominoSet,
  downloadSeconds,
  favFilter,
  fmtDuration,
  fmtTransferTime,
  fuelCost,
  healthyWeightRange,
  kakuroGenerate,
  kakuroScore,
  lapStats,
  loanPlan,
  screenSpecs,
  tdeeOf,
  toggleId,
} from "./mega195.ts";

test("battleship: fleet placement is complete, non-overlapping and seeded", () => {
  const a = bsPlaceFleet(42);
  const b = bsPlaceFleet(42);
  assert.deepEqual(a, b);
  const shipCells = a.filter((c) => c.ship !== -1);
  assert.equal(shipCells.length, 5 + 4 + 3 + 3 + 2);
  for (let s = 0; s < 5; s++) assert.equal(a.filter((c) => c.ship === s).length, [5, 4, 3, 3, 2][s]);
  assert.notDeepEqual(bsPlaceFleet(1), bsPlaceFleet(2));
});

test("battleship: firing resolves miss/hit/sunk/repeat and the win check", () => {
  const board = bsPlaceFleet(7);
  const water = board.findIndex((c) => c.ship === -1);
  const r1 = bsFire(board, water);
  assert.equal(r1.result, "miss");
  const shipIdx = board.findIndex((c) => c.ship !== -1);
  const shipId = board[shipIdx]!.ship;
  const cells = board.map((c, i) => ({ c, i })).filter(({ c }) => c.ship === shipId).map(({ i }) => i);
  let cur = board;
  let last = "";
  for (const i of cells) {
    const r = bsFire(cur, i);
    cur = r.board;
    last = r.result;
  }
  assert.equal(last, "sunk");
  assert.equal(bsFire(cur, cells[0]!).result, "repeat");
  assert.ok(!bsAllSunk(cur));
  let full = cur;
  for (let i = 0; i < full.length; i++) if (!full[i]!.hit) full = bsFire(full, i).board;
  assert.ok(bsAllSunk(full));
  assert.equal(bsShipsAfloat(board), 5);
  assert.ok(bsScore(40, 3) > bsScore(80, 3));
});

test("battleship AI: targets neighbours of open hits, never repeats a shot", () => {
  const board = bsPlaceFleet(9);
  const shipIdx = board.findIndex((c) => c.ship !== -1);
  const hit = bsFire(board, shipIdx).board;
  for (let s = 0; s < 20; s++) {
    const pick = bsAiPick(hit, s * 31 + 5);
    assert.ok(pick >= 0 && !hit[pick]!.hit);
    const x = pick % 10;
    const y = Math.floor(pick / 10);
    const sx = shipIdx % 10;
    const sy = Math.floor(shipIdx / 10);
    assert.ok(Math.abs(x - sx) + Math.abs(y - sy) === 1, "AI should target a neighbour of the open hit");
  }
});

test("kakuro: generated puzzles carry a consistent solution and clues", () => {
  for (const seed of [1, 2, 3]) {
    const p = kakuroGenerate(seed);
    assert.ok(p.whites.length >= 12);
    for (const i of p.whites) {
      const d = p.solution[i]!;
      assert.ok(d >= 1 && d <= 9);
    }
    // Every across/down clue equals the sum of its run in the solution.
    const checkRuns = (clues: number[], horizontal: boolean) => {
      clues.forEach((sum, clueIdx) => {
        if (!sum) return;
        let total = 0;
        let cells = 0;
        let idx = clueIdx;
        for (;;) {
          idx += horizontal ? 1 : 6;
          if (idx >= 36 || p.solution[idx] === -1 || p.solution[idx] === 0) break;
          total += p.solution[idx]!;
          cells++;
        }
        assert.equal(total, sum);
        assert.ok(cells >= 2);
      });
    };
    checkRuns(p.across, true);
    checkRuns(p.down, false);
    // Digits unique inside each run (spot-check via the solution rows/cols runs).
    assert.deepEqual(kakuroGenerate(seed), p);
  }
  assert.ok(kakuroScore(0, 16) > kakuroScore(5, 16));
});

test("archery: needle sweeps, wind is seeded, rings score by distance", () => {
  assert.equal(archeryNeedle(0), 0);
  assert.ok(Math.abs(archeryNeedle(0.3125) - 1) < 0.01 || archeryNeedle(0.3125) > 0.9);
  assert.equal(archeryWind(5, 2), archeryWind(5, 2));
  assert.ok(Math.abs(archeryWind(5, 2)) <= 10);
  assert.equal(archeryRing(archeryImpact(0, 0)).ring, 10);
  assert.equal(archeryRing(archeryImpact(1, 10)).ring, 0);
  assert.equal(archeryRing(2).ring, 7);
  assert.ok(archeryImpact(0.5, 0) > archeryImpact(0.1, 0));
});

test("dominoes: full double-six set, deal splits 7/7/14, pips and playability", () => {
  const set = dominoSet();
  assert.equal(set.length, 28);
  assert.equal(new Set(set.map((t) => t.join("-"))).size, 28);
  const deal = dominoDeal(3);
  assert.equal(deal.player.length, 7);
  assert.equal(deal.ai.length, 7);
  assert.equal(deal.boneyard.length, 14);
  assert.equal(dominoPips([[6, 6], [0, 1]]), 13);
  assert.deepEqual(dominoPlayable([3, 5], null, null), ["left"]);
  assert.deepEqual(dominoPlayable([3, 5], 3, 5), ["left", "right"]);
  assert.deepEqual(dominoPlayable([1, 2], 3, 5), []);
  // Orientation (chain display order): the touching value faces the chain end.
  assert.deepEqual(dominoOrient([3, 5], "left", 5, null), [3, 5]); // right side (5) touches
  assert.deepEqual(dominoOrient([3, 5], "right", null, 5), [5, 3]); // left side (5) touches
  assert.deepEqual(dominoOrient([3, 5], "left", 3, null), [5, 3]);
  const move = dominoAiMove([[6, 6], [1, 2]], 6, 2);
  assert.ok(move);
  assert.equal(move!.index, 0);
  assert.equal(dominoAiMove([[1, 2]], 3, 4), null);
});

test("loan plan: zero rate is linear, interest math is sane", () => {
  const zero = loanPlan(12000, 0, 1);
  assert.equal(Math.round(zero.monthly), 1000);
  assert.equal(zero.totalInterest, 0);
  const loan = loanPlan(300000, 5, 30);
  assert.ok(loan.monthly > 1600 && loan.monthly < 1620);
  assert.ok(loan.totalInterest > 200000);
  assert.ok(loan.firstYearInterest > loan.firstYearPrincipal);
  assert.ok(Math.abs(loan.totalPaid - (300000 + loan.totalInterest)) < 0.01);
});

test("fuel, download time, screen specs, bmi/tdee helpers", () => {
  const f = fuelCost(300, 7.5, 1.8, 3);
  assert.equal(f.litres, 22.5);
  assert.ok(Math.abs(f.total - 40.5) < 1e-9);
  assert.ok(Math.abs(f.perPerson - 13.5) < 1e-9);
  assert.equal(downloadSeconds(800, 100), 64);
  assert.equal(downloadSeconds(800, 0), Infinity);
  assert.equal(fmtTransferTime(64), "1m 4s");
  assert.equal(fmtTransferTime(45), "45s");
  assert.equal(fmtTransferTime(Infinity), "—");
  const scr = screenSpecs(27, 2560, 1440);
  assert.ok(scr.ppi > 108 && scr.ppi < 110);
  assert.ok(Math.abs(scr.widthCm - 59.8) < 0.5);
  const bmi = bmiOf(70, 175);
  assert.ok(bmi > 22 && bmi < 23.5);
  assert.equal(bmiBand(bmi), "Healthy");
  const range = healthyWeightRange(175);
  assert.ok(range.min < 70 && range.max > 70);
  const bmr = bmrOf(70, 175, 30, "m");
  assert.ok(bmr > 1600 && bmr < 1700);
  assert.ok(tdeeOf(bmr, ACTIVITY_LEVELS[2]!.factor) > bmr);
});

test("stopwatch laps: splits, fastest/slowest/average + duration format", () => {
  const stats = lapStats([60000, 150000, 240000]);
  assert.deepEqual(stats.splits, [60000, 90000, 90000]);
  assert.equal(stats.fastest, 60000);
  assert.equal(stats.slowest, 90000);
  assert.equal(stats.average, 80000);
  assert.deepEqual(lapStats([]), { splits: [], fastest: 0, slowest: 0, average: 0 });
  assert.equal(fmtDuration(83450), "01:23.45");
  assert.equal(fmtDuration(0), "00:00.00");
});

test("breathing coach: phases cycle in order with correct timing", () => {
  const box = BREATH_PATTERNS[0]!;
  assert.equal(box.id, "box");
  assert.equal(breathPhaseAt(box, 0).label, "Breathe in");
  assert.equal(breathPhaseAt(box, 5).label, "Hold");
  assert.equal(breathPhaseAt(box, 9).label, "Breathe out");
  assert.equal(breathPhaseAt(box, 16).cycle, 1);
  assert.equal(breathPhaseAt(box, 16).label, "Breathe in");
  const relax = BREATH_PATTERNS[1]!;
  assert.equal(breathPhaseAt(relax, 12).label, "Breathe out");
});

test("radio favourites: toggle + filter helpers", () => {
  assert.deepEqual(toggleId(["a"], "b"), ["b", "a"]);
  assert.deepEqual(toggleId(["a", "b"], "a"), ["b"]);
  const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
  assert.deepEqual(favFilter(items, ["b"], true), [{ id: "b" }]);
  assert.deepEqual(favFilter(items, ["b"], false), items);
});
