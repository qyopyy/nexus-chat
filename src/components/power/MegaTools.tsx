"use client";

/**
 * MegaTools — the 1.93.0 deep-pass Power Desk additions. Pure math
 * lives in src/lib/mega193.ts (unit-tested); these are the shells.
 * Everything is computed on-device, nothing leaves the browser.
 */

import { useEffect, useMemo, useState } from "react";
import { useStored } from "@/components/apps/pro/kit";
import { ExportBox, Row, StatRow, Tool, btn, field, ghost, label } from "./ui";
import {
  savingsPlan, makeTeams, teamStrength, type TeamPlayer,
  numberToWords, toRoman, fromRoman, percentOf, whatPercent, percentChange,
  convertBase, textToBinary, binaryToText,
  daysBetween, addDays, businessDaysBetween, ageBreakdown, parseDuration, formatDuration,
  rankUnitPrices, type UnitPriceItem,
  aspectRatio, scaleToWidth, scaleToHeight, ASPECT_PRESETS,
  meetingCost, applyDiscounts, discountPercent, vatFromNet, vatFromGross, VAT_RATES,
} from "@/lib/mega193";

const money = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

/* ── Savings Goal Planner (money) ───────────────────────────────────── */

export function SavingsGoalTool() {
  const [target, setTarget] = useStored("power.savings.target", 5000);
  const [monthly, setMonthly] = useStored("power.savings.monthly", 250);
  const [rate, setRate] = useStored("power.savings.rate", 4);
  const [start, setStart] = useStored("power.savings.start", 0);
  const plan = useMemo(() => savingsPlan({ target, monthly, annualRatePct: rate, startBalance: start }), [target, monthly, rate, start]);
  const eta = useMemo(() => {
    if (!plan.reached) return "—";
    const d = new Date();
    d.setMonth(d.getMonth() + plan.months);
    return d.toLocaleDateString("en-GB", { month: "short", year: "numeric" });
  }, [plan]);
  return (
    <Tool id="savings" emoji="🎯" title="Savings Goal Planner" blurb="Pick a goal and a monthly amount — see the month you land it, what you actually put in, and what interest added. On this device only.">
      <div className="grid gap-2 sm:grid-cols-4">
        <label className="block"><span className={label}>Goal amount</span><input type="number" min={0} value={target || ""} onChange={(e) => setTarget(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Per month</span><input type="number" min={0} value={monthly || ""} onChange={(e) => setMonthly(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Yearly interest %</span><input type="number" min={0} step="0.1" value={rate || ""} onChange={(e) => setRate(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Already saved</span><input type="number" min={0} value={start || ""} onChange={(e) => setStart(Number(e.target.value))} className={field} /></label>
      </div>
      {plan.reached ? (
        <StatRow stats={[["Months", plan.months], ["You reach it", eta], ["You put in", money(plan.totalDeposited)], ["Interest adds", money(plan.interestEarned)]]} />
      ) : (
        <p className="mt-3 rounded-xl bg-black/25 px-3 py-2.5 text-sm text-sub">At this rate the goal never lands — raise the monthly amount or add a starting balance.</p>
      )}
    </Tool>
  );
}

/* ── Team Picker (social) ───────────────────────────────────────────── */

export function TeamPickerTool() {
  const [roster, setRoster] = useStored("power.teams.roster", "Ana 8\nBo 6\nCy 9\nDi 5\nEd 7\nFi 4");
  const [count, setCount] = useState(2);
  const [seed, setSeed] = useState(1);
  const players: TeamPlayer[] = useMemo(
    () =>
      roster
        .split("\n")
        .map((line) => {
          const m = /^(.*?)[\s:]+(\d+(?:\.\d+)?)\s*$/.exec(line.trim());
          return m ? { name: m[1]!.trim(), skill: Number(m[2]) } : line.trim() ? { name: line.trim(), skill: 5 } : null;
        })
        .filter((p): p is TeamPlayer => !!p && !!p.name)
        .slice(0, 40),
    [roster],
  );
  const teams = useMemo(() => makeTeams(players, count, seed), [players, count, seed]);
  const text = teams.map((t, i) => `Team ${i + 1} (strength ${teamStrength(t)}): ${t.map((p) => p.name).join(", ")}`).join("\n");
  return (
    <Tool id="teampicker" emoji="🧢" title="Team Picker" blurb="Balanced teams by snake draft: strongest players spread evenly, ties shuffled. One player per line, name then skill (e.g. “Ana 8”) — no skill means 5.">
      <label className="block">
        <span className={label}>Players</span>
        <textarea value={roster} onChange={(e) => setRoster(e.target.value)} rows={6} className={field} />
      </label>
      <Row>
        <label className="flex items-center gap-2 text-sm text-sub">Teams
          <input type="number" min={2} max={8} value={count} onChange={(e) => setCount(Math.max(2, Math.min(8, Number(e.target.value) || 2)))} className={`${field} w-20`} />
        </label>
        <button type="button" className={btn} onClick={() => setSeed((s) => s + 1)}>🎲 Re-draw</button>
        <span className="text-sm text-sub">{players.length} players</span>
      </Row>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {teams.map((t, i) => (
          <div key={i} className="rounded-xl bg-black/25 px-3 py-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-sub">Team {i + 1} · strength {teamStrength(t)}</div>
            <div className="mt-1 text-sm font-semibold">{t.map((p) => `${p.name} (${p.skill})`).join(" · ") || "—"}</div>
          </div>
        ))}
      </div>
      {players.length >= 2 && <ExportBox title="Teams" text={text} />}
    </Tool>
  );
}

/* ── Number Lab (life) ──────────────────────────────────────────────── */

export function NumberLabTool() {
  const [n, setN] = useState("2026");
  const [romanIn, setRomanIn] = useState("MMXXVI");
  const [mode, setMode] = useState<"of" | "what" | "change">("of");
  const [a, setA] = useState("20");
  const [b, setB] = useState("250");
  const num = Number(n);
  const words = Number.isFinite(num) && n.trim() ? numberToWords(num) : "";
  const roman = Number.isFinite(num) ? toRoman(Math.floor(num)) : "";
  const fromR = fromRoman(romanIn);
  const pctResult = mode === "of" ? percentOf(Number(a) || 0, Number(b) || 0) : mode === "what" ? whatPercent(Number(a) || 0, Number(b) || 0) : percentChange(Number(a) || 0, Number(b) || 0);
  return (
    <Tool id="numberlab" emoji="🔢" title="Number Lab" blurb="Numbers in words, Roman numerals both ways, and the three percent questions people actually mix up.">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block"><span className={label}>Number</span><input value={n} onChange={(e) => setN(e.target.value)} inputMode="numeric" className={field} placeholder="2026" /></label>
        <div className="rounded-xl bg-black/25 px-3 py-2.5 text-sm">
          <div>In words: <b>{words || "—"}</b></div>
          <div className="mt-1">Roman: <b>{roman || "— (1–3999)"}</b></div>
        </div>
        <label className="block"><span className={label}>Roman → number</span><input value={romanIn} onChange={(e) => setRomanIn(e.target.value)} className={field} placeholder="MMXXVI" /></label>
        <div className="rounded-xl bg-black/25 px-3 py-2.5 text-sm">Equals: <b>{fromR ?? "— (not a valid numeral)"}</b></div>
      </div>
      <div className="mt-3">
        <span className={label}>Percent</span>
        <Row>
          <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} className={field} aria-label="Percent mode">
            <option value="of">What is A% of B?</option>
            <option value="what">A is what % of B?</option>
            <option value="change">Change from A to B</option>
          </select>
          <input value={a} onChange={(e) => setA(e.target.value)} inputMode="decimal" className={`${field} w-28`} aria-label="A" />
          <input value={b} onChange={(e) => setB(e.target.value)} inputMode="decimal" className={`${field} w-28`} aria-label="B" />
          <span className="text-lg font-bold tabular-nums">= {Math.round(pctResult * 100) / 100}{mode === "of" ? "" : "%"}</span>
        </Row>
      </div>
    </Tool>
  );
}

/* ── Base Lab (life) ────────────────────────────────────────────────── */

export function BaseLabTool() {
  const [value, setValue] = useState("FF");
  const [from, setFrom] = useState(16);
  const [text, setText] = useState("Nexus");
  const [binIn, setBinIn] = useState("");
  const bases = [2, 8, 10, 16];
  const binFromText = textToBinary(text);
  const decoded = binIn.trim() ? binaryToText(binIn) : null;
  return (
    <Tool id="baselab" emoji="💾" title="Base Lab" blurb="Binary, octal, decimal and hex conversions, plus text ↔ binary for the curious.">
      <Row>
        <input value={value} onChange={(e) => setValue(e.target.value)} className={`${field} w-44`} aria-label="Value" />
        <span className="text-sm text-sub">in base</span>
        <select value={from} onChange={(e) => setFrom(Number(e.target.value))} className={field} aria-label="From base">
          {bases.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </Row>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {bases.map((to) => (
          <div key={to} className="rounded-xl bg-black/25 px-3 py-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-sub">Base {to}</div>
            <div className="mt-0.5 break-all font-mono text-sm font-bold">{convertBase(value, from, to) ?? "—"}</div>
          </div>
        ))}
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <label className="block"><span className={label}>Text → binary</span><input value={text} onChange={(e) => setText(e.target.value)} className={field} /></label>
        <div className="rounded-xl bg-black/25 px-3 py-2.5 font-mono text-xs break-all">{binFromText || "—"}</div>
        <label className="block"><span className={label}>Binary → text</span><input value={binIn} onChange={(e) => setBinIn(e.target.value)} className={field} placeholder="01001110 01100101…" /></label>
        <div className="rounded-xl bg-black/25 px-3 py-2.5 text-sm">{binIn.trim() ? (decoded ?? "— (invalid binary)") : "—"}</div>
      </div>
    </Tool>
  );
}

/* ── Time & Date Calculator (life) ──────────────────────────────────── */

export function TimeDateTool() {
  const today = new Date().toISOString().slice(0, 10);
  const [a, setA] = useState("2026-12-20");
  const [b, setB] = useState(today);
  const [shiftDays, setShiftDays] = useState(30);
  const [birth, setBirth] = useState("2000-01-01");
  const [dur, setDur] = useState("2h 15m");
  const days = daysBetween(a, b);
  const biz = businessDaysBetween(a, b);
  const age = ageBreakdown(birth, today);
  const mins = parseDuration(dur);
  return (
    <Tool id="timedate" emoji="📅" title="Time & Date Calculator" blurb="Days between dates, business days, add days, exact age, and duration maths (try “1:30”, “90”, “2h 15m”).">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block"><span className={label}>From</span><input type="date" value={a} onChange={(e) => setA(e.target.value)} className={field} /></label>
        <label className="block"><span className={label}>To</span><input type="date" value={b} onChange={(e) => setB(e.target.value)} className={field} /></label>
      </div>
      <StatRow stats={[["Days apart", days ?? "—"], ["Business days", biz ?? "—"], [`+ ${shiftDays} days lands`, addDays(a, shiftDays) ?? "—"], ["Age (from below)", age ? `${age.years}y ${age.months}m ${age.days}d` : "—"]]} />
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <label className="block"><span className={label}>Add days</span><input type="number" value={shiftDays || ""} onChange={(e) => setShiftDays(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Birthday</span><input type="date" value={birth} onChange={(e) => setBirth(e.target.value)} className={field} /></label>
        <label className="block"><span className={label}>Duration</span><input value={dur} onChange={(e) => setDur(e.target.value)} className={field} placeholder="2h 15m" /></label>
      </div>
      <p className="mt-2 text-sm text-sub">{dur || "…"} = <b className="text-txt">{mins != null ? `${mins} minutes (${formatDuration(mins)})` : "— (unreadable)"}</b>{age ? <> · that birthday is {age.totalDays.toLocaleString()} days old</> : null}</p>
    </Tool>
  );
}

/* ── Unit-Price Compare (money) ─────────────────────────────────────── */

export function UnitPriceTool() {
  const [items, setItems] = useStored<UnitPriceItem[]>("power.unitprice.items", [
    { name: "Store brand 500 g", price: 499, qty: 500, unit: "g" },
    { name: "Big pack 1 kg", price: 899, qty: 1, unit: "kg" },
  ]);
  const [name, setName] = useState("");
  const [price, setPrice] = useState(0);
  const [qty, setQty] = useState(0);
  const [unit, setUnit] = useState("g");
  const rows = useMemo(() => rankUnitPrices(items), [items]);
  return (
    <Tool id="unitprice" emoji="🛒" title="Unit-Price Compare" blurb="Which pack is actually cheaper? Prices per 100 g / 100 ml / piece, ranked — the big pack loses more often than you'd think.">
      <div className="space-y-1.5">
        {rows.map((r, i) => (
          <div key={i} className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm ${r.best ? "bg-emerald-400/15 ring-1 ring-emerald-300/40" : "bg-black/25"}`}>
            <span className="min-w-0 flex-1 truncate font-semibold">{r.best ? "🏆 " : ""}{r.item.name} <span className="font-normal text-sub">· {r.item.price} for {r.item.qty} {r.item.unit}</span></span>
            <span className="tabular-nums font-bold">{r.per100 != null ? `${money(r.per100)} / 100` : "—"}</span>
            {r.vsWorstPct != null && r.vsWorstPct < 0 && <span className="text-xs font-semibold text-emerald-300">{r.vsWorstPct}% vs priciest</span>}
            <button type="button" className={ghost} onClick={() => setItems((prev) => prev.filter((x) => x !== r.item))} aria-label={`Remove ${r.item.name}`}>✕</button>
          </div>
        ))}
        {!rows.length && <p className="text-sm text-sub">Add two offers below to compare them.</p>}
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_100px_100px_90px_auto]">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (Big pack)" className={field} />
        <input type="number" min={0} step="0.01" value={price || ""} onChange={(e) => setPrice(Number(e.target.value))} placeholder="Price" className={field} aria-label="Price" />
        <input type="number" min={0} step="0.01" value={qty || ""} onChange={(e) => setQty(Number(e.target.value))} placeholder="Qty" className={field} aria-label="Quantity" />
        <select value={unit} onChange={(e) => setUnit(e.target.value)} className={field} aria-label="Unit">
          {["g", "kg", "ml", "l", "pc"].map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
        <button type="button" className={btn} disabled={!(price > 0) || !(qty > 0)} onClick={() => { setItems((prev) => [...prev, { name: name.trim() || `Offer ${prev.length + 1}`, price, qty, unit }]); setName(""); setPrice(0); setQty(0); }}>Add</button>
      </div>
      <p className="mt-2 text-xs text-sub">Comparing only works within one unit family (weight with weight, volume with volume).</p>
    </Tool>
  );
}

/* ── Aspect Ratio Studio (create) ───────────────────────────────────── */

export function AspectTool() {
  const [w, setW] = useState(1920);
  const [h, setH] = useState(1080);
  const [targetW, setTargetW] = useState(1280);
  const ratio = aspectRatio(w, h);
  const byW = scaleToWidth(w, h, targetW);
  const byH = scaleToHeight(w, h, targetW);
  return (
    <Tool id="aspect" emoji="🖼️" title="Aspect Ratio Studio" blurb="Reduce any frame to its ratio and scale it to a target width or height without distorting it — for covers, posts and video exports.">
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="block"><span className={label}>Width px</span><input type="number" min={1} value={w || ""} onChange={(e) => setW(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Height px</span><input type="number" min={1} value={h || ""} onChange={(e) => setH(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Target size px</span><input type="number" min={1} value={targetW || ""} onChange={(e) => setTargetW(Number(e.target.value))} className={field} /></label>
      </div>
      <StatRow stats={[["Ratio", ratio?.label ?? "—"], ["Decimal", ratio?.decimal ?? "—"], [`At width ${targetW}`, byW ? `${byW.w} × ${byW.h}` : "—"], [`At height ${targetW}`, byH ? `${byH.w} × ${byH.h}` : "—"]]} />
      <div className="mt-3 flex flex-wrap gap-2">
        {ASPECT_PRESETS.map((p) => (
          <button key={p.name} type="button" className={ghost} onClick={() => { setW(p.w); setH(p.h); }}>{p.name} · {p.use}</button>
        ))}
      </div>
    </Tool>
  );
}

/* ── Meeting Cost Calculator (money) ────────────────────────────────── */

export function MeetingCostTool() {
  const [people, setPeople] = useStored("power.meeting.people", "Lead 60\nDev 45\nDesigner 40");
  const [minutes, setMinutes] = useState(30);
  const attendees = useMemo(
    () =>
      people
        .split("\n")
        .map((line) => {
          const m = /^(.*?)[\s:]+(\d+(?:\.\d+)?)\s*$/.exec(line.trim());
          return m ? { name: m[1]!.trim(), hourly: Number(m[2]) } : null;
        })
        .filter((x): x is { name: string; hourly: number } => !!x)
        .slice(0, 30),
    [people],
  );
  const cost = useMemo(() => meetingCost(attendees, minutes), [attendees, minutes]);
  const [ticking, setTicking] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  return (
    <Tool id="meetingcost" emoji="💸" title="Meeting Cost Calculator" blurb="What a meeting really costs: one person per line with their hourly rate, then watch the meter run.">
      <label className="block">
        <span className={label}>Attendees (name + hourly rate)</span>
        <textarea value={people} onChange={(e) => setPeople(e.target.value)} rows={4} className={field} />
      </label>
      <Row>
        <label className="flex items-center gap-2 text-sm text-sub">Planned minutes
          <input type="number" min={1} value={minutes || ""} onChange={(e) => setMinutes(Number(e.target.value))} className={`${field} w-24`} />
        </label>
        <button type="button" className={btn} onClick={() => { setTicking((t) => !t); }}>{ticking ? "⏸ Pause meter" : "▶ Start meter"}</button>
        <button type="button" className={ghost} onClick={() => { setElapsed(0); setTicking(false); }}>Reset</button>
      </Row>
      <Meter running={ticking} perMinute={cost.perMinute} elapsed={elapsed} setElapsed={setElapsed} />
      <StatRow stats={[["People", attendees.length], ["Burn / hour", money(cost.perHour)], [`${minutes} min costs`, money(cost.total)], ["Meter so far", money((elapsed / 60) * cost.perMinute)]]} />
    </Tool>
  );
}

function Meter({ running, elapsed, setElapsed }: { running: boolean; perMinute: number; elapsed: number; setElapsed: (f: (s: number) => number) => void }) {
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [running, setElapsed]);
  const mm = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const ss = String(elapsed % 60).padStart(2, "0");
  return <p className="mt-3 text-center font-mono text-2xl font-bold tabular-nums">{mm}:{ss}</p>;
}

/* ── Discount Calculator (money) ────────────────────────────────────── */

export function DiscountTool() {
  const [price, setPrice] = useState(100);
  const [stack, setStack] = useState("10, 20");
  const pcts = useMemo(() => stack.split(/[,\s]+/).map((s) => Number(s)).filter((x) => Number.isFinite(x) && x > 0), [stack]);
  const result = useMemo(() => applyDiscounts(price, pcts), [price, pcts]);
  const [salePrice, setSalePrice] = useState(75);
  return (
    <Tool id="discount" emoji="🏷️" title="Discount Calculator" blurb="Stacked discounts multiply, they don't add — 10% then 20% off is 28% off, not 30%. See the real final price.">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block"><span className={label}>Original price</span><input type="number" min={0} step="0.01" value={price || ""} onChange={(e) => setPrice(Number(e.target.value))} className={field} /></label>
        <label className="block"><span className={label}>Discounts % (stacked, comma separated)</span><input value={stack} onChange={(e) => setStack(e.target.value)} className={field} placeholder="10, 20" /></label>
      </div>
      <StatRow stats={[["Final price", money(result.final)], ["You save", money(result.saved)], ["Real total off", `${result.effectivePct}%`], ["Naive sum would say", `${pcts.reduce((s, x) => s + x, 0)}%`]]} />
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-sub">
        <span>Reverse:</span>
        <input type="number" min={0} step="0.01" value={salePrice || ""} onChange={(e) => setSalePrice(Number(e.target.value))} className={`${field} w-28`} aria-label="Sale price" />
        <span>sale price on {money(price)} is <b className="text-txt">{discountPercent(price, salePrice)}% off</b></span>
      </div>
    </Tool>
  );
}

/* ── VAT Calculator (money) ─────────────────────────────────────────── */

export function VatTool() {
  const [amount, setAmount] = useState(127);
  const [mode, setModeState] = useState<"net" | "gross">("gross");
  const [rateCode, setRateCode] = useState("HU");
  const [custom, setCustom] = useState("");
  const rate = custom.trim() ? Number(custom) || 0 : (VAT_RATES.find((r) => r.code === rateCode)?.rate ?? 27);
  const result = mode === "net" ? { ...vatFromNet(amount, rate), net: amount } : { ...vatFromGross(amount, rate), gross: amount };
  return (
    <Tool id="vat" emoji="🧮" title="VAT Calculator" blurb="Add VAT to a net price or strip it out of a gross one, at common EU rates or your own.">
      <Row>
        <input type="number" min={0} step="0.01" value={amount || ""} onChange={(e) => setAmount(Number(e.target.value))} className={`${field} w-36`} aria-label="Amount" />
        <select value={mode} onChange={(e) => setModeState(e.target.value as "net" | "gross")} className={field} aria-label="Amount is">
          <option value="gross">is gross (VAT inside)</option>
          <option value="net">is net (add VAT)</option>
        </select>
        <select value={rateCode} onChange={(e) => setRateCode(e.target.value)} className={field} aria-label="Country rate">
          {VAT_RATES.map((r) => <option key={r.code} value={r.code}>{r.name} · {r.rate}%</option>)}
        </select>
        <input value={custom} onChange={(e) => setCustom(e.target.value)} inputMode="decimal" placeholder="Custom %" className={`${field} w-28`} aria-label="Custom rate" />
      </Row>
      <StatRow stats={[["Net", money(result.net)], [`VAT ${rate}%`, money(result.vat)], ["Gross", money(result.gross)], ["Mode", mode === "net" ? "net → gross" : "gross → net"]]} />
    </Tool>
  );
}
