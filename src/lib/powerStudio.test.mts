import assert from "node:assert/strict";
import test from "node:test";
import {
  addDays, bestStreak, bpmFromTaps, budgetStats, budgetText, camelotCode, compatibleCamelot,
  currentStreak, delayText, delayTimes, diffDays, focusStats, formatClock, habitStats,
  habitsSummary, invoiceCalc, invoiceText, isIsoDate, keyInfo, keyText, lastNDays, nextTaps,
  remainingSeconds, rolloutPlan, rolloutStats, rolloutText, rootPc, scaleNotes, toggleHabitDay,
  type BudgetEntry, type FocusSession, type Habit,
} from "./powerStudio.ts";

// ── Dates ────────────────────────────────────────────────────────────────────
test("date helpers cross month, year and leap boundaries", () => {
  assert.equal(addDays("2026-01-31", 1), "2026-02-01");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addDays("2026-03-01", -28), "2026-02-01");
  assert.equal(addDays("not-a-date", 3), "not-a-date");
  assert.equal(diffDays("2026-12-20", "2026-12-27"), 7);
  assert.equal(diffDays("2026-12-27", "2026-12-20"), -7);
  assert.deepEqual(lastNDays("2026-01-02", 3), ["2025-12-31", "2026-01-01", "2026-01-02"]);
  assert.equal(isIsoDate("2026-02-30"), false);
  assert.equal(isIsoDate("2026-12-21"), true);
});

// ── Budget ───────────────────────────────────────────────────────────────────
const entries: BudgetEntry[] = [
  { id: "1", name: "Salary", amount: 2000, category: "Other", kind: "income" },
  { id: "2", name: "Rent", amount: 700, category: "Housing", kind: "expense" },
  { id: "3", name: "Groceries", amount: 300, category: "Food", kind: "expense" },
  { id: "4", name: "Gigs out", amount: 200, category: "Fun", kind: "expense" },
  { id: "5", name: "ETF", amount: 400, category: "Savings & investing", kind: "expense" },
];

test("budget totals, savings rate, category shares and runway", () => {
  const s = budgetStats(entries, 4800);
  assert.equal(s.income, 2000);
  assert.equal(s.expenses, 1600);
  assert.equal(s.net, 400);
  assert.equal(s.savingsRatePct, 20);
  assert.equal(s.categoryShares[0].category, "Housing");
  assert.equal(s.categoryShares[0].pctOfExpenses, 43.8);
  assert.equal(s.categoryShares[0].pctOfIncome, 35);
  assert.equal(s.runwayMonths, 3);
  assert.equal(budgetStats([], 100).runwayMonths, null);
  assert.match(budgetText(entries, 4800), /Runway: 3 months/);
});

test("50/30/20 check counts leftover money as savings", () => {
  const s = budgetStats(entries);
  assert.deepEqual(s.buckets, { needs: 1000, wants: 200, savings: 400 });
  assert.equal(s.rule.needsPct, 50);
  assert.equal(s.rule.wantsPct, 10);
  assert.equal(s.rule.savingsPct, 40); // 400 saved + 400 left over
  assert.equal(s.rulePasses, true);
  const tight = budgetStats([
    { id: "1", name: "Pay", amount: 1000, category: "Other", kind: "income" },
    { id: "2", name: "Rent", amount: 800, category: "Housing", kind: "expense" },
  ]);
  assert.equal(tight.rule.needsOk, false);
  assert.equal(tight.rule.savingsOk, true); // the 200 left over is exactly 20%
  assert.equal(tight.savingsRatePct, 20);
  assert.equal(budgetStats([{ id: "x", name: "Debt", amount: -50, category: "Fun", kind: "expense" }]).expenses, 0);
});

// ── Habits ───────────────────────────────────────────────────────────────────
test("streaks survive an unchecked today but break on a real gap", () => {
  const days = ["2026-12-18", "2026-12-19", "2026-12-20"];
  assert.equal(currentStreak(days, "2026-12-20"), 3);
  assert.equal(currentStreak(days, "2026-12-21"), 3); // today not done yet
  assert.equal(currentStreak(days, "2026-12-22"), 0); // gap day missed
  assert.equal(bestStreak([...days, "2026-12-10", "2026-12-11", "2026-12-20"]), 3);
  assert.equal(bestStreak([]), 0);
  assert.equal(bestStreak(["2026-12-31", "2027-01-01", "2027-01-02"]), 3);
});

test("habit stats, toggling and summary", () => {
  const habit: Habit = { id: "h1", name: "Practice", days: ["2026-12-15", "2026-12-19", "2026-12-20", "2026-12-21"] };
  const s = habitStats(habit, "2026-12-21");
  assert.equal(s.current, 3);
  assert.equal(s.weekDone, 4);
  assert.equal(s.weekPct, 57);
  assert.equal(s.doneToday, true);
  const off = toggleHabitDay(habit, "2026-12-21");
  assert.deepEqual(off.days, ["2026-12-15", "2026-12-19", "2026-12-20"]);
  assert.deepEqual(toggleHabitDay(off, "2026-12-21").days, habit.days);
  const summary = habitsSummary([habit, { id: "h2", name: "Read", days: [] }], "2026-12-21");
  assert.deepEqual(summary, { count: 2, doneToday: 1, avgWeekPct: 29, bestCurrent: 3 });
});

// ── Focus ────────────────────────────────────────────────────────────────────
test("focus clock, remaining time and session stats", () => {
  assert.equal(formatClock(0), "00:00");
  assert.equal(formatClock(25 * 60), "25:00");
  assert.equal(formatClock(3661), "1:01:01");
  assert.equal(remainingSeconds(10_000, 4_200), 6);
  assert.equal(remainingSeconds(10_000, 99_000), 0);
  const sessions: FocusSession[] = [
    { id: "1", date: "2026-12-21", minutes: 25, label: "Mix", kind: "focus" },
    { id: "2", date: "2026-12-21", minutes: 5, label: "Break", kind: "break" },
    { id: "3", date: "2026-12-20", minutes: 50, label: "Write", kind: "focus" },
    { id: "4", date: "2026-12-01", minutes: 25, label: "Old", kind: "focus" },
  ];
  const s = focusStats(sessions, "2026-12-21");
  assert.equal(s.todayMinutes, 25);
  assert.equal(s.todaySessions, 1);
  assert.equal(s.weekMinutes, 75);
  assert.equal(s.totalMinutes, 100);
  assert.equal(s.streakDays, 2);
});

// ── Invoice ──────────────────────────────────────────────────────────────────
test("invoice math: tax set-aside, deposit, per-hour", () => {
  const c = invoiceCalc({ client: "Club", date: "2026-12-21", description: "DJ set", fee: 500, travel: 50, hours: 4, taxPct: 20, depositPct: 30 });
  assert.equal(c.subtotal, 550);
  assert.equal(c.taxSetAside, 110);
  assert.equal(c.net, 440);
  assert.equal(c.deposit, 165);
  assert.equal(c.balanceDue, 385);
  assert.equal(c.perHour, 137.5);
  assert.equal(c.netPerHour, 110);
});

test("invoice clamps percentages and renders copy-ready text", () => {
  const input = { client: "Club Nexus", date: "2026-12-21", description: "Live set", fee: 300, travel: 0, hours: 0, taxPct: 150, depositPct: -5 };
  const c = invoiceCalc(input);
  assert.equal(c.taxPct, 100);
  assert.equal(c.deposit, 0);
  assert.equal(c.perHour, null);
  const text = invoiceText({ ...input, taxPct: 20, depositPct: 50 });
  assert.match(text, /INVOICE — Club Nexus/);
  assert.match(text, /Total: €300\.00/);
  assert.match(text, /Deposit \(50%\): €150\.00/);
});

// ── Tempo ────────────────────────────────────────────────────────────────────
test("tap tempo computes BPM and resets after a gap", () => {
  assert.equal(bpmFromTaps([]), null);
  assert.equal(bpmFromTaps([1000]), null);
  assert.equal(bpmFromTaps([0, 500, 1000, 1500]), 120);
  assert.equal(bpmFromTaps([0, 468.75, 937.5]), 128);
  // Old slow taps before a >2s gap are ignored.
  assert.equal(bpmFromTaps([0, 1000, 5000, 5500, 6000]), 120);
  assert.deepEqual(nextTaps([0, 500], 4000), [4000]);
  assert.deepEqual(nextTaps([0, 500], 1000), [0, 500, 1000]);
});

test("delay times for 120 BPM and clamping", () => {
  const d = delayTimes(120);
  const byLabel = Object.fromEntries(d.rows.map((r) => [r.label, r.ms]));
  assert.equal(byLabel["1/4 note"], 500);
  assert.equal(byLabel["1/8 note"], 250);
  assert.equal(byLabel["Dotted 1/8"], 375);
  assert.equal(byLabel["1/16 note"], 125);
  assert.equal(byLabel["1/8 triplet"], 166.7);
  assert.equal(d.reverbPreDelayMs, 31.3);
  assert.equal(delayTimes(9999).bpm, 400);
  assert.match(delayText(128), /Dotted 1\/8: 351\.6 ms/);
});

// ── Key & chords ─────────────────────────────────────────────────────────────
test("scales and diatonic chords in several keys", () => {
  assert.deepEqual(scaleNotes(0, "major"), ["C", "D", "E", "F", "G", "A", "B"]);
  assert.deepEqual(scaleNotes(9, "minor"), ["A", "B", "C", "D", "E", "F", "G"]);
  assert.deepEqual(scaleNotes(6, "major"), ["F#", "G#", "A#", "B", "C#", "D#", "F"]);
  const c = keyInfo(0, "major");
  assert.deepEqual(c.chords.map((x) => x.name), ["C", "Dm", "Em", "F", "G", "Am", "Bdim"]);
  assert.equal(c.relative, "A minor");
  const am = keyInfo(9, "minor");
  assert.deepEqual(am.chords.map((x) => x.name), ["Am", "Bdim", "C", "Dm", "Em", "F", "G"]);
  assert.deepEqual(am.chords.map((x) => x.degree), ["i", "ii°", "III", "iv", "v", "VI", "VII"]);
  assert.equal(rootPc("Bb"), 10);
  assert.equal(rootPc("F#"), 6);
  assert.equal(rootPc("H"), null);
});

test("Camelot codes and compatible keys", () => {
  assert.equal(camelotCode(0, "major"), "8B"); // C
  assert.equal(camelotCode(7, "major"), "9B"); // G
  assert.equal(camelotCode(5, "major"), "7B"); // F
  assert.equal(camelotCode(4, "major"), "12B"); // E
  assert.equal(camelotCode(9, "minor"), "8A"); // Am
  assert.equal(camelotCode(2, "minor"), "7A"); // Dm
  assert.equal(camelotCode(6, "minor"), "11A"); // F#m
  assert.deepEqual(compatibleCamelot("8A"), ["8A", "7A", "9A", "8B"]);
  assert.deepEqual(compatibleCamelot("12B"), ["12B", "11B", "1B", "12A"]);
  assert.deepEqual(compatibleCamelot("nope"), []);
});

test("progressions transpose to chord names", () => {
  const g = keyInfo(7, "major");
  const pop = g.progressions.find((p) => p.name === "Pop anthem");
  assert.equal(pop?.roman, "I – V – vi – IV");
  assert.deepEqual(pop?.chords, ["G", "D", "Em", "C"]);
  const dm = keyInfo(2, "minor");
  assert.deepEqual(dm.progressions[0].chords, ["Dm", "A#", "F", "C"]);
  assert.match(keyText(0, "major"), /Camelot 8B/);
});

// ── Rollout ──────────────────────────────────────────────────────────────────
test("rollout timeline dates cross month boundaries", () => {
  const plan = rolloutPlan("2027-01-15", [], "2026-12-21");
  assert.equal(plan.length, 7);
  assert.deepEqual(plan.map((t) => t.date), [
    "2026-12-18", "2026-12-25", "2027-01-01", "2027-01-08", "2027-01-14", "2027-01-15", "2027-01-22",
  ]);
  assert.deepEqual(plan.map((t) => t.label), ["T-28", "T-21", "T-14", "T-7", "T-1", "Release day", "T+7"]);
  assert.equal(plan[0].status, "overdue");
  assert.equal(plan[5].daysUntil, 25);
  assert.deepEqual(rolloutPlan("garbage"), []);
});

test("rollout done/overdue stats and checklist text", () => {
  const plan = rolloutPlan("2026-12-25", ["pitch", "teaser"], "2026-12-21");
  const s = rolloutStats(plan);
  assert.equal(s.done, 2);
  assert.equal(s.pct, 29);
  assert.equal(s.next?.id, "presave");
  // Pitch/teaser done; pre-save (Dec 11) and final assets (Dec 18) are overdue.
  assert.equal(s.overdue, 2);
  const late = rolloutStats(rolloutPlan("2026-12-25", [], "2026-12-21"));
  assert.equal(late.overdue, 4); // pitch, teaser, pre-save, final assets
  const text = rolloutText("Midnight City", "2026-12-25", ["pitch"], "2026-12-21");
  assert.match(text, /☑ 2026-11-27 · T-28 — Pitch playlists & press/);
  assert.match(text, /☐ 2026-12-25 · Release day/);
  assert.match(text, /⚠️ overdue/);
});
