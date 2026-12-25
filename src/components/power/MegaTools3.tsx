"use client";

/**
 * MegaTools3 — the 1.98.0 Power Desk additions: Paycheck Lab and
 * Energy Cost Lab. Pure math lives in src/lib/nightly198.ts
 * (unit-tested); these are the shells. Everything is computed
 * on-device, nothing leaves the browser.
 */

import { useMemo, useState } from "react";
import { useStored } from "@/components/apps/pro/kit";
import { StatRow, Tool, field, ghost, label } from "./ui";
import { ENERGY_PRESETS, energyCost, paycheckCalc } from "@/lib/nightly198";

const money = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

/* ── Paycheck Lab (money) ───────────────────────────────────────────── */

export function PaycheckLabTool() {
  const [hourly, setHourly] = useStored("power.paycheck.hourly", 15);
  const [hours, setHours] = useStored("power.paycheck.hours", 40);
  const [otHours, setOtHours] = useStored("power.paycheck.ot", 0);
  const [weeks, setWeeks] = useStored("power.paycheck.weeks", 52);
  const [tax, setTax] = useStored("power.paycheck.tax", 20);
  const [target, setTarget] = useState(60000);
  const r = useMemo(
    () => paycheckCalc({ hourly, hoursPerWeek: hours, overtimeHoursPerWeek: otHours, overtimeMultiplier: 1.5, weeksPerYear: weeks, taxPct: tax }),
    [hourly, hours, otHours, weeks, tax],
  );
  return (
    <Tool id="paycheck" emoji="💼" title="Paycheck Lab" blurb="Hourly ↔ salary, honestly: overtime at time-and-a-half, unpaid weeks, and a flat tax estimate. Flip it around to see the hourly rate a target salary needs. Estimates on this device — not financial advice.">
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="block"><span className={label}>Hourly rate</span><input type="number" min={0} step="0.25" value={hourly || ""} onChange={(e) => setHourly(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Hours / week</span><input type="number" min={0} max={112} value={hours || ""} onChange={(e) => setHours(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Overtime hrs / week</span><input type="number" min={0} max={112} value={otHours || ""} onChange={(e) => setOtHours(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Weeks worked / year</span><input type="number" min={1} max={52} value={weeks || ""} onChange={(e) => setWeeks(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Tax estimate %</span><input type="number" min={0} max={60} value={tax || ""} onChange={(e) => setTax(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Target annual salary</span><input type="number" min={0} step="1000" value={target || ""} onChange={(e) => setTarget(Number(e.target.value))} className={field} /></label>
      </div>
      <StatRow
        stats={[
          ["Per week (gross)", money(r.weeklyGross)],
          ["Per month (gross)", money(r.monthlyGross)],
          ["Per year (gross)", money(r.annualGross)],
          ["Per year (after tax)", money(r.annualNet)],
          ["Per month (after tax)", money(r.monthlyNet)],
          ["Effective hourly", money(r.effectiveHourly)],
          ["Hourly needed for target", money(r.hourlyForAnnual(target))],
        ]}
      />
    </Tool>
  );
}

/* ── Energy Cost Lab (life) ─────────────────────────────────────────── */

export function EnergyCostTool() {
  const [watts, setWatts] = useStored("power.energy.watts", 450);
  const [hours, setHours] = useStored("power.energy.hours", 6);
  const [days, setDays] = useStored("power.energy.days", 30);
  const [price, setPrice] = useStored("power.energy.price", 0.3);
  const [watts2, setWatts2] = useStored("power.energy.watts2", 65);
  const a = useMemo(() => energyCost({ watts, hoursPerDay: hours, daysPerMonth: days, pricePerKwh: price }), [watts, hours, days, price]);
  const b = useMemo(() => energyCost({ watts: watts2, hoursPerDay: hours, daysPerMonth: days, pricePerKwh: price }), [watts2, hours, days, price]);
  return (
    <Tool id="energy" emoji="🔌" title="Energy Cost Lab" blurb="What a device really costs to run — watts in, money out, with a second slot to compare. The gaming PC vs the laptop is usually a shock.">
      <div className="flex flex-wrap gap-1.5">
        {ENERGY_PRESETS.map((p) => (
          <button key={p.name} className={ghost} onClick={() => setWatts(p.watts)}>
            {p.name} · {p.watts}W
          </button>
        ))}
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-4">
        <label className="block"><span className={label}>Device A (watts)</span><input type="number" min={0} value={watts || ""} onChange={(e) => setWatts(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Compare B (watts)</span><input type="number" min={0} value={watts2 || ""} onChange={(e) => setWatts2(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Hours / day</span><input type="number" min={0} max={24} step="0.5" value={hours || ""} onChange={(e) => setHours(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Price / kWh</span><input type="number" min={0} step="0.01" value={price || ""} onChange={(e) => setPrice(Number(e.target.value))} className={field} /></label>
      </div>
      <StatRow
        stats={[
          ["A: kWh / month", a.kwhPerMonth.toFixed(1)],
          ["A: cost / month", money(a.costPerMonth)],
          ["A: cost / year", money(a.costPerYear)],
          ["B: cost / year", money(b.costPerYear)],
          ["A − B per year", money(a.costPerYear - b.costPerYear)],
        ]}
      />
      <label className="mt-1 block"><span className={label}>Days / month</span><input type="number" min={0} max={31} value={days || ""} onChange={(e) => setDays(Number(e.target.value))} className={field} /></label>
    </Tool>
  );
}
