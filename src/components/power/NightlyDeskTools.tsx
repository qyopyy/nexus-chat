"use client";

import { useMemo, useState } from "react";
import { useStored, uid } from "@/components/apps/pro/kit";
import {
  splitBalances, settleUp, freelanceRate, parseSubscriptions,
  subTotals, subMonthlyCost, daysUntilCharge, advanceCharge,
  type Expense, type Subscription,
} from "@/lib/nightly25Desk";
import { Row, StatRow, Tool, btn, field, ghost, label } from "./ui";

const money = (n: number) => n.toLocaleString(undefined, { style: "currency", currency: "EUR" });

/* ── Split Calculator (group expenses + settle-up) ──────────────────── */

export function SplitCalculatorTool() {
  const [peopleRaw, setPeopleRaw] = useStored("power.split.people", "Ana, Bo, Cy");
  const [expenses, setExpenses] = useStored<Expense[]>("power.split.expenses", []);
  const [what, setWhat] = useState("");
  const [amount, setAmount] = useState(0);
  const [paidBy, setPaidBy] = useState("");
  const people = useMemo(() => [...new Set(peopleRaw.split(",").map((p) => p.trim()).filter(Boolean))].slice(0, 12), [peopleRaw]);
  const balances = useMemo(() => splitBalances(people, expenses), [people, expenses]);
  const transfers = useMemo(() => settleUp(balances), [balances]);
  const payer = paidBy && people.includes(paidBy) ? paidBy : (people[0] ?? "");

  return (
    <Tool id="splitcalc" emoji="🧾" title="Split Calculator" blurb="Group expenses with per-person shares and a settle-up list that clears everyone with the fewest transfers. On this device only.">
      <label className="block">
        <span className={label}>People (comma separated)</span>
        <input value={peopleRaw} onChange={(e) => setPeopleRaw(e.target.value)} className={field} placeholder="Ana, Bo, Cy" />
      </label>
      <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_120px_140px_auto]">
        <input value={what} onChange={(e) => setWhat(e.target.value)} placeholder="What was it? (Dinner)" className={field} />
        <input type="number" min={0} step="0.01" value={amount || ""} onChange={(e) => setAmount(Number(e.target.value))} placeholder="€" className={field} aria-label="Amount" />
        <select value={payer} onChange={(e) => setPaidBy(e.target.value)} className={field} aria-label="Paid by">
          {people.map((p) => <option key={p} value={p}>{p} paid</option>)}
        </select>
        <button
          className={btn}
          disabled={!people.length || !(amount > 0)}
          onClick={() => {
            setExpenses((prev) => [...prev, { id: uid(), label: what.trim() || "Expense", amount, paidBy: payer, among: people }]);
            setWhat("");
            setAmount(0);
          }}
        >
          Add expense
        </button>
      </div>
      {expenses.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {expenses.map((e) => (
            <div key={e.id} className="flex items-center gap-2 rounded-xl bg-black/25 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{e.label} — {e.paidBy} paid {money(e.amount)} · split {e.among.length} ways</span>
              <button className="text-red-300" onClick={() => setExpenses((prev) => prev.filter((x) => x.id !== e.id))} aria-label={`Remove ${e.label}`}>Remove</button>
            </div>
          ))}
        </div>
      )}
      {balances.length > 0 && (
        <StatRow stats={balances.map((b) => [b.person, b.net === 0 ? "settled" : b.net > 0 ? `+${money(b.net)}` : `−${money(-b.net)}`])} />
      )}
      {transfers.length > 0 && (
        <div className="mt-3 rounded-xl bg-black/25 px-3 py-2.5 text-sm">
          <div className="mb-1 font-bold">Settle up</div>
          {transfers.map((t, i) => (
            <div key={i}>{t.from} pays {t.to} <b>{money(t.amount)}</b></div>
          ))}
        </div>
      )}
      {expenses.length > 0 && <button className={`${ghost} mt-3`} onClick={() => setExpenses([])}>Clear all expenses</button>}
    </Tool>
  );
}

/* ── Freelance Rate Calculator ──────────────────────────────────────── */

export function FreelanceRateTool() {
  const [target, setTarget] = useStored("power.rate.target", 60000);
  const [tax, setTax] = useStored("power.rate.tax", 25);
  const [costs, setCosts] = useStored("power.rate.costs", 100);
  const [weeksOff, setWeeksOff] = useStored("power.rate.weeksOff", 4);
  const [hours, setHours] = useStored("power.rate.hours", 6);
  const [days, setDays] = useStored("power.rate.days", 5);
  const r = freelanceRate({ targetYearly: target, taxPercent: tax, monthlyCosts: costs, weeksOff, billableHoursPerDay: hours, workDaysPerWeek: days });
  const num = (title: string, value: number, set: (n: number) => void, suffix?: string) => (
    <label className="block">
      <span className={label}>{title}{suffix ? ` (${suffix})` : ""}</span>
      <input type="number" min={0} value={Number.isFinite(value) ? value : ""} onChange={(e) => set(Number(e.target.value))} className="w-full rounded-xl bg-black/25 px-3 py-2.5" />
    </label>
  );
  return (
    <Tool id="ratecalc" emoji="💶" title="Freelance Rate Calculator" blurb="Start from the take-home pay you want — get the hourly rate that survives tax, costs, holidays and unbillable hours.">
      <div className="grid gap-3 sm:grid-cols-3">
        {num("Target take-home / year", target, setTarget, "€")}
        {num("Tax + contributions", tax, setTax, "%")}
        {num("Monthly costs", costs, setCosts, "€")}
        {num("Weeks off / year", weeksOff, setWeeksOff)}
        {num("Billable hours / day", hours, setHours)}
        {num("Work days / week", days, setDays)}
      </div>
      <StatRow stats={[["Charge per hour", money(r.hourly)], ["Per day", money(r.daily)], ["Per week", money(r.weekly)], ["Gross needed / year", money(r.grossNeeded)], ["Billable hours / year", String(r.billableHours)]]} />
    </Tool>
  );
}

/* ── Subscription Tracker ───────────────────────────────────────────── */

export function SubscriptionTrackerTool() {
  const [subs, setSubs] = useStored<Subscription[]>("power.subs.list", []);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState(0);
  const [cycle, setCycle] = useState<Subscription["cycle"]>("monthly");
  const [next, setNext] = useState(() => new Date().toISOString().slice(0, 10));
  const totals = subTotals(subs);
  const today = new Date().toISOString().slice(0, 10);
  const sorted = [...subs].sort((a, b) => a.nextCharge.localeCompare(b.nextCharge));

  return (
    <Tool id="subs" emoji="🔁" title="Subscription Tracker" blurb="Every recurring payment in one place — what it really costs per month and year, and what's about to charge. On this device only.">
      <div className="grid gap-2 sm:grid-cols-[1fr_110px_130px_150px_auto]">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (Spotify, DAW…)" className={field} />
        <input type="number" min={0} step="0.01" value={amount || ""} onChange={(e) => setAmount(Number(e.target.value))} placeholder="€" className={field} aria-label="Amount" />
        <select value={cycle} onChange={(e) => setCycle(e.target.value as Subscription["cycle"])} className={field} aria-label="Billing cycle">
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
          <option value="yearly">Yearly</option>
        </select>
        <input type="date" value={next} onChange={(e) => setNext(e.target.value)} className={field} aria-label="Next charge date" />
        <button
          className={btn}
          disabled={!name.trim() || !(amount > 0)}
          onClick={() => {
            setSubs((prev) => parseSubscriptions(JSON.stringify([...prev, { id: uid(), name: name.trim(), amount, cycle, nextCharge: next }])));
            setName("");
            setAmount(0);
          }}
        >
          Add
        </button>
      </div>
      {sorted.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {sorted.map((s) => {
            const days = daysUntilCharge(s.nextCharge, today);
            return (
              <div key={s.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-black/25 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  <b>{s.name}</b> — {money(s.amount)}/{s.cycle === "weekly" ? "wk" : s.cycle === "monthly" ? "mo" : "yr"} · {money(subMonthlyCost(s))}/mo
                </span>
                <span className={days < 0 ? "font-bold text-red-300" : days <= 3 ? "font-bold text-amber-300" : "text-sub"}>
                  {days < 0 ? `charged ${-days}d ago?` : days === 0 ? "charges today" : `in ${days}d`} · {s.nextCharge}
                </span>
                <button className={ghost} onClick={() => setSubs((prev) => prev.map((x) => (x.id === s.id ? { ...x, nextCharge: advanceCharge(x.nextCharge, x.cycle) } : x)))}>Paid ✓</button>
                <button className="text-red-300" onClick={() => setSubs((prev) => prev.filter((x) => x.id !== s.id))} aria-label={`Remove ${s.name}`}>Remove</button>
              </div>
            );
          })}
        </div>
      )}
      <StatRow stats={[["Subscriptions", String(totals.count)], ["Per month", money(totals.monthly)], ["Per year", money(totals.yearly)]]} />
      <Row>
        <p className="text-xs text-sub">Tip: hit “Paid ✓” when a charge lands — the next date rolls forward a full cycle.</p>
      </Row>
    </Tool>
  );
}
