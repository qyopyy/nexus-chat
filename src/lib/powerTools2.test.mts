import assert from "node:assert/strict";
import test from "node:test";
import {
  countdownLabel, daysUntil, nextMilestone, optionTotal, parseCountdowns, parseOptions,
  parsePractice, parseSections, payoffPlan, practiceTotals, practiceWeek, rankOptions,
  songDurationSec, spinPick, structureVerdict, type Debt, type DecisionOption,
} from "./powerTools2.ts";

test("countdowns: day math, labels, milestones, parsing", () => {
  const now = new Date(2026, 11, 22, 18, 0);
  assert.equal(daysUntil("2026-12-25", now), 3);
  assert.equal(daysUntil("2026-12-22", now), 0);
  assert.equal(daysUntil("2026-12-20", now), -2);
  assert.equal(countdownLabel(0), "Today! 🎉");
  assert.equal(countdownLabel(5), "5 days to go");
  assert.equal(countdownLabel(-3), "3 days ago");
  assert.equal(nextMilestone(0), "It's today — enjoy it!");
  assert.ok(nextMilestone(5)?.includes("7 days out"));
  assert.equal(nextMilestone(90), null);
  assert.equal(parseCountdowns("not json").length, 0);
  assert.equal(parseCountdowns(JSON.stringify([{ id: "1", title: "Gig", date: "2026-12-31", emoji: "🎤", createdAt: 1 }])).length, 1);
});

test("song structure: duration math and verdicts", () => {
  const sections = [
    { id: "1", kind: "Intro", bars: 8 },
    { id: "2", kind: "Verse", bars: 16 },
    { id: "3", kind: "Chorus", bars: 16 },
    { id: "4", kind: "Verse", bars: 16 },
    { id: "5", kind: "Chorus", bars: 16 },
  ];
  // 72 bars * 4 beats * 60 / 120bpm = 144s
  assert.equal(songDurationSec(sections, 120), 144);
  assert.match(structureVerdict(sections, 140), /sweet spot|short side/);
  assert.match(structureVerdict([{ id: "1", kind: "Verse", bars: 16 }], 120), /No chorus/);
  assert.equal(parseSections(JSON.stringify([{ id: "1", kind: "Nope", bars: 8 }])).length, 0);
});

test("debt payoff: avalanche clears, underfunded budget is flagged", () => {
  const debts: Debt[] = [
    { id: "a", name: "Card", balance: 1200, apr: 24, minPayment: 40 },
    { id: "b", name: "Loan", balance: 3000, apr: 6, minPayment: 60 },
  ];
  const plan = payoffPlan(debts, 300, "avalanche");
  assert.ok(plan.feasible);
  assert.ok(plan.months > 0 && plan.months < 24);
  assert.equal(plan.order[0], "Card");
  const snow = payoffPlan(debts, 300, "snowball");
  assert.equal(snow.order[0], "Card"); // smallest balance first too
  const broke = payoffPlan(debts, 50, "avalanche");
  assert.equal(broke.feasible, false);
  assert.match(broke.note, /minimums/);
  assert.equal(payoffPlan([], 300, "avalanche").months, 0);
});

test("decision maker: totals, ranking, deterministic spin", () => {
  const opts: DecisionOption[] = [
    { id: "1", name: "Stay", pros: ["calm"], cons: ["boring", "slow"], score: 5 },
    { id: "2", name: "Move", pros: ["fresh", "gigs"], cons: [], score: 5 },
  ];
  assert.equal(optionTotal(opts[0]!), 5 + 2 - 4);
  assert.equal(rankOptions(opts)[0]!.name, "Move");
  assert.equal(spinPick(opts, 42)?.id, spinPick(opts, 42)?.id);
  assert.equal(spinPick([], 1), null);
  assert.equal(parseOptions("[]").length, 0);
});

test("practice journal: totals, week bars, streak", () => {
  const now = new Date(2026, 11, 22, 12, 0);
  const entries = [
    { id: "1", day: "2026-12-22", minutes: 30, focus: "Scales" },
    { id: "2", day: "2026-12-21", minutes: 45, focus: "Mixing" },
    { id: "3", day: "2026-12-10", minutes: 60, focus: "Live set" },
  ];
  const t = practiceTotals(entries, now);
  assert.equal(t.totalMinutes, 135);
  assert.equal(t.weekMinutes, 75);
  assert.equal(t.streak, 2);
  const week = practiceWeek(entries, now);
  assert.equal(week.length, 7);
  assert.equal(week[6]!.minutes, 30);
  assert.equal(parsePractice("junk").length, 0);
});
