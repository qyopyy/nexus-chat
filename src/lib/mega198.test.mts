import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LADDER_WORDS,
  bjDeck,
  bjDealerPlay,
  bjIsNatural,
  bjPayout,
  bjSettle,
  bjValue,
  cwCorrectCount,
  cwEntries,
  cwScore,
  CW_PUZZLES,
  ladderDistance,
  ladderIsWord,
  ladderNeighbors,
  ladderOneStep,
  ladderPuzzle,
  ladderScore,
  wsGenerate,
  wsLineCells,
  wsScore,
  wsSelectionWord,
  type BjCard,
} from "./mega198.ts";

const card = (rank: number, suit = 0): BjCard => ({ rank, suit });

test("blackjack: deck has 52 unique cards", () => {
  const deck = bjDeck(42);
  assert.equal(deck.length, 52);
  assert.equal(new Set(deck.map((c) => `${c.rank}-${c.suit}`)).size, 52);
  assert.deepEqual(bjDeck(42), deck, "same seed, same deck");
});

test("blackjack: hand values handle aces both ways", () => {
  assert.deepEqual(bjValue([card(1), card(13)]), { total: 21, soft: true });
  assert.deepEqual(bjValue([card(1), card(6)]), { total: 17, soft: true });
  assert.deepEqual(bjValue([card(1), card(6), card(10)]), { total: 17, soft: false });
  assert.deepEqual(bjValue([card(1), card(1), card(9)]), { total: 21, soft: true });
  assert.equal(bjValue([card(10), card(9), card(5)]).total, 24);
  assert.equal(bjIsNatural([card(1), card(12)]), true);
  assert.equal(bjIsNatural([card(7), card(7), card(7)]), false);
});

test("blackjack: dealer stands on all 17s and draws below", () => {
  const deck = [card(5), card(2), card(9), card(4)];
  const soft17 = bjDealerPlay([card(1), card(6)], deck, 0);
  assert.equal(soft17.hand.length, 2, "stands on soft 17");
  const drawn = bjDealerPlay([card(10), card(6)], deck, 0);
  assert.equal(drawn.hand.length, 3, "hits 16");
  assert.equal(bjValue(drawn.hand).total, 21);
  assert.equal(drawn.next, 1);
});

test("blackjack: settlement and payouts", () => {
  assert.equal(bjSettle([card(1), card(13)], [card(10), card(9)]), "blackjack");
  assert.equal(bjPayout("blackjack", 100), 250);
  assert.equal(bjSettle([card(1), card(13)], [card(1), card(11)]), "push");
  assert.equal(bjSettle([card(10), card(8)], [card(10), card(9)]), "lose");
  assert.equal(bjSettle([card(10), card(8)], [card(10), card(6), card(9)]), "win");
  assert.equal(bjSettle([card(10), card(6), card(9)], [card(10), card(7)]), "lose");
  assert.equal(bjPayout("win", 50), 100);
  assert.equal(bjPayout("push", 50), 50);
  assert.equal(bjPayout("lose", 50), 0);
});

test("word ladder: the word list is all four-letter words", () => {
  assert.ok(LADDER_WORDS.length > 150);
  for (const w of LADDER_WORDS) assert.equal(w.length, 4, w);
  assert.equal(ladderIsWord("cold"), true);
  assert.equal(ladderIsWord("zzzz"), false);
});

test("word ladder: one-step rule and neighbours", () => {
  assert.equal(ladderOneStep("cold", "cord"), true);
  assert.equal(ladderOneStep("cold", "warm"), false);
  assert.equal(ladderOneStep("cold", "cold"), false);
  const n = ladderNeighbors("cold");
  assert.ok(n.includes("cord") && n.includes("bold") && n.includes("cola") === false);
  for (const w of n) assert.ok(ladderOneStep("cold", w));
});

test("word ladder: BFS distance on the classic cold → warm", () => {
  assert.equal(ladderDistance("cold", "warm"), 4);
  assert.equal(ladderDistance("cold", "cold"), 0);
  assert.equal(ladderDistance("cold", "zzzz"), -1);
});

test("word ladder: generated puzzles are always solvable at par", () => {
  for (const seed of [1, 7, 42, 99, 1234, 2026]) {
    const p = ladderPuzzle(seed, 4);
    assert.equal(ladderDistance(p.start, p.end), p.par, `seed ${seed}`);
    assert.notEqual(p.start, p.end);
  }
  assert.equal(ladderScore(4, 4), 120);
  assert.equal(ladderScore(4, 6), 90);
  assert.equal(ladderScore(4, 40), 20);
});

test("word search: generated grids contain every placed word", () => {
  for (const seed of [3, 17, 88]) {
    const p = wsGenerate(seed);
    assert.equal(p.grid.length, 100);
    assert.ok(p.placements.length >= 6, `seed ${seed} placed ${p.placements.length}`);
    for (const pl of p.placements) {
      const spelled = pl.cells.map((i) => p.grid[i]).join("");
      assert.equal(spelled, pl.word);
      assert.equal(wsSelectionWord(p, pl.cells), pl.word);
      assert.equal(wsSelectionWord(p, [...pl.cells].reverse()), pl.word);
    }
  }
});

test("word search: line cells only run straight", () => {
  assert.deepEqual(wsLineCells(0, 2), [0, 1, 2]);
  assert.deepEqual(wsLineCells(0, 20), [0, 10, 20]);
  assert.deepEqual(wsLineCells(0, 22), [0, 11, 22]);
  assert.equal(wsLineCells(0, 13), null);
  assert.deepEqual(wsLineCells(5, 5), [5]);
  assert.equal(wsScore(8, 8, 60), 8 * 40 + 180);
  assert.equal(wsScore(3, 8, 60), 120);
});

test("crossword: entries derive from the grids and clues exist for each", () => {
  for (const p of CW_PUZZLES) {
    const entries = cwEntries(p);
    assert.ok(entries.length >= 3, p.name);
    for (const e of entries) {
      const key = `${e.dir}${e.row}-${e.col}`;
      assert.ok(p.clues[key], `${p.name} missing clue ${key} (${e.answer})`);
      assert.ok(e.answer.length >= 2);
      assert.ok(!e.answer.includes("#"));
    }
  }
});

test("crossword: checker counts letters and score punishes peeking via checks", () => {
  const p = CW_PUZZLES[0]!;
  const w = p.rows[0]!.length;
  const solution = p.rows.flatMap((row) => row.split(""));
  assert.equal(solution.length, w * p.rows.length);
  const full = cwCorrectCount(p, solution);
  assert.equal(full.correct, full.total);
  const empty = cwCorrectCount(p, solution.map(() => ""));
  assert.equal(empty.correct, 0);
  assert.equal(cwScore(full.total, full.total, 0), full.total * 10 + 100);
  assert.equal(cwScore(10, 20, 2), 70);
});
