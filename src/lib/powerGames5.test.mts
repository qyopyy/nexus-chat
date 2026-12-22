import assert from "node:assert/strict";
import test from "node:test";
import {
  WORD_LIST, dailyWord, floodBoard, floodStep, floodWon, letterStates, markGuess,
  picrossClues, picrossComplete, picrossPuzzle, typePassage, typeStats, validWordGuess,
  wordGridScore,
} from "./powerGames5.ts";

test("markGuess handles hits, nears and duplicate letters", () => {
  assert.deepEqual(markGuess("nexus", "nexus"), ["hit", "hit", "hit", "hit", "hit"]);
  assert.deepEqual(markGuess("nexus", "xenon"), ["near", "hit", "near", "miss", "miss"]);
  // answer has one 's' (index 4); guess has two — only the exact one is a hit, other is a miss
  const m = markGuess("nexus", "saxes");
  assert.equal(m[0], "miss");
  assert.equal(m[4], "hit");
  assert.deepEqual(markGuess("apple", "ppppp"), ["miss", "hit", "hit", "miss", "miss"]);
});

test("daily word is stable within a day and always from the list", () => {
  const d = new Date(2026, 11, 22, 9, 30);
  const a = dailyWord(d);
  assert.equal(a.word, dailyWord(new Date(2026, 11, 22, 23, 59)).word);
  assert.ok((WORD_LIST as readonly string[]).includes(a.word));
  assert.equal(a.word.length, 5);
  assert.ok(validWordGuess("nexus"));
  assert.ok(!validWordGuess("nex"));
  assert.ok(!validWordGuess("nexu5"));
  assert.equal(wordGridScore(true, 1, 10) > wordGridScore(true, 6, 10), true);
  assert.equal(wordGridScore(false, 6, 100), 0);
});

test("letterStates keeps the best mark per letter", () => {
  const s = letterStates("nexus", ["xenon"]);
  assert.equal(s.x, "near");
  assert.equal(s.e, "hit");
  assert.equal(s.o, "miss");
});

test("picross clues count runs and puzzles complete against their solution", () => {
  assert.deepEqual(picrossClues([[true, true, false, true, false, true, true, true]]), [[2, 1, 3]]);
  assert.deepEqual(picrossClues([[false, false]]), [[0]]);
  const p = picrossPuzzle(0);
  assert.equal(p.rowClues.length, p.size);
  assert.equal(p.colClues.length, p.size);
  assert.ok(picrossComplete(p.solution, p.solution));
  const wrong = p.solution.map((r) => [...r]);
  wrong[0]![0] = !wrong[0]![0];
  assert.ok(!picrossComplete(p.solution, wrong));
  for (let i = 0; i < 5; i++) {
    const pz = picrossPuzzle(i);
    assert.equal(pz.solution.length, pz.size);
    assert.ok(pz.solution.every((r) => r.length === pz.size));
  }
});

test("flood step recolours only the connected region and can win", () => {
  const board = [0, 0, 1, 0, 1, 1, 2, 2, 2];
  const next = floodStep(board, 3, 1);
  assert.deepEqual(next, [1, 1, 1, 1, 1, 1, 2, 2, 2]);
  assert.deepEqual(floodStep(next, 3, 1), next);
  const won = floodStep(next, 3, 2);
  assert.ok(floodWon(won));
  const gen = floodBoard(42);
  assert.equal(gen.length, 100);
  assert.ok(gen.every((c) => c >= 0 && c < 5));
  assert.deepEqual(floodBoard(42), gen);
});

test("type stats compute wpm and accuracy, passage is seeded", () => {
  const passage = typePassage(7);
  assert.equal(typePassage(7), passage);
  const perfect = typeStats(passage, passage, 30);
  assert.equal(perfect.accuracy, 100);
  assert.equal(perfect.done, true);
  assert.ok(perfect.wpm > 0);
  const half = typeStats(passage, passage.slice(0, Math.floor(passage.length / 2)), 30);
  assert.equal(half.done, false);
  const typo = typeStats("abcde", "abxde", 60);
  assert.equal(typo.accuracy, 80);
  assert.equal(typo.correct, 4);
});
