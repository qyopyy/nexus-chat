import assert from "node:assert/strict";
import test from "node:test";
import {
  LANDER_START, canSpell, countSudokuSolutions, echoCheck, echoScore, echoSequence, forgeRack,
  gemBoard, gemMatches, gemResolve, gemSwap, generateSudoku, isForgeWord, landerScore, landerStep,
  landerVerdict, possibleWords, sudokuConflicts, wordScore,
} from "./powerGames.ts";

test("sudoku generation has a unique solution and detects conflicts", () => {
  const { puzzle, solution } = generateSudoku(42, 36);
  assert.equal(solution.length, 81);
  assert.equal(countSudokuSolutions([...puzzle], 2), 1);
  assert.ok(puzzle.filter((n) => n === 0).length >= 30);
  const grid = [...solution];
  grid[1] = grid[0];
  assert.equal(sudokuConflicts(grid, 1), true);
  assert.equal(sudokuConflicts(solution, 0), false);
});

test("word forge rack, spelling and scoring", () => {
  const rack = forgeRack(7);
  assert.equal(rack.length, 10);
  assert.equal(canSpell("music", "musicxyzab"), true);
  assert.equal(canSpell("music", "musixyzab"), false);
  assert.equal(isForgeWord("music", "musicxyzab"), true);
  assert.equal(isForgeWord("qqqq", "qqqqabcxyz"), false);
  assert.ok(wordScore("quartz") > wordScore("cat"));
  assert.ok(possibleWords("musicxyzab").includes("music"));
});

test("gem cascade board starts clean and swaps must match", () => {
  const board = gemBoard(99);
  assert.equal(board.length, 64);
  assert.equal(gemMatches(board).length, 0);
  // hand-made match: top row 0,0,1 with a 0 below the 1
  const custom = [...board];
  custom[0] = 0; custom[1] = 0; custom[2] = 1; custom[10] = 0;
  const swapped = gemSwap(custom, 2, 10);
  assert.ok(swapped);
  assert.ok(gemMatches(swapped!).length >= 3);
  assert.equal(gemSwap(board, 0, 9), null); // diagonal
  const resolved = gemResolve(swapped!, 1234);
  assert.ok(resolved.cleared >= 3);
  assert.ok(resolved.score > 0);
  assert.equal(gemMatches(resolved.board).length, 0);
});

test("echo pads sequence checking and score", () => {
  const seq = echoSequence(5, 6);
  assert.equal(seq.length, 6);
  assert.ok(seq.every((n) => n >= 0 && n < 4));
  assert.equal(echoCheck(seq, seq.slice(0, 3)), "ok");
  assert.equal(echoCheck(seq, [seq[0], (seq[1] + 1) % 4]), "wrong");
  assert.equal(echoCheck(seq, seq), "complete");
  assert.ok(echoScore(5) > echoScore(4));
});

test("lunar lander physics, verdict and score", () => {
  const falling = landerStep(LANDER_START, { thrust: false, left: false, right: false }, 0.1);
  assert.ok(falling.vy < LANDER_START.vy);
  const burning = landerStep(LANDER_START, { thrust: true, left: false, right: false }, 0.1);
  assert.ok(burning.vy > falling.vy);
  assert.ok(burning.fuel < 100);
  assert.equal(landerVerdict({ x: 0.72, y: 0.05, vx: 0.01, vy: -0.03, angle: 0.05, fuel: 40 }), "landed");
  assert.equal(landerVerdict({ x: 0.2, y: 0.05, vx: 0.01, vy: -0.03, angle: 0.05, fuel: 40 }), "crashed");
  assert.equal(landerVerdict(LANDER_START), "flying");
  assert.ok(landerScore({ x: 0.72, y: 0.05, vx: 0, vy: -0.02, angle: 0, fuel: 80 }) > 500);
});
