import { test } from "node:test";
import assert from "node:assert/strict";
import {
  lightsOutNew, lightsOutPress, lightsOutWon, lightsOutScore,
  pegStart, pegMoves, pegApply, pegCount, pegScore,
  linesNewGame, linesPath, linesClears, linesSpawn, linesClearScore, linesEmpty,
  DICE_CATEGORIES, diceCategoryScore, diceTotal,
  savingsPlan, makeTeams, teamStrength,
  numberToWords, toRoman, fromRoman, percentOf, whatPercent, percentChange,
  convertBase, textToBinary, binaryToText,
  daysBetween, addDays, businessDaysBetween, ageBreakdown, parseDuration, formatDuration,
  unitPricePer100, rankUnitPrices,
  aspectRatio, scaleToWidth, scaleToHeight,
  meetingCost, applyDiscounts, discountPercent, vatFromNet, vatFromGross,
} from "./mega193.ts";

/* ── Lights Out ── */

test("lights out: generated boards are unsolved and solvable by construction", () => {
  for (const seed of [1, 7, 42, 99, 1234]) {
    const b = lightsOutNew(seed, 5);
    assert.equal(b.length, 25);
    assert.equal(lightsOutWon(b), false);
    assert.ok(b.some(Boolean), "board has lit cells");
  }
});

test("lights out: pressing a cell toggles the cross", () => {
  const empty = Array(25).fill(false);
  const b = lightsOutPress(empty, 12, 5); // centre
  const lit = b.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
  assert.deepEqual(lit, [7, 11, 12, 13, 17]);
  const corner = lightsOutPress(empty, 0, 5);
  assert.deepEqual(corner.map((v, i) => (v ? i : -1)).filter((i) => i >= 0), [0, 1, 5]);
  // pressing twice undoes
  assert.deepEqual(lightsOutPress(b, 12, 5), empty);
  assert.ok(lightsOutScore(10) > lightsOutScore(30));
});

/* ── Peg Solitaire ── */

test("peg solitaire: start position, legal moves, apply", () => {
  const start = pegStart();
  assert.equal(start.length, 49);
  assert.equal(pegCount(start), 32);
  assert.equal(start[24], 0);
  const moves = pegMoves(start);
  assert.equal(moves.length, 4); // only jumps into the centre
  const after = pegApply(start, moves[0]!);
  assert.equal(pegCount(after), 31);
  assert.equal(after[moves[0]!.to], 1);
  assert.equal(after[moves[0]!.from], 0);
  // illegal move is a no-op copy
  const bogus = pegApply(start, { from: 0, over: 1, to: 2 });
  assert.deepEqual(bogus, start);
  assert.ok(pegScore(start) > 0);
});

/* ── Color Lines ── */

test("color lines: path exists through empties, blocked by balls", () => {
  const board = Array(81).fill(null) as (number | null)[];
  board[0] = 1;
  assert.ok(linesPath(board, 0, 80));
  // wall off row 1 completely
  for (let x = 0; x < 9; x++) board[9 + x] = 2;
  board[9] = 2;
  assert.equal(linesPath(board, 0, 80), null);
  assert.equal(linesPath(board, 0, 9), null); // occupied target
});

test("color lines: clears find runs of 5+ in all directions", () => {
  const board = Array(81).fill(null) as (number | null)[];
  for (let i = 0; i < 5; i++) board[i] = 3; // horizontal
  for (let i = 0; i < 5; i++) board[20 + i * 9] = 4; // vertical (col 2)
  const clears = linesClears(board);
  assert.equal(clears.length, 10);
  assert.ok(linesClearScore(5) === 50 && linesClearScore(7) === 82);
  assert.equal(linesClearScore(4), 0);
});

test("color lines: new game deals 5 balls, spawn respects empties", () => {
  const { board, next } = linesNewGame(5);
  assert.equal(board.filter((c) => c != null).length, 5);
  assert.equal(next.length, 3);
  const { spawned } = linesSpawn(board, () => 0.42, 3);
  assert.equal(spawned.length, 3);
  assert.ok(linesEmpty(board).length === 76);
});

/* ── Dice Poker ── */

test("dice poker: category scoring", () => {
  assert.equal(diceCategoryScore("ones", [1, 1, 3, 4, 1]), 3);
  assert.equal(diceCategoryScore("sixes", [6, 6, 2, 3, 4]), 12);
  assert.equal(diceCategoryScore("threeKind", [4, 4, 4, 2, 6]), 20);
  assert.equal(diceCategoryScore("threeKind", [4, 4, 2, 2, 6]), 0);
  assert.equal(diceCategoryScore("fourKind", [5, 5, 5, 5, 1]), 21);
  assert.equal(diceCategoryScore("fullHouse", [3, 3, 3, 5, 5]), 25);
  assert.equal(diceCategoryScore("fullHouse", [3, 3, 3, 3, 5]), 0);
  assert.equal(diceCategoryScore("smallStraight", [1, 2, 3, 4, 6]), 30);
  assert.equal(diceCategoryScore("smallStraight", [1, 2, 3, 5, 6]), 0);
  assert.equal(diceCategoryScore("largeStraight", [2, 3, 4, 5, 6]), 40);
  assert.equal(diceCategoryScore("nexus", [4, 4, 4, 4, 4]), 50);
  assert.equal(diceCategoryScore("chance", [6, 5, 4, 3, 2]), 20);
  assert.equal(DICE_CATEGORIES.length, 13);
});

test("dice poker: totals with upper bonus", () => {
  const card: Record<string, number | null> = { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18, chance: 20 };
  const t = diceTotal(card);
  assert.equal(t.upper, 63);
  assert.equal(t.bonus, 35);
  assert.equal(t.total, 63 + 35 + 20);
  const low = diceTotal({ ones: 2, chance: 10 });
  assert.equal(low.bonus, 0);
  assert.equal(low.total, 12);
});

/* ── Tools ── */

test("savings plan: reaches the goal, interest adds up", () => {
  const p = savingsPlan({ target: 1200, monthly: 100 });
  assert.equal(p.reached, true);
  assert.equal(p.months, 12);
  assert.equal(p.interestEarned, 0);
  const withRate = savingsPlan({ target: 1200, monthly: 100, annualRatePct: 12 });
  assert.equal(withRate.reached, true);
  assert.ok(withRate.months <= 12);
  assert.ok(withRate.interestEarned > 0);
  const never = savingsPlan({ target: 1000, monthly: 0 });
  assert.equal(never.reached, false);
  // No deposits + no interest: the simulation stops immediately, and the
  // reported month count must say so (1), not the 100-year cap (1.94.0).
  assert.equal(never.months, 1);
});

test("team picker: balanced snake draft", () => {
  const players = [10, 9, 8, 7, 6, 5, 4, 3].map((skill, i) => ({ name: `P${i}`, skill }));
  const teams = makeTeams(players, 2, 3);
  assert.equal(teams.length, 2);
  assert.equal(teams[0]!.length, 4);
  assert.equal(teams[1]!.length, 4);
  const s0 = teamStrength(teams[0]!);
  const s1 = teamStrength(teams[1]!);
  assert.ok(Math.abs(s0 - s1) <= 2, `strengths ${s0} vs ${s1}`);
  const all = teams.flat().map((p) => p.name).sort();
  assert.deepEqual(all, players.map((p) => p.name).sort());
});

test("number lab: words, roman, percents", () => {
  assert.equal(numberToWords(0), "zero");
  assert.equal(numberToWords(42), "forty-two");
  assert.equal(numberToWords(115), "one hundred fifteen");
  assert.equal(numberToWords(2026), "two thousand twenty-six");
  assert.equal(numberToWords(1_250_000), "one million two hundred fifty thousand");
  assert.equal(numberToWords(-7), "minus seven");
  assert.equal(toRoman(2026), "MMXXVI");
  assert.equal(toRoman(49), "XLIX");
  assert.equal(toRoman(0), "");
  assert.equal(fromRoman("MMXXVI"), 2026);
  assert.equal(fromRoman("XLIX"), 49);
  assert.equal(fromRoman("IIII"), null);
  assert.equal(fromRoman("hello"), null);
  assert.equal(percentOf(20, 250), 50);
  assert.equal(whatPercent(25, 200), 12.5);
  assert.equal(percentChange(80, 100), 25);
  assert.equal(percentChange(100, 80), -20);
});

test("base lab: conversions and text/binary", () => {
  assert.equal(convertBase("FF", 16, 10), "255");
  assert.equal(convertBase("255", 10, 2), "11111111");
  assert.equal(convertBase("1010", 2, 16), "A");
  assert.equal(convertBase("2", 2, 10), null);
  assert.equal(convertBase("", 10, 16), null);
  assert.equal(textToBinary("A"), "01000001");
  assert.equal(binaryToText("01000001 01000010"), "AB");
  assert.equal(binaryToText("012"), null);
});

test("time & date: diffs, business days, age, durations", () => {
  assert.equal(daysBetween("2026-12-20", "2026-12-25"), 5);
  assert.equal(daysBetween("2026-12-25", "2026-12-20"), -5);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  // Fri 2026-12-25 → Mon 2026-12-28 is 1 business day (Mon)
  assert.equal(businessDaysBetween("2026-12-25", "2026-12-28"), 1);
  const age = ageBreakdown("2000-06-15", "2026-12-25");
  assert.deepEqual(age && { y: age.years, m: age.months, d: age.days }, { y: 26, m: 6, d: 10 });
  assert.equal(parseDuration("1:30"), 90);
  assert.equal(parseDuration("2h 15m"), 135);
  assert.equal(parseDuration("90"), 90);
  assert.equal(parseDuration("nope"), null);
  assert.equal(formatDuration(135), "2h 15m");
  assert.equal(formatDuration(45), "45m");
});

test("unit price: per-100 ranking", () => {
  assert.equal(unitPricePer100({ name: "a", price: 500, qty: 500, unit: "g" }), 100);
  assert.equal(unitPricePer100({ name: "b", price: 900, qty: 1, unit: "kg" }), 90);
  const rows = rankUnitPrices([
    { name: "a", price: 500, qty: 500, unit: "g" },
    { name: "b", price: 900, qty: 1, unit: "kg" },
  ]);
  assert.equal(rows[0]!.item.name, "b");
  assert.equal(rows[0]!.best, true);
  assert.equal(unitPricePer100({ name: "x", price: 1, qty: 0, unit: "g" }), null);
});

test("aspect ratio: reduce, scale", () => {
  assert.deepEqual(aspectRatio(1920, 1080), { label: "16:9", decimal: 1.778 });
  assert.deepEqual(aspectRatio(1080, 1350), { label: "4:5", decimal: 0.8 });
  assert.deepEqual(scaleToWidth(1920, 1080, 1280), { w: 1280, h: 720 });
  assert.deepEqual(scaleToHeight(1920, 1080, 540), { w: 960, h: 540 });
  assert.equal(aspectRatio(0, 10), null);
});

test("meeting cost, discounts, VAT", () => {
  const mc = meetingCost([{ name: "A", hourly: 60 }, { name: "B", hourly: 30 }], 30);
  assert.equal(mc.perHour, 90);
  assert.equal(mc.total, 45);
  const d = applyDiscounts(100, [10, 20]);
  assert.equal(d.final, 72);
  assert.equal(d.saved, 28);
  assert.equal(d.effectivePct, 28);
  assert.equal(discountPercent(200, 150), 25);
  assert.deepEqual(vatFromNet(100, 27), { vat: 27, gross: 127 });
  assert.deepEqual(vatFromGross(127, 27), { vat: 27, net: 100 });
});
