/**
 * Pure logic for the v1.87.0 Power Desk batch (all device-local):
 * 12. Split Calculator — group expenses with per-person shares and a
 *     minimal settle-up transfer list (distinct from the royalty
 *     Split Sheet in Pro tools, which splits percentages of a release).
 * 13. Freelance Rate Calculator — target income → the hourly/day rate
 *     that actually reaches it after tax, costs and unbillable time.
 * 14. Subscription Tracker — recurring subs with monthly/yearly totals
 *     and next-charge dates.
 */

/* ── 12. Split Calculator ───────────────────────────────────────────── */

export type Expense = { id: string; label: string; amount: number; paidBy: string; among: string[] };

export type Balance = { person: string; paid: number; owes: number; net: number };
export type Transfer = { from: string; to: string; amount: number };

const round2 = (n: number) => Math.round(n * 100) / 100;

export function splitBalances(people: string[], expenses: Expense[]): Balance[] {
  const paid = new Map(people.map((p) => [p, 0]));
  const owes = new Map(people.map((p) => [p, 0]));
  for (const e of expenses) {
    if (!(e.amount > 0)) continue;
    if (paid.has(e.paidBy)) paid.set(e.paidBy, paid.get(e.paidBy)! + e.amount);
    const among = e.among.filter((p) => owes.has(p));
    if (!among.length) continue;
    const share = e.amount / among.length;
    for (const p of among) owes.set(p, owes.get(p)! + share);
  }
  return people.map((person) => {
    const p = paid.get(person) ?? 0;
    const o = owes.get(person) ?? 0;
    return { person, paid: round2(p), owes: round2(o), net: round2(p - o) };
  });
}

/** Greedy minimal transfers: biggest debtor pays biggest creditor first. */
export function settleUp(balances: Balance[]): Transfer[] {
  const debtors = balances.filter((b) => b.net < -0.005).map((b) => ({ person: b.person, left: -b.net }));
  const creditors = balances.filter((b) => b.net > 0.005).map((b) => ({ person: b.person, left: b.net }));
  debtors.sort((a, b) => b.left - a.left);
  creditors.sort((a, b) => b.left - a.left);
  const out: Transfer[] = [];
  let di = 0;
  let ci = 0;
  while (di < debtors.length && ci < creditors.length) {
    const d = debtors[di]!;
    const c = creditors[ci]!;
    const amount = round2(Math.min(d.left, c.left));
    if (amount > 0) out.push({ from: d.person, to: c.person, amount });
    d.left = round2(d.left - amount);
    c.left = round2(c.left - amount);
    if (d.left <= 0.005) di++;
    if (c.left <= 0.005) ci++;
  }
  return out;
}

/* ── 13. Freelance Rate Calculator ──────────────────────────────────── */

export type RateInput = {
  targetYearly: number; // what you want to take home, after tax
  taxPercent: number; // 0–90
  monthlyCosts: number; // software, gear, fees…
  weeksOff: number; // holidays + sick, unpaid
  billableHoursPerDay: number; // of a working day
  workDaysPerWeek: number;
};

export type RateResult = {
  grossNeeded: number;
  billableHours: number;
  hourly: number;
  daily: number;
  weekly: number;
};

export function freelanceRate(input: RateInput): RateResult {
  const tax = Math.min(90, Math.max(0, input.taxPercent)) / 100;
  const target = Math.max(0, input.targetYearly);
  const grossNeeded = tax >= 1 ? target : target / (1 - tax) + Math.max(0, input.monthlyCosts) * 12;
  const weeks = Math.max(1, 52 - Math.min(51, Math.max(0, input.weeksOff)));
  const days = weeks * Math.min(7, Math.max(1, input.workDaysPerWeek));
  const hoursPerDay = Math.min(16, Math.max(1, input.billableHoursPerDay));
  const billableHours = days * hoursPerDay;
  const hourly = billableHours > 0 ? grossNeeded / billableHours : 0;
  return {
    grossNeeded: round2(grossNeeded),
    billableHours,
    hourly: round2(hourly),
    daily: round2(hourly * hoursPerDay),
    weekly: round2(hourly * hoursPerDay * Math.min(7, Math.max(1, input.workDaysPerWeek))),
  };
}

/* ── 14. Subscription Tracker ───────────────────────────────────────── */

export type Subscription = {
  id: string;
  name: string;
  amount: number;
  cycle: "weekly" | "monthly" | "yearly";
  nextCharge: string; // YYYY-MM-DD
};

export function subMonthlyCost(s: Subscription): number {
  if (s.cycle === "weekly") return round2((s.amount * 52) / 12);
  if (s.cycle === "yearly") return round2(s.amount / 12);
  return round2(s.amount);
}

export function subTotals(subs: Subscription[]): { monthly: number; yearly: number; count: number } {
  const monthly = round2(subs.reduce((sum, s) => sum + subMonthlyCost(s), 0));
  return { monthly, yearly: round2(monthly * 12), count: subs.length };
}

/** Whole days from `today` (YYYY-MM-DD) until the charge; negative = overdue. */
export function daysUntilCharge(nextCharge: string, today: string): number {
  const a = Date.parse(`${nextCharge}T00:00:00Z`);
  const b = Date.parse(`${today}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((a - b) / 86400000);
}

/** Advance a charge date by one cycle (for the "mark paid" action). */
export function advanceCharge(nextCharge: string, cycle: Subscription["cycle"]): string {
  const d = new Date(`${nextCharge}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return nextCharge;
  if (cycle === "weekly") d.setUTCDate(d.getUTCDate() + 7);
  else if (cycle === "monthly") d.setUTCMonth(d.getUTCMonth() + 1);
  else d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

export function parseSubscriptions(raw: string | null): Subscription[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is Subscription =>
        !!s && typeof s === "object" &&
        typeof (s as Subscription).id === "string" &&
        typeof (s as Subscription).name === "string" &&
        typeof (s as Subscription).amount === "number" &&
        ((s as Subscription).cycle === "weekly" || (s as Subscription).cycle === "monthly" || (s as Subscription).cycle === "yearly") &&
        typeof (s as Subscription).nextCharge === "string",
    );
  } catch {
    return [];
  }
}
