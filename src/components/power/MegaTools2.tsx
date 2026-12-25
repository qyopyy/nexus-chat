"use client";

/**
 * MegaTools2 — the 1.95.0 Power Desk additions. Pure math lives in
 * src/lib/mega195.ts (unit-tested); these are the shells. Everything
 * is computed on-device, nothing leaves the browser.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useStored } from "@/components/apps/pro/kit";
import { Row, StatRow, Tool, btn, field, ghost, label } from "./ui";
import {
  ACTIVITY_LEVELS,
  BREATH_PATTERNS,
  bmiBand,
  bmiOf,
  bmrOf,
  breathPhaseAt,
  downloadSeconds,
  fmtDuration,
  fmtTransferTime,
  fuelCost,
  healthyWeightRange,
  lapStats,
  loanPlan,
  screenSpecs,
  tdeeOf,
} from "@/lib/mega195";

const money = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

/* ── Loan & Mortgage Planner (money) ────────────────────────────────── */

export function LoanPlannerTool() {
  const [amount, setAmount] = useStored("power.loan.amount", 250000);
  const [rate, setRate] = useStored("power.loan.rate", 6.5);
  const [years, setYears] = useStored("power.loan.years", 25);
  const plan = useMemo(() => loanPlan(amount, rate, years), [amount, rate, years]);
  return (
    <Tool id="loan" emoji="🏠" title="Loan & Mortgage Planner" blurb="Monthly payment, total interest and the first-year split between interest and principal for any loan. Estimates on this device — not financial advice.">
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="block"><span className={label}>Amount</span><input type="number" min={0} value={amount || ""} onChange={(e) => setAmount(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Yearly rate %</span><input type="number" min={0} step="0.05" value={rate || ""} onChange={(e) => setRate(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Term (years)</span><input type="number" min={1} max={50} value={years || ""} onChange={(e) => setYears(Number(e.target.value))} className={field} /></label>
      </div>
      <StatRow stats={[["Per month", money(plan.monthly)], ["Total paid", money(plan.totalPaid)], ["Total interest", money(plan.totalInterest)], ["Year 1 interest", money(plan.firstYearInterest)], ["Year 1 principal", money(plan.firstYearPrincipal)]]} />
    </Tool>
  );
}

/* ── Fuel Cost Calculator (money) ───────────────────────────────────── */

export function FuelCostTool() {
  const [km, setKm] = useStored("power.fuel.km", 420);
  const [use, setUse] = useStored("power.fuel.use", 7.2);
  const [price, setPrice] = useStored("power.fuel.price", 620);
  const [people, setPeople] = useStored("power.fuel.people", 2);
  const r = useMemo(() => fuelCost(km, use, price, people), [km, use, price, people]);
  return (
    <Tool id="fuel" emoji="⛽" title="Fuel Cost Calculator" blurb="What a trip actually costs in fuel — and the fair split per passenger. Price is per litre, in whatever currency you type.">
      <div className="grid gap-2 sm:grid-cols-4">
        <label className="block"><span className={label}>Distance (km)</span><input type="number" min={0} value={km || ""} onChange={(e) => setKm(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Use (L/100 km)</span><input type="number" min={0} step="0.1" value={use || ""} onChange={(e) => setUse(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Price / litre</span><input type="number" min={0} value={price || ""} onChange={(e) => setPrice(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>People splitting</span><input type="number" min={1} value={people || ""} onChange={(e) => setPeople(Number(e.target.value))} className={field} /></label>
      </div>
      <StatRow stats={[["Fuel used", `${r.litres.toFixed(1)} L`], ["Trip cost", money(r.total)], ["Per person", money(r.perPerson)]]} />
    </Tool>
  );
}

/* ── BMI & TDEE Coach (life) ────────────────────────────────────────── */

export function BmiTdeeTool() {
  const [kg, setKg] = useStored("power.bmi.kg", 78);
  const [cm, setCm] = useStored("power.bmi.cm", 180);
  const [age, setAge] = useStored("power.bmi.age", 30);
  const [sex, setSex] = useStored<"m" | "f">("power.bmi.sex", "m");
  const [act, setAct] = useStored("power.bmi.act", 1.55);
  const bmi = bmiOf(kg, cm);
  const range = healthyWeightRange(cm);
  const bmr = bmrOf(kg, cm, age, sex);
  const tdee = tdeeOf(bmr, act);
  return (
    <Tool id="bmi" emoji="💪" title="BMI & TDEE Coach" blurb="Body-mass index, the healthy weight range for your height, and your daily calorie burn (Mifflin–St Jeor). General information, not medical advice.">
      <div className="grid gap-2 sm:grid-cols-5">
        <label className="block"><span className={label}>Weight (kg)</span><input type="number" min={0} value={kg || ""} onChange={(e) => setKg(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Height (cm)</span><input type="number" min={0} value={cm || ""} onChange={(e) => setCm(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Age</span><input type="number" min={0} value={age || ""} onChange={(e) => setAge(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Sex</span>
          <select value={sex} onChange={(e) => setSex(e.target.value as "m" | "f")} className={field}>
            <option value="m">Male</option>
            <option value="f">Female</option>
          </select>
        </label>
        <label className="block"><span className={label}>Activity</span>
          <select value={act} onChange={(e) => setAct(Number(e.target.value))} className={field}>
            {ACTIVITY_LEVELS.map((a) => (
              <option key={a.id} value={a.factor}>{a.name}</option>
            ))}
          </select>
        </label>
      </div>
      <StatRow stats={[["BMI", `${bmi.toFixed(1)} · ${bmiBand(bmi)}`], ["Healthy range", `${range.min.toFixed(0)}–${range.max.toFixed(0)} kg`], ["BMR", `${Math.round(bmr)} kcal`], ["TDEE", `${Math.round(tdee)} kcal/day`], ["Mild deficit", `${Math.round(tdee - 300)} kcal`]]} />
    </Tool>
  );
}

/* ── Download Time Calculator (life) ────────────────────────────────── */

export function DownloadTimeTool() {
  const [size, setSize] = useStored("power.dl.size", 4200);
  const [speed, setSpeed] = useStored("power.dl.speed", 120);
  const sec = downloadSeconds(size, speed);
  return (
    <Tool id="dltime" emoji="⬇️" title="Download Time Calculator" blurb="How long a file really takes on your connection — size in MB, speed in megabits per second (what speed tests report).">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block"><span className={label}>File size (MB)</span><input type="number" min={0} value={size || ""} onChange={(e) => setSize(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Speed (Mbps)</span><input type="number" min={0} value={speed || ""} onChange={(e) => setSpeed(Number(e.target.value))} className={field} /></label>
      </div>
      <StatRow stats={[["Estimated time", fmtTransferTime(sec)], ["At half speed", fmtTransferTime(sec * 2)], ["Data rate", `${(speed / 8).toFixed(1)} MB/s`]]} />
    </Tool>
  );
}

/* ── Screen & PPI Studio (life) ─────────────────────────────────────── */

export function ScreenPpiTool() {
  const [diag, setDiag] = useStored("power.screen.diag", 27);
  const [w, setW] = useStored("power.screen.w", 2560);
  const [h, setH] = useStored("power.screen.h", 1440);
  const s = screenSpecs(diag, w, h);
  return (
    <Tool id="screenppi" emoji="🖥️" title="Screen & PPI Studio" blurb="Pixel density and the real physical size of any display from its diagonal and resolution.">
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="block"><span className={label}>Diagonal (inches)</span><input type="number" min={0} step="0.1" value={diag || ""} onChange={(e) => setDiag(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Width (px)</span><input type="number" min={0} value={w || ""} onChange={(e) => setW(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Height (px)</span><input type="number" min={0} value={h || ""} onChange={(e) => setH(Number(e.target.value))} className={field} /></label>
      </div>
      <StatRow stats={[["Density", `${s.ppi.toFixed(0)} PPI`], ["Physical width", `${s.widthCm.toFixed(1)} cm`], ["Physical height", `${s.heightCm.toFixed(1)} cm`]]} />
    </Tool>
  );
}

/* ── Stopwatch & Laps (life) ────────────────────────────────────────── */

export function StopwatchTool() {
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [laps, setLaps] = useState<number[]>([]);
  const startRef = useRef(0);
  const baseRef = useRef(0);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setElapsed(baseRef.current + (Date.now() - startRef.current)), 31);
    return () => clearInterval(t);
  }, [running]);

  const stats = useMemo(() => lapStats(laps), [laps]);
  const toggle = () => {
    if (running) {
      baseRef.current = elapsed;
      setRunning(false);
    } else {
      startRef.current = Date.now();
      setRunning(true);
    }
  };
  const resetAll = () => {
    setRunning(false);
    baseRef.current = 0;
    setElapsed(0);
    setLaps([]);
  };

  return (
    <Tool id="stopwatch" emoji="⏱️" title="Stopwatch & Laps" blurb="A precise stopwatch with lap splits — fastest, slowest and average lap at a glance.">
      <div className="text-center font-mono text-4xl font-black tabular-nums" aria-live="off">{fmtDuration(elapsed)}</div>
      <Row>
        <button type="button" className={btn} onClick={toggle}>{running ? "Pause" : elapsed > 0 ? "Resume" : "Start"}</button>
        <button type="button" className={ghost} disabled={!running && elapsed === 0} onClick={() => running && setLaps((l) => [...l, elapsed])}>Lap</button>
        <button type="button" className={ghost} disabled={elapsed === 0} onClick={resetAll}>Reset</button>
      </Row>
      {laps.length > 0 && (
        <>
          <StatRow stats={[["Laps", laps.length], ["Fastest", fmtDuration(stats.fastest)], ["Slowest", fmtDuration(stats.slowest)], ["Average", fmtDuration(stats.average)]]} />
          <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto text-sm">
            {stats.splits.map((s, i) => (
              <li key={i} className="flex justify-between rounded-lg bg-black/25 px-3 py-1.5">
                <span className="text-sub">Lap {i + 1}</span>
                <span className="font-mono font-bold">{fmtDuration(s)}</span>
              </li>
            )).reverse()}
          </ul>
        </>
      )}
    </Tool>
  );
}

/* ── Breathing Coach (life) ─────────────────────────────────────────── */

export function BreathingTool() {
  const [patternId, setPatternId] = useStored("power.breath.pattern", "box");
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const startRef = useRef(0);
  const pattern = BREATH_PATTERNS.find((p) => p.id === patternId) ?? BREATH_PATTERNS[0]!;

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setElapsed((Date.now() - startRef.current) / 1000), 100);
    return () => clearInterval(t);
  }, [running]);

  const phase = breathPhaseAt(pattern, elapsed);
  const phaseLen = pattern.phases[phase.index]!.secs;
  const grow = phase.label === "Breathe in" ? 0.55 + 0.45 * (phase.phaseElapsed / phaseLen) : phase.label === "Breathe out" ? 1 - 0.45 * (phase.phaseElapsed / phaseLen) : 1;

  return (
    <Tool id="breathing" emoji="🌬️" title="Breathing Coach" blurb="Guided breathing patterns with a pacer circle — box breathing for focus, 4·7·8 to wind down.">
      <div className="mb-3 flex flex-wrap gap-2">
        {BREATH_PATTERNS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => { setPatternId(p.id); setRunning(false); setElapsed(0); }}
            className={`rounded-full px-3 py-1.5 text-sm font-semibold ${p.id === pattern.id ? "bg-accent text-white" : "bg-black/25 text-sub"}`}
            aria-pressed={p.id === pattern.id}
          >
            {p.name}
          </button>
        ))}
      </div>
      <p className="text-sm text-sub">{pattern.blurb}</p>
      <div className="flex flex-col items-center py-4">
        <div
          className="grid size-36 place-items-center rounded-full bg-accent/25 text-center transition-transform duration-100"
          style={{ transform: `scale(${running ? grow : 0.7})` }}
          aria-hidden
        >
          <span className="px-3 text-sm font-bold">{running ? phase.label : "Ready"}</span>
        </div>
        <p className="mt-3 text-xs text-sub">{running ? `Cycle ${phase.cycle + 1} · ${Math.floor(elapsed)}s in` : "Press start and follow the circle."}</p>
      </div>
      <Row>
        <button
          type="button"
          className={btn}
          onClick={() => {
            if (running) setRunning(false);
            else {
              startRef.current = Date.now() - elapsed * 1000;
              setRunning(true);
            }
          }}
        >
          {running ? "Pause" : elapsed > 0 ? "Resume" : "Start"}
        </button>
        <button type="button" className={ghost} disabled={elapsed === 0} onClick={() => { setRunning(false); setElapsed(0); }}>Reset</button>
      </Row>
    </Tool>
  );
}
