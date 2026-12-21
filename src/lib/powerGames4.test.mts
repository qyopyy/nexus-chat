import assert from "node:assert/strict";
import test from "node:test";
import {
  FLOW_LEVELS, HANGMAN_HINT_COST, HANGMAN_MAX_WRONG, HANGMAN_WORDS,
  flowBegin, flowCellColor, flowClearColor, flowConnected, flowCovered,
  flowEndpointColor, flowExtend, flowIsWin, flowScore, flowStart,
  hangmanGuess, hangmanMask, hangmanPick, hangmanRevealHint, hangmanRoundScore,
  hangmanStart, hangmanWordAt,
  reversiApply, reversiBotMove, reversiCounts, reversiFlips, reversiMoves,
  reversiOver, reversiScore, reversiStart, type ReversiBoard,
  stackerDrop, stackerGrow, stackerScore, stackerSpeed,
  STACKER_PERFECT_TOLERANCE, STACKER_START_WIDTH, type FlowPaths,
} from "./powerGames4.ts";

// ── Reversi ─────────────────────────────────────────────────────────────────
test("reversi start position and opening moves", () => {
  const b = reversiStart();
  assert.deepEqual(reversiCounts(b), { black: 2, white: 2, empty: 60 });
  assert.equal(reversiOver(b), false);
  const moves = reversiMoves(b, "black");
  assert.deepEqual(moves.map((m) => m.at).sort((x, y) => x - y), [19, 26, 37, 44]);
  assert.ok(moves.every((m) => m.flips.length === 1));
  assert.deepEqual(reversiFlips(b, 19, "black"), [27]);
  // occupied and non-flanking squares are illegal
  assert.deepEqual(reversiFlips(b, 27, "black"), []);
  assert.deepEqual(reversiFlips(b, 0, "black"), []);
  assert.equal(reversiApply(b, 0, "black"), null);
});

test("reversi apply flips the whole line and does not mutate", () => {
  const b = reversiStart();
  const after = reversiApply(b, 19, "black")!;
  assert.equal(after[19], "black");
  assert.equal(after[27], "black"); // flipped
  assert.deepEqual(reversiCounts(after), { black: 4, white: 1, empty: 59 });
  assert.equal(b[19], null); // original untouched
  assert.equal(b[27], "white");
  // multi-direction flip: black plays 34, flanking white up, up-right and right
  const custom: ReversiBoard = Array(64).fill(null);
  custom[26] = "white"; custom[18] = "black"; // up
  custom[27] = "white"; custom[20] = "black"; // up-right diagonal
  custom[35] = "white"; custom[36] = "black"; // right
  custom[42] = "white"; // down, but uncapped (50 is empty) — must not flip
  const flips = reversiFlips(custom, 34, "black").sort((x, y) => x - y);
  assert.deepEqual(flips, [26, 27, 35]);
});

test("reversi forced pass and game over", () => {
  // full of black except a white at a1 and an empty b1: white cannot move,
  // black can (a1 flank) — a pass, not game over.
  const b: ReversiBoard = Array(64).fill("black");
  b[0] = null; b[1] = "white";
  assert.deepEqual(reversiMoves(b, "white"), []);
  assert.deepEqual(reversiMoves(b, "black").map((m) => m.at), [0]);
  assert.equal(reversiOver(b), false);
  const end = reversiApply(b, 0, "black")!;
  assert.deepEqual(reversiCounts(end), { black: 64, white: 0, empty: 0 });
  assert.equal(reversiOver(end), true);
  // neither side can move with empties left
  const stuck: ReversiBoard = Array(64).fill("black");
  stuck[0] = "white"; stuck[1] = null;
  assert.equal(reversiOver(stuck), true);
});

test("reversi bot grabs corners and returns null with no move", () => {
  const b: ReversiBoard = Array(64).fill(null);
  b[1] = "black"; b[2] = "white"; // white can take corner 0, flipping 1
  b[27] = "black"; b[28] = "white"; b[35] = "white"; b[36] = "black";
  assert.equal(reversiBotMove(b, () => 0), 0);
  const full: ReversiBoard = Array(64).fill("black");
  assert.equal(reversiBotMove(full), null);
  // bot always returns a legal white move in a real position
  const after = reversiApply(reversiStart(), 19, "black")!;
  const bot = reversiBotMove(after, () => 0.5)!;
  assert.ok(reversiMoves(after, "white").some((m) => m.at === bot));
});

test("reversi score scales with disc difference plus win bonus", () => {
  assert.equal(reversiScore(reversiStart()), 200); // draw
  const ahead = reversiApply(reversiStart(), 19, "black")!; // 4 vs 1
  assert.equal(reversiScore(ahead), 500 + 3 * 15);
  const rout: ReversiBoard = Array(64).fill("black");
  assert.equal(reversiScore(rout), 500 + 64 * 15);
  const behind: ReversiBoard = Array(64).fill("white");
  behind[0] = "black"; behind[1] = "black";
  assert.equal(reversiScore(behind), 10); // floor, still something
});

// ── Word Vault (hangman) ────────────────────────────────────────────────────
test("hangman word list is big, unique and clean", () => {
  assert.ok(HANGMAN_WORDS.length >= 60, `only ${HANGMAN_WORDS.length} words`);
  assert.equal(new Set(HANGMAN_WORDS.map((w) => w.word)).size, HANGMAN_WORDS.length);
  for (const w of HANGMAN_WORDS) {
    assert.match(w.word, /^[A-Z]{4,}$/, w.word);
    assert.ok(w.category.length > 0 && w.hint.length > 0, w.word);
  }
  assert.equal(hangmanWordAt(0), HANGMAN_WORDS[0]);
  assert.equal(hangmanWordAt(HANGMAN_WORDS.length), HANGMAN_WORDS[0]); // wraps
  assert.equal(hangmanWordAt(-1), HANGMAN_WORDS[HANGMAN_WORDS.length - 1]);
  assert.ok(HANGMAN_WORDS.includes(hangmanPick(() => 0.999)));
});

test("hangman guessing, mask, win and lose", () => {
  let s = hangmanStart({ word: "MELODY", category: "Music", hint: "tune" });
  assert.deepEqual(hangmanMask(s), ["_", "_", "_", "_", "_", "_"]);
  s = hangmanGuess(s, "m"); // lowercase accepted
  assert.equal(s.wrong, 0);
  assert.deepEqual(hangmanMask(s), ["M", "_", "_", "_", "_", "_"]);
  const repeat = hangmanGuess(s, "M");
  assert.equal(repeat, s); // repeat is a no-op
  assert.equal(hangmanGuess(s, "1"), s); // non-letter is a no-op
  s = hangmanGuess(s, "Z");
  assert.equal(s.wrong, 1);
  for (const ch of "ELOD") s = hangmanGuess(s, ch);
  assert.equal(s.status, "playing");
  s = hangmanGuess(s, "Y");
  assert.equal(s.status, "won");
  assert.equal(hangmanGuess(s, "Q"), s); // finished round ignores guesses

  let t = hangmanStart({ word: "TEMPO", category: "Music", hint: "speed" });
  for (const ch of "ABCDF") t = hangmanGuess(t, ch);
  assert.equal(t.wrong, 5);
  assert.equal(t.status, "playing");
  t = hangmanGuess(t, "G");
  assert.equal(t.wrong, HANGMAN_MAX_WRONG);
  assert.equal(t.status, "lost");
  assert.deepEqual(hangmanMask(t), ["T", "E", "M", "P", "O"]); // revealed on loss
});

test("hangman repeated letters reveal together", () => {
  let s = hangmanStart({ word: "BASSLINE", category: "Music", hint: "low end" });
  s = hangmanGuess(s, "S");
  assert.deepEqual(hangmanMask(s), ["_", "_", "S", "S", "_", "_", "_", "_"]);
});

test("hangman hint reveals a hidden letter at a cost", () => {
  let s = hangmanStart({ word: "CHORUS", category: "Music", hint: "singalong" });
  s = hangmanRevealHint(s, () => 0);
  assert.equal(s.hintsUsed, 1);
  assert.equal(s.guessed.length, 1);
  assert.ok(s.word.includes(s.guessed[0]));
  assert.equal(s.wrong, 0); // hints never count as wrong
  // hinting the last hidden letter wins the round
  let t = hangmanStart({ word: "ECHO", category: "Studio", hint: "repeat" });
  for (const ch of "ECH") t = hangmanGuess(t, ch);
  t = hangmanRevealHint(t, () => 0);
  assert.equal(t.status, "won");
  assert.equal(hangmanRevealHint(t), t); // no-op once finished
});

test("hangman round score: length, lives, streak, hint cost", () => {
  let s = hangmanStart({ word: "MELODY", category: "Music", hint: "tune" });
  assert.equal(hangmanRoundScore(s, 0), 0); // still playing
  for (const ch of "MELODY") s = hangmanGuess(s, ch);
  assert.equal(hangmanRoundScore(s, 0), 50 + 60 + HANGMAN_MAX_WRONG * 15);
  assert.equal(hangmanRoundScore(s, 3), 50 + 60 + HANGMAN_MAX_WRONG * 15 + 30);
  let h = hangmanStart({ word: "MELODY", category: "Music", hint: "tune" });
  h = hangmanRevealHint(h, () => 0);
  for (const ch of "MELODY") h = hangmanGuess(h, ch);
  assert.equal(hangmanRoundScore(h, 0), 50 + 60 + HANGMAN_MAX_WRONG * 15 - HANGMAN_HINT_COST);
  let lost = hangmanStart({ word: "TEMPO", category: "Music", hint: "speed" });
  lost = hangmanGuess(lost, "T");
  for (const ch of "ABCDFG") lost = hangmanGuess(lost, ch);
  assert.equal(lost.status, "lost");
  assert.equal(hangmanRoundScore(lost, 5), 5); // one revealed letter, no streak pay
});

// ── Stack Tower ─────────────────────────────────────────────────────────────
test("stacker perfect drop snaps flush", () => {
  const prev = { x: 27, width: 46 };
  const drop = stackerDrop(prev, { x: 27 + STACKER_PERFECT_TOLERANCE, width: 46 });
  assert.equal(drop.perfect, true);
  assert.deepEqual(drop.placed, { x: 27, width: 46 });
  assert.equal(drop.trimmed, 0);
  assert.equal(stackerDrop(prev, { x: 25.5, width: 46 }).perfect, true); // other side
});

test("stacker overhang is trimmed on both sides", () => {
  const prev = { x: 30, width: 40 };
  const right = stackerDrop(prev, { x: 45, width: 40 }); // hangs 15 off the right
  assert.equal(right.perfect, false);
  assert.deepEqual(right.placed, { x: 45, width: 25 });
  assert.equal(right.trimmed, 15);
  const left = stackerDrop(prev, { x: 15, width: 40 }); // hangs 15 off the left
  assert.deepEqual(left.placed, { x: 30, width: 25 });
  assert.equal(left.trimmed, 15);
  // narrower block landing fully on top keeps its width
  const onTop = stackerDrop(prev, { x: 40, width: 20 });
  assert.deepEqual(onTop.placed, { x: 40, width: 20 });
  assert.equal(onTop.trimmed, 0);
});

test("stacker miss (including edge-touch) ends the tower", () => {
  const prev = { x: 30, width: 40 };
  assert.equal(stackerDrop(prev, { x: 75, width: 20 }).placed, null);
  assert.equal(stackerDrop(prev, { x: 5, width: 20 }).placed, null);
  assert.equal(stackerDrop(prev, { x: 70, width: 20 }).placed, null); // touches edge only
  assert.equal(stackerDrop(prev, { x: 75, width: 20 }).trimmed, 20);
});

test("stacker grow, speed and score", () => {
  assert.equal(stackerGrow(30), 32);
  assert.equal(stackerGrow(STACKER_START_WIDTH), STACKER_START_WIDTH); // capped
  assert.equal(stackerGrow(STACKER_START_WIDTH - 1), STACKER_START_WIDTH);
  assert.ok(stackerSpeed(10) > stackerSpeed(0));
  assert.ok(stackerSpeed(1000) <= 150); // capped
  assert.equal(stackerScore(0, 0), 0);
  assert.equal(stackerScore(12, 3), 12 * 10 + 3 * 25);
});

// ── Flow Connect ────────────────────────────────────────────────────────────
/** Known full-board solutions, one path per colour, in FLOW_LEVELS order. */
const FLOW_SOLUTIONS: number[][][] = [
  [[0, 5, 6, 1, 2, 7], [3, 4, 9, 8, 13, 18], [10, 15, 20, 21, 16, 11, 12], [14, 19, 24, 23, 22, 17]],
  [[0, 1, 2, 7, 12], [3, 4, 9, 14, 19], [5, 10, 15, 20, 21], [6, 11, 16, 17, 22], [8, 13, 18, 23, 24]],
  [[0, 1, 2, 3, 9, 8, 7, 6], [4, 5, 11, 10, 16, 17, 23, 22], [12, 13, 19, 18, 24, 30, 31, 25], [14, 15, 21, 27, 26, 20], [28, 29, 35, 34, 33, 32]],
  [[0, 1, 7, 13, 12, 6], [2, 3, 9, 10, 16, 15], [4, 5, 11, 17, 23, 22], [8, 14, 20, 19, 18, 24], [21, 27, 26, 25, 31, 30], [28, 29, 35, 34, 33, 32]],
  [[0, 1, 2, 9, 8, 7], [3, 4, 11, 10, 17, 16, 15, 14], [5, 6, 13, 12, 19, 20], [18, 25, 24, 23, 22, 21, 28, 35, 42, 43], [26, 27, 34, 33, 32, 31, 30, 29, 36, 37], [44, 45, 38, 39, 40, 41, 48, 47, 46]],
  [[0, 7, 14, 15, 8, 1, 2], [3, 4, 5, 12, 19, 18, 11], [6, 13, 20, 27, 26, 25, 24], [9, 10, 17, 16, 23, 22, 21], [28, 35, 42, 43, 36, 29, 30], [31, 38, 37, 44, 45, 46, 47], [48, 41, 40, 39, 32, 33, 34]],
];

test("flow levels: 6+, sizes 5/6/7, sane endpoints, all solvable full-board", () => {
  assert.ok(FLOW_LEVELS.length >= 6);
  assert.deepEqual([...new Set(FLOW_LEVELS.map((l) => l.size))].sort(), [5, 6, 7]);
  FLOW_LEVELS.forEach((level, li) => {
    const endpoints = level.pairs.flat();
    assert.equal(new Set(endpoints).size, endpoints.length, `${level.name} endpoint clash`);
    for (const cell of endpoints) assert.ok(cell >= 0 && cell < level.size * level.size);
    // replay the known solution through the real begin/extend rules
    let paths: FlowPaths = flowStart(level);
    FLOW_SOLUTIONS[li].forEach((solution, color) => {
      assert.deepEqual([solution[0], solution[solution.length - 1]].sort((a, b) => a - b),
        [...level.pairs[color]].sort((a, b) => a - b), `${level.name} colour ${color} endpoints`);
      paths = flowBegin(level, paths, color, solution[0])!;
      assert.ok(paths, `${level.name} begin colour ${color}`);
      for (const cell of solution.slice(1)) {
        const next = flowExtend(level, paths, color, cell);
        assert.ok(next, `${level.name} colour ${color} extend to ${cell}`);
        paths = next;
      }
      assert.equal(flowConnected(level, paths, color), true);
    });
    assert.equal(flowCovered(paths), level.size * level.size);
    assert.equal(flowIsWin(level, paths), true, `${level.name} should be won`);
  });
});

test("flow extend rejects illegal moves and backtracks", () => {
  const level = FLOW_LEVELS[0]; // pairs [0,7] [3,18] [10,12] [14,17]
  let paths = flowStart(level);
  assert.equal(flowExtend(level, paths, 0, 1), null); // not begun
  assert.equal(flowBegin(level, paths, 0, 3), null); // someone else's endpoint
  assert.equal(flowBegin(level, paths, 0, 6), null); // empty cell, not own path
  paths = flowBegin(level, paths, 0, 0)!;
  assert.equal(flowExtend(level, paths, 0, 2), null); // not adjacent
  assert.equal(flowExtend(level, paths, 0, 0), null); // head itself
  paths = flowExtend(level, paths, 0, 1)!;
  paths = flowExtend(level, paths, 0, 2)!;
  // stepping back onto the previous cell backtracks instead of looping
  assert.deepEqual(flowExtend(level, paths, 0, 1)![0], [0, 1]);
  paths = flowExtend(level, paths, 0, 7)!; // reaches own other endpoint
  assert.equal(flowConnected(level, paths, 0), true);
  assert.equal(flowIsWin(level, paths), false); // board not filled
  // backtrack: step back onto the previous cell pops the head
  const back = flowExtend(level, paths, 0, 2)!;
  assert.deepEqual(back[0], [0, 1, 2]);
  assert.equal(flowConnected(level, back, 0), false);
  // cannot cross another colour's path or endpoint
  let p2 = flowBegin(level, back, 1, 3)!;
  p2 = flowExtend(level, p2, 1, 4)!;
  p2 = flowExtend(level, p2, 1, 9)!;
  assert.equal(flowExtend(level, p2, 1, 8) !== null, true); // free cell ok
  const p3 = flowExtend(level, p2, 1, 8)!;
  assert.equal(flowExtend(level, p3, 1, 7), null); // colour 0's endpoint
  let p4 = flowBegin(level, p3, 2, 10)!;
  p4 = flowExtend(level, p4, 2, 11)!;
  assert.equal(flowExtend(level, p4, 2, 12) !== null, true);
  // crossing a drawn path: colour 3 from 14 up to 9 is colour 1's route
  let p5 = flowBegin(level, p3, 3, 14)!;
  assert.equal(flowExtend(level, p5, 3, 9), null);
  assert.equal(flowCellColor(p3, 8), 1);
  assert.equal(flowCellColor(p3, 24), -1);
  assert.equal(flowEndpointColor(level, 18), 1);
  assert.equal(flowEndpointColor(level, 24), -1);
});

test("flow begin mid-path truncates; clear empties one colour", () => {
  const level = FLOW_LEVELS[0];
  let paths = flowBegin(level, flowStart(level), 0, 0)!;
  for (const cell of [5, 6, 1]) paths = flowExtend(level, paths, 0, cell)!;
  assert.deepEqual(paths[0], [0, 5, 6, 1]);
  const resumed = flowBegin(level, paths, 0, 5)!;
  assert.deepEqual(resumed[0], [0, 5]);
  const restarted = flowBegin(level, paths, 0, 7)!; // other endpoint restarts
  assert.deepEqual(restarted[0], [7]);
  assert.deepEqual(flowClearColor(paths, 0)[0], []);
  assert.deepEqual(paths[0], [0, 5, 6, 1]); // originals untouched
});

test("flow score rewards bigger boards and fewer strokes", () => {
  const small = FLOW_LEVELS[0];
  const big = FLOW_LEVELS[5];
  assert.ok(flowScore(big, big.pairs.length) > flowScore(small, small.pairs.length));
  assert.ok(flowScore(small, small.pairs.length) > flowScore(small, small.pairs.length + 4));
  assert.equal(flowScore(small, 10000), 25); // floor
});
