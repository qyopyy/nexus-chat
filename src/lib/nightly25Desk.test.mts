import assert from "node:assert/strict";
import test from "node:test";
import {
  splitBalances, settleUp, freelanceRate,
  subMonthlyCost, subTotals, daysUntilCharge, advanceCharge, parseSubscriptions,
  type Subscription,
} from "./nightly25Desk.ts";

test("split calculator: equal shares, balances net to zero", () => {
  const balances = splitBalances(["Ana", "Bo", "Cy"], [
    { id: "1", label: "Dinner", amount: 90, paidBy: "Ana", among: ["Ana", "Bo", "Cy"] },
    { id: "2", label: "Taxi", amount: 30, paidBy: "Bo", among: ["Ana", "Bo"] },
  ]);
  const ana = balances.find((b) => b.person === "Ana")!;
  assert.equal(ana.paid, 90);
  assert.equal(ana.owes, 45);
  assert.equal(ana.net, 45);
  assert.equal(Math.round(balances.reduce((a, b) => a + b.net, 0) * 100) / 100, 0);
});

test("split calculator: settle-up clears every balance with minimal transfers", () => {
  const balances = splitBalances(["Ana", "Bo", "Cy"], [
    { id: "1", label: "Hotel", amount: 300, paidBy: "Ana", among: ["Ana", "Bo", "Cy"] },
  ]);
  const transfers = settleUp(balances);
  assert.equal(transfers.length, 2);
  assert.ok(transfers.every((t) => t.to === "Ana" && t.amount === 100));
  // applying the transfers zeroes everyone
  const net = new Map(balances.map((b) => [b.person, b.net]));
  for (const t of transfers) {
    net.set(t.from, net.get(t.from)! + t.amount);
    net.set(t.to, net.get(t.to)! - t.amount);
  }
  for (const v of net.values()) assert.equal(Math.round(v * 100) / 100, 0);
  assert.deepEqual(settleUp(splitBalances(["Ana"], [])), []);
});

test("freelance rate: gross-up for tax and costs, hourly from billable hours", () => {
  const r = freelanceRate({ targetYearly: 60000, taxPercent: 25, monthlyCosts: 100, weeksOff: 4, billableHoursPerDay: 6, workDaysPerWeek: 5 });
  assert.equal(r.grossNeeded, 81200); // 60000/0.75 + 1200
  assert.equal(r.billableHours, 48 * 5 * 6);
  assert.equal(r.hourly, Math.round((81200 / 1440) * 100) / 100);
  assert.ok(r.daily > r.hourly && r.weekly > r.daily);
  const zero = freelanceRate({ targetYearly: 0, taxPercent: 0, monthlyCosts: 0, weeksOff: 0, billableHoursPerDay: 8, workDaysPerWeek: 5 });
  assert.equal(zero.hourly, 0);
});

test("subscription tracker: cycle maths, totals, charge dates", () => {
  const subs: Subscription[] = [
    { id: "1", name: "DAW", amount: 20, cycle: "monthly", nextCharge: "2026-12-28" },
    { id: "2", name: "Cloud", amount: 120, cycle: "yearly", nextCharge: "2027-01-01" },
    { id: "3", name: "Gym app", amount: 5, cycle: "weekly", nextCharge: "2026-12-26" },
  ];
  assert.equal(subMonthlyCost(subs[1]!), 10);
  assert.equal(subMonthlyCost(subs[2]!), Math.round(((5 * 52) / 12) * 100) / 100);
  const totals = subTotals(subs);
  assert.equal(totals.count, 3);
  assert.equal(totals.yearly, Math.round(totals.monthly * 12 * 100) / 100);
  assert.equal(daysUntilCharge("2026-12-28", "2026-12-25"), 3);
  assert.equal(daysUntilCharge("2026-12-20", "2026-12-25"), -5);
  assert.equal(advanceCharge("2026-12-28", "monthly"), "2027-01-28");
  assert.equal(advanceCharge("2026-12-28", "weekly"), "2027-01-04");
  assert.equal(advanceCharge("2026-12-28", "yearly"), "2027-12-28");
  assert.equal(parseSubscriptions(JSON.stringify(subs)).length, 3);
  assert.deepEqual(parseSubscriptions("junk"), []);
});
