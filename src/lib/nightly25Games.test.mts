import assert from "node:assert/strict";
import test from "node:test";
import {
  SOKOBAN_LEVELS, parseSokoban, sokobanMove, sokobanWon, sokobanDeadlocked,
  slideSolved, slideIsSolved, slideSolvable, slideShuffle, slideMove,
  CODE_DIFFICULTIES, codeSecret, codeScore, codeWon,
  hanoiStart, hanoiPar, hanoiMove, hanoiWon,
} from "./nightly25Games.ts";

test("sokoban: level 1 solves by pushing the crate left onto the goal", () => {
  let s = parseSokoban(SOKOBAN_LEVELS[0]!);
  assert.equal(s.boxes.size, 1);
  assert.equal(s.goals.size, 1);
  const moved = sokobanMove(s, "left");
  assert.ok(moved);
  assert.equal(moved.pushed, true);
  s = moved.state;
  assert.equal(sokobanWon(s), true);
});

test("sokoban: walls block movement and every level parses with matching boxes/goals", () => {
  const s = parseSokoban(SOKOBAN_LEVELS[0]!);
  assert.equal(sokobanMove(s, "up")?.pushed, false); // open floor above
  const walled = parseSokoban({ name: "x", par: 1, rows: ["###", "#@#", "###"] });
  assert.equal(sokobanMove(walled, "left"), null);
  for (const level of SOKOBAN_LEVELS) {
    const parsed = parseSokoban(level);
    assert.equal(parsed.boxes.size, parsed.goals.size, level.name);
    assert.ok(parsed.boxes.size >= 1, level.name);
  }
});

test("sokoban: a box wedged in a bare corner is flagged as a deadlock", () => {
  const s = parseSokoban({ name: "x", par: 1, rows: ["#####", "#$  #", "# @.#", "#####"] });
  assert.equal(sokobanDeadlocked(s), true);
  const fine = parseSokoban(SOKOBAN_LEVELS[0]!);
  assert.equal(sokobanDeadlocked(fine), false);
});

test("slide puzzle: solved state, solvability rule and legal moves", () => {
  const solved = slideSolved();
  assert.equal(slideIsSolved(solved), true);
  assert.equal(slideSolvable(solved), true);
  const swapped = [...solved];
  [swapped[0], swapped[1]] = [swapped[1]!, swapped[0]!];
  assert.equal(slideSolvable(swapped), false); // single swap is unsolvable on 4×4
  const moved = slideMove(solved, 14);
  assert.ok(moved);
  assert.equal(moved[15], 15);
  assert.equal(slideMove(solved, 0), null); // not adjacent to the blank
});

test("slide puzzle: shuffles are always solvable and never pre-solved", () => {
  for (const seed of [1, 7, 42, 1234, 99999]) {
    const s = slideShuffle(seed);
    assert.equal(slideSolvable(s), true, `seed ${seed}`);
    assert.equal(slideIsSolved(s), false, `seed ${seed}`);
    assert.deepEqual([...s].sort((a, b) => a - b), slideSolved().sort((a, b) => a - b));
  }
});

test("code breaker: exact/partial scoring counts each secret peg once", () => {
  assert.deepEqual(codeScore(["red", "green", "blue", "pink"], ["red", "green", "blue", "pink"]), { exact: 4, partial: 0 });
  assert.deepEqual(codeScore(["red", "green", "blue", "pink"], ["pink", "blue", "green", "red"]), { exact: 0, partial: 4 });
  assert.deepEqual(codeScore(["red", "red", "blue", "pink"], ["red", "green", "red", "red"]), { exact: 1, partial: 1 });
  assert.deepEqual(codeScore(["red", "green", "blue", "pink"], ["orange", "orange", "orange", "orange"]), { exact: 0, partial: 0 });
});

test("code breaker: secrets respect difficulty (length, no-repeat) and win check", () => {
  for (const d of CODE_DIFFICULTIES) {
    const secret = codeSecret(123, d);
    assert.equal(secret.length, d.length);
    if (!d.repeats) assert.equal(new Set(secret).size, secret.length);
    assert.equal(codeWon(secret, [...secret]), true);
    assert.equal(codeWon(secret, secret.map((_, i) => secret[(i + 1) % secret.length]!)), secret.length < 2);
  }
});

test("hanoi: par is 2^n−1, illegal stacks are refused, full transfer wins", () => {
  assert.equal(hanoiPar(3), 7);
  assert.equal(hanoiPar(5), 31);
  let s = hanoiStart(3);
  assert.equal(hanoiMove(s, 1, 0), null); // empty peg
  s = hanoiMove(s, 0, 2)!;
  assert.equal(hanoiMove(s, 0, 2), null); // bigger disk onto smaller
  // optimal solution for 3 disks: 0→2, 0→1, 2→1, 0→2, 1→0, 1→2, 0→2
  let game = hanoiStart(3);
  for (const [f, t] of [[0, 2], [0, 1], [2, 1], [0, 2], [1, 0], [1, 2], [0, 2]] as const) {
    const next = hanoiMove(game, f, t);
    assert.ok(next, `${f}→${t}`);
    game = next;
  }
  assert.equal(hanoiWon(game, 3), true);
});
