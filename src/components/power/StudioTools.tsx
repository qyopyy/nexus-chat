"use client";

import { useEffect, useRef, useState } from "react";
import { useStored, uid } from "@/components/apps/pro/kit";
import {
  BUDGET_CATEGORIES, FOCUS_PRESETS, NOTE_NAMES, addDays, bpmFromTaps, budgetStats, budgetText,
  delayText, delayTimes, fmtMoney, focusStats, formatClock, habitStats, habitsSummary,
  buildInvoicePdf, invoiceCalc, invoiceText, keyInfo, keyText, lastNDays, nextTaps, remainingSeconds,
  rolloutPlan, rolloutStats, rolloutText, todayIso, toggleHabitDay,
  type BudgetEntry, type BudgetKind, type FocusKind, type FocusSession, type Habit,
  type InvoiceInput, type KeyMode,
} from "@/lib/powerStudio";
import { ExportBox, Row, StatRow, Tool, btn, field, ghost, label } from "./ui";

function NumField({ title, value, onChange, min = 0, step, suffix }: {
  title: string; value: number; onChange: (n: number) => void; min?: number; step?: number; suffix?: string;
}) {
  return (
    <label className="block">
      <span className={label}>{title}{suffix ? ` (${suffix})` : ""}</span>
      <input type="number" min={min} step={step} value={Number.isFinite(value) ? value : ""}
        onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))}
        className="w-full rounded-xl bg-black/25 px-3 py-2.5" />
    </label>
  );
}

// ── 1. Budget planner ────────────────────────────────────────────────────────
export function BudgetTool() {
  const [entries, setEntries] = useStored<BudgetEntry[]>("power.budget.entries", [
    { id: "b1", name: "Income", amount: 1800, category: "Other", kind: "income" },
    { id: "b2", name: "Rent", amount: 650, category: "Housing", kind: "expense" },
    { id: "b3", name: "Groceries", amount: 320, category: "Food", kind: "expense" },
    { id: "b4", name: "Savings", amount: 300, category: "Savings & investing", kind: "expense" },
  ]);
  const [savings, setSavings] = useStored("power.budget.savings", 3000);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState(0);
  const [category, setCategory] = useState("Food");
  const [kind, setKind] = useState<BudgetKind>("expense");
  const s = budgetStats(entries, savings);
  const add = () => {
    if (!name.trim() || amount <= 0) return;
    setEntries([...entries, { id: uid(), name: name.trim(), amount, category, kind }]);
    setName(""); setAmount(0);
  };
  const ruleRows: [string, number, number, boolean][] = [
    ["Needs ≤ 50%", s.rule.needsPct, 50, s.rule.needsOk],
    ["Wants ≤ 30%", s.rule.wantsPct, 30, s.rule.wantsOk],
    ["Savings ≥ 20%", s.rule.savingsPct, 20, s.rule.savingsOk],
  ];
  return (
    <Tool id="budget" emoji="💶" title="Budget planner" blurb="Monthly income vs spending with category shares, the 50/30/20 rule and how many months your savings would carry you. Saved on this device.">
      <StatRow stats={[
        ["Income", fmtMoney(s.income)],
        ["Spending", fmtMoney(s.expenses)],
        ["Left over", `${fmtMoney(s.net)} · ${s.savingsRatePct}%`],
        ["Runway", s.runwayMonths === null ? "—" : `${s.runwayMonths} mo`],
      ]} />
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {ruleRows.map(([k, v, target, ok]) => (
          <div key={k} className="rounded-xl bg-black/20 px-3 py-2.5 text-sm">
            <div className="flex justify-between"><span className="font-semibold">{k}</span><span>{ok ? "✅" : "⚠️"} {v}%</span></div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/30" role="progressbar" aria-valuenow={Math.min(100, v)} aria-valuemin={0} aria-valuemax={100} aria-label={k}>
              <div className={`h-full rounded-full ${ok ? "bg-emerald-400" : "bg-amber-400"}`} style={{ width: `${Math.min(100, (v / Math.max(target, v)) * 100)}%` }} />
            </div>
          </div>
        ))}
      </div>
      {s.categoryShares.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {s.categoryShares.map((c) => (
            <li key={c.category} className="flex items-center gap-2 text-sm">
              <span className="w-36 shrink-0 truncate">{c.category}</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-black/30"><span className="block h-full rounded-full bg-accent" style={{ width: `${c.pctOfExpenses}%` }} /></span>
              <span className="w-28 shrink-0 text-right tabular-nums text-sub">{fmtMoney(c.total)} · {c.pctOfExpenses}%</span>
            </li>
          ))}
        </ul>
      )}
      <ul className="mt-4 space-y-2">
        {entries.map((e) => (
          <li key={e.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-black/20 px-3 py-2 text-sm">
            <span aria-hidden>{e.kind === "income" ? "🟢" : "🔴"}</span>
            <span className="min-w-28 flex-1 font-medium">{e.name} <span className="text-sub">· {e.kind === "income" ? "income" : e.category}</span></span>
            <input type="number" min={0} value={e.amount} aria-label={`Amount for ${e.name}`} className="w-24 rounded-lg bg-black/25 px-2 py-1.5 tabular-nums"
              onChange={(ev) => setEntries(entries.map((x) => x.id === e.id ? { ...x, amount: Number(ev.target.value) || 0 } : x))} />
            <button className={ghost} onClick={() => setEntries(entries.filter((x) => x.id !== e.id))} aria-label={`Remove ${e.name}`}>✕</button>
          </li>
        ))}
        {entries.length === 0 && <li className="text-sm text-sub">No entries yet — add your income and biggest expenses below.</li>}
      </ul>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <NumField title="Savings balance" suffix="€" value={savings} onChange={setSavings} />
      </div>
      <Row>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Entry name…" className={`${field} mt-3 min-w-36 flex-1`} onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
        <input type="number" min={0} value={amount || ""} placeholder="€" aria-label="Amount" onChange={(e) => setAmount(Number(e.target.value) || 0)} className="mt-3 w-24 rounded-xl bg-black/25 px-3 py-2.5" />
        <select value={kind} onChange={(e) => setKind(e.target.value as BudgetKind)} className="mt-3 rounded-xl bg-black/25 px-3 py-2.5" aria-label="Kind">
          <option value="expense">Expense</option><option value="income">Income</option>
        </select>
        <select value={category} onChange={(e) => setCategory(e.target.value)} disabled={kind === "income"} className="mt-3 rounded-xl bg-black/25 px-3 py-2.5 disabled:opacity-40" aria-label="Category">
          {BUDGET_CATEGORIES.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
        </select>
        <button className={`${btn} mt-3`} disabled={!name.trim() || amount <= 0} onClick={add}>Add</button>
      </Row>
      <ExportBox title="Budget summary (copy)" text={budgetText(entries, savings)} />
    </Tool>
  );
}

// ── 2. Habit tracker ─────────────────────────────────────────────────────────
export function HabitsTool() {
  const [habits, setHabits] = useStored<Habit[]>("power.habits", [
    { id: "h1", name: "Practice / produce", days: [] },
    { id: "h2", name: "Move / workout", days: [] },
  ]);
  const [name, setName] = useState("");
  const today = todayIso();
  const week = lastNDays(today, 7);
  const summary = habitsSummary(habits, today);
  const dayHead = (iso: string) => {
    const d = new Date(`${iso}T00:00:00Z`);
    return { letter: "SMTWTFS"[d.getUTCDay()], num: d.getUTCDate() };
  };
  return (
    <Tool id="habits" emoji="🔥" title="Habit tracker" blurb="Tap a day to check it off. Streaks forgive an unchecked today, but a missed day breaks the chain — last 7 days at a glance.">
      <StatRow stats={[
        ["Habits", summary.count],
        ["Done today", `${summary.doneToday}/${summary.count}`],
        ["Week average", `${summary.avgWeekPct}%`],
        ["Best streak", `${summary.bestCurrent} d`],
      ]} />
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[30rem] text-sm">
          <thead>
            <tr className="text-sub">
              <th className="py-1 text-left font-semibold">Habit</th>
              {week.map((d) => (
                <th key={d} className={`px-1 py-1 text-center font-semibold ${d === today ? "text-white" : ""}`}>
                  {dayHead(d).letter}<span className="block text-[11px]">{dayHead(d).num}</span>
                </th>
              ))}
              <th className="py-1 text-right font-semibold">Streak</th><th />
            </tr>
          </thead>
          <tbody>
            {habits.map((h) => {
              const st = habitStats(h, today);
              return (
                <tr key={h.id} className="border-t border-white/5">
                  <td className="py-2 pr-2 font-medium">{h.name}<span className="block text-xs text-sub">{st.weekPct}% this week · best {st.best}</span></td>
                  {week.map((d) => {
                    const on = h.days.includes(d);
                    return (
                      <td key={d} className="px-1 py-2 text-center">
                        <button aria-pressed={on} aria-label={`${h.name} on ${d}`}
                          onClick={() => setHabits(habits.map((x) => x.id === h.id ? toggleHabitDay(x, d) : x))}
                          className={`h-9 w-9 rounded-xl text-base font-bold ${on ? "bg-emerald-400/90 text-black" : "bg-black/25 text-sub hover:text-white"} ${d === today ? "ring-2 ring-accent/70" : ""}`}>
                          {on ? "✓" : "·"}
                        </button>
                      </td>
                    );
                  })}
                  <td className="py-2 text-right font-bold tabular-nums">{st.current > 0 ? `🔥 ${st.current}` : "—"}</td>
                  <td className="py-2 pl-1"><button className={ghost} onClick={() => setHabits(habits.filter((x) => x.id !== h.id))} aria-label={`Remove ${h.name}`}>✕</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {habits.length === 0 && <p className="py-3 text-sm text-sub">No habits yet — add your first one below.</p>}
      </div>
      <Row>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New habit…" className={`${field} mt-2 min-w-40 flex-1`}
          onKeyDown={(e) => { if (e.key === "Enter" && name.trim()) { setHabits([...habits, { id: uid(), name: name.trim(), days: [] }]); setName(""); } }} />
        <button className={`${btn} mt-2`} disabled={!name.trim()} onClick={() => { setHabits([...habits, { id: uid(), name: name.trim(), days: [] }]); setName(""); }}>Add habit</button>
      </Row>
    </Tool>
  );
}

// ── 3. Focus timer ───────────────────────────────────────────────────────────
export function FocusTool() {
  const [sessions, setSessions] = useStored<FocusSession[]>("power.focus.log", []);
  const [taskLabel, setTaskLabel] = useStored("power.focus.label", "Deep work");
  const [kind, setKind] = useState<FocusKind>("focus");
  const [durationMin, setDurationMin] = useState(25);
  const [customMin, setCustomMin] = useState(15);
  const [remaining, setRemaining] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const endAtRef = useRef<number | null>(null);
  const loggedRef = useRef(false);
  const today = todayIso();
  const stats = focusStats(sessions, today);

  useEffect(() => {
    if (!running) return;
    const tick = () => {
      if (endAtRef.current === null) return;
      const left = remainingSeconds(endAtRef.current, Date.now());
      setRemaining(left);
      if (left <= 0) {
        setRunning(false);
        setDone(true);
        if (!loggedRef.current) {
          loggedRef.current = true;
          setSessions((prev) => [...prev, { id: uid(), date: todayIso(), minutes: durationMin, label: taskLabel.trim() || (kind === "focus" ? "Focus" : "Break"), kind }]);
        }
      }
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [running, durationMin, kind, taskLabel, setSessions]);

  const arm = (minutes: number, k: FocusKind) => {
    setKind(k); setDurationMin(minutes); setRemaining(minutes * 60);
    setRunning(false); setDone(false); endAtRef.current = null; loggedRef.current = false;
  };
  const startPause = () => {
    if (running) { setRunning(false); endAtRef.current = null; return; }
    const base = remaining > 0 ? remaining : durationMin * 60;
    if (remaining <= 0) { setRemaining(base); loggedRef.current = false; }
    setDone(false);
    endAtRef.current = Date.now() + base * 1000;
    setRunning(true);
  };
  const totalSec = Math.max(1, durationMin * 60);
  const progress = Math.min(1, Math.max(0, 1 - remaining / totalSec));
  const R = 52;
  const circ = 2 * Math.PI * R;
  return (
    <Tool id="focus" emoji="🍅" title="Focus timer" blurb="Pomodoro sprints with a session log — visual only, no sound. Finished focus sessions count towards your day and week.">
      <Row>
        {FOCUS_PRESETS.map((p) => (
          <button key={p.label} className={durationMin === p.minutes && kind === p.kind ? btn : ghost} onClick={() => arm(p.minutes, p.kind)}>{p.label}</button>
        ))}
        <label className="flex items-center gap-2 text-sm text-sub">Custom
          <input type="number" min={1} max={480} value={customMin} onChange={(e) => setCustomMin(Number(e.target.value) || 1)} className="w-20 rounded-xl bg-black/25 px-3 py-2" aria-label="Custom minutes" /> min
        </label>
        <button className={ghost} onClick={() => arm(Math.min(480, Math.max(1, customMin)), "focus")}>Set</button>
      </Row>
      <div className="mt-4 flex flex-wrap items-center gap-5">
        <div className="relative h-32 w-32 shrink-0" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} aria-label="Session progress">
          <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
            <circle cx="60" cy="60" r={R} fill="none" strokeWidth="10" className="stroke-black/30" />
            <circle cx="60" cy="60" r={R} fill="none" strokeWidth="10" strokeLinecap="round"
              className={kind === "focus" ? "stroke-accent" : "stroke-emerald-400"}
              strokeDasharray={circ} strokeDashoffset={circ * (1 - progress)} />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-2xl font-black tabular-nums">{formatClock(remaining)}</span>
            <span className="text-[11px] font-semibold uppercase tracking-wide text-sub">{kind}</span>
          </div>
        </div>
        <div className="min-w-52 flex-1">
          <input value={taskLabel} onChange={(e) => setTaskLabel(e.target.value)} placeholder="What are you focusing on?" className={field} aria-label="Session label" />
          <Row>
            <button className={`${btn} mt-3`} onClick={startPause}>{running ? "⏸ Pause" : remaining < totalSec && remaining > 0 ? "▶ Resume" : "▶ Start"}</button>
            <button className={`${ghost} mt-3`} onClick={() => arm(durationMin, kind)}>Reset</button>
          </Row>
          <p aria-live="polite" className="mt-2 text-sm">{done ? (kind === "focus" ? "✅ Session complete — logged. Take a break!" : "✅ Break over — back to it!") : running ? "Running…" : "Ready when you are."}</p>
        </div>
      </div>
      <StatRow stats={[
        ["Today", `${stats.todayMinutes} min`],
        ["Sessions today", stats.todaySessions],
        ["Last 7 days", `${stats.weekMinutes} min`],
        ["Day streak", stats.streakDays ? `🔥 ${stats.streakDays}` : "—"],
      ]} />
      {sessions.length > 0 && (
        <>
          <ul className="mt-3 space-y-1.5">
            {[...sessions].slice(-5).reverse().map((s) => (
              <li key={s.id} className="flex justify-between rounded-xl bg-black/20 px-3 py-2 text-sm">
                <span>{s.kind === "focus" ? "🍅" : "☕"} {s.label}</span>
                <span className="text-sub tabular-nums">{s.date} · {s.minutes} min</span>
              </li>
            ))}
          </ul>
          <button className={`${ghost} mt-2`} onClick={() => setSessions([])}>Clear log</button>
        </>
      )}
    </Tool>
  );
}

// ── 4. Gig invoice calculator ────────────────────────────────────────────────
export function InvoiceTool() {
  const [input, setInput] = useStored<InvoiceInput>("power.invoice", {
    client: "", date: todayIso(), description: "Live set", fee: 400, travel: 40, hours: 3, taxPct: 20, depositPct: 30,
  });
  const set = (patch: Partial<InvoiceInput>) => setInput({ ...input, ...patch });
  const c = invoiceCalc(input);
  const [issuer, setIssuer] = useStored("power.invoice.issuer", "");
  const downloadPdf = async () => {
    const bytes = await buildInvoicePdf(input, issuer.trim());
    const url = URL.createObjectURL(new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `invoice-${input.date || "draft"}${input.client.trim() ? `-${input.client.trim().replace(/[^\w-]+/g, "-")}` : ""}.pdf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  return (
    <Tool id="invoice" emoji="🧾" title="Gig invoice calculator" blurb="Fee + travel, tax set-aside, deposit and your real per-hour rate — with a copy-ready invoice for the promoter.">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block"><span className={label}>Client / venue</span>
          <input value={input.client} onChange={(e) => set({ client: e.target.value })} placeholder="Club name…" className={field} /></label>
        <label className="block"><span className={label}>Date</span>
          <input type="date" value={input.date} onChange={(e) => set({ date: e.target.value })} className={field} /></label>
        <label className="block sm:col-span-2"><span className={label}>Description</span>
          <input value={input.description} onChange={(e) => set({ description: e.target.value })} placeholder="DJ set, 23:00–02:00…" className={field} /></label>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <NumField title="Fee" suffix="€" value={input.fee} onChange={(n) => set({ fee: n })} />
        <NumField title="Travel" suffix="€" value={input.travel} onChange={(n) => set({ travel: n })} />
        <NumField title="Hours (incl. travel)" value={input.hours} step={0.5} onChange={(n) => set({ hours: n })} />
        <NumField title="Tax set-aside" suffix="%" value={input.taxPct} onChange={(n) => set({ taxPct: n })} />
        <NumField title="Deposit" suffix="%" value={input.depositPct} onChange={(n) => set({ depositPct: n })} />
      </div>
      <StatRow stats={[
        ["Total", fmtMoney(c.subtotal)],
        ["Net after tax pot", fmtMoney(c.net)],
        ["Per hour", c.perHour === null ? "—" : fmtMoney(c.perHour)],
        ["Deposit / balance", `${fmtMoney(c.deposit)} / ${fmtMoney(c.balanceDue)}`],
      ]} />
      <p className="mt-2 text-sm text-sub">Put {fmtMoney(c.taxSetAside)} aside for tax ({c.taxPct}%) — the invoice below only shows what the client owes.</p>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label className="block min-w-52 flex-1"><span className={label}>Your name / act (for the PDF)</span>
          <input value={issuer} onChange={(e) => setIssuer(e.target.value)} placeholder="DJ name or your name…" className={field} /></label>
        <button onClick={downloadPdf} className={btn}>Download invoice PDF</button>
      </div>
      <ExportBox title="Invoice (copy & send)" text={invoiceText(input)} />
    </Tool>
  );
}

// ── 5. Tap tempo & delay calculator ──────────────────────────────────────────
export function TempoTool() {
  const [bpm, setBpm] = useStored("power.tempo.bpm", 128);
  const [taps, setTaps] = useState<number[]>([]);
  const d = delayTimes(bpm);
  const tap = () => {
    const next = nextTaps(taps, performance.now());
    setTaps(next);
    const detected = bpmFromTaps(next);
    if (detected !== null) setBpm(Math.round(detected));
  };
  return (
    <Tool id="tempo" emoji="⏱️" title="Tap tempo & delay calculator" blurb="Tap along to find the BPM, then read off delay times, dotted/triplet values and a reverb pre-delay for your DAW.">
      <div className="flex flex-wrap items-stretch gap-3">
        <button onClick={tap} className="min-h-24 flex-1 rounded-2xl bg-accent px-6 py-4 text-xl font-black text-white active:opacity-80 sm:flex-none sm:px-10">
          TAP{taps.length > 1 ? ` · ${taps.length}` : ""}
        </button>
        <div className="flex items-end gap-2">
          <NumField title="BPM" value={bpm} onChange={(n) => setBpm(Math.min(400, Math.max(20, n || 20)))} />
          <button className={ghost} onClick={() => setTaps([])}>Reset taps</button>
        </div>
      </div>
      <p className="mt-2 text-sm text-sub">{taps.length < 2 ? "Tap at least twice on the beat — a pause over 2 seconds starts a fresh count." : `Locked from ${taps.length} taps.`}</p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {d.rows.map((r) => (
          <div key={r.label} className="rounded-xl bg-black/25 px-3 py-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-sub">{r.label}</div>
            <div className="mt-0.5 text-lg font-bold tabular-nums">{r.ms} ms</div>
            <div className="text-xs text-sub tabular-nums">{r.hz} Hz</div>
          </div>
        ))}
      </div>
      <StatRow stats={[
        ["BPM", d.bpm],
        ["Dotted 1/8", `${d.rows[2].ms} ms`],
        ["Reverb pre-delay", `${d.reverbPreDelayMs} ms`],
        ["Decay ≈ 1 bar", `${d.reverbDecayHintMs} ms`],
      ]} />
      <ExportBox title="Delay times (copy)" text={delayText(bpm)} />
    </Tool>
  );
}

// ── 6. Key & chords explorer ─────────────────────────────────────────────────
export function KeyTool() {
  const [root, setRoot] = useStored("power.key.root", 9);
  const [mode, setMode] = useStored<KeyMode>("power.key.mode", "minor");
  const k = keyInfo(root, mode);
  return (
    <Tool id="key" emoji="🎹" title="Key & chords explorer" blurb="Scale, diatonic chords and progressions for writing — plus the Camelot code and compatible keys for harmonic DJ mixing.">
      <Row>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Root note">
          {NOTE_NAMES.map((n, i) => (
            <button key={n} aria-pressed={root === i} onClick={() => setRoot(i)}
              className={`rounded-xl px-3 py-2 text-sm font-bold ${root === i ? "bg-accent text-white" : "bg-black/25 text-sub hover:text-white"}`}>{n}</button>
          ))}
        </div>
        <div className="flex gap-1.5" role="group" aria-label="Mode">
          {(["major", "minor"] as KeyMode[]).map((m) => (
            <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)} className={mode === m ? btn : ghost}>{m === "major" ? "Major" : "Minor"}</button>
          ))}
        </div>
      </Row>
      <StatRow stats={[
        ["Key", k.label],
        ["Camelot", k.camelot],
        ["Mixes with", k.compatible.join(" · ")],
        ["Relative", k.relative],
      ]} />
      <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Scale notes">
        {k.scale.map((n, i) => (
          <span key={`${n}-${i}`} className={`rounded-xl px-3 py-2 text-sm font-bold ${i === 0 ? "bg-accent text-white" : "bg-black/25"}`}>{n}</span>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {k.chords.map((c) => (
          <div key={c.degree} className="rounded-xl bg-black/25 px-3 py-2.5 text-center">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-sub">{c.degree}</div>
            <div className="mt-0.5 text-lg font-bold">{c.name}</div>
          </div>
        ))}
      </div>
      <ul className="mt-3 space-y-1.5">
        {k.progressions.map((p) => (
          <li key={p.name} className="flex flex-wrap justify-between gap-2 rounded-xl bg-black/20 px-3 py-2 text-sm">
            <span className="font-medium">{p.name} <span className="text-sub">({p.roman})</span></span>
            <span className="font-bold">{p.chords.join(" → ")}</span>
          </li>
        ))}
      </ul>
      <ExportBox title="Key cheat sheet (copy)" text={keyText(root, mode)} />
    </Tool>
  );
}

// ── 7. Release rollout planner ───────────────────────────────────────────────
export function RolloutTool() {
  const [title, setTitle] = useStored("power.rollout.title", "Next single");
  const [date, setDate] = useStored("power.rollout.date", addDays(todayIso(), 28));
  const [doneMap, setDoneMap] = useStored<Record<string, string[]>>("power.rollout.done", {});
  const planKey = `${date}|${title.trim().toLowerCase()}`;
  const doneIds = doneMap[planKey] ?? [];
  const today = todayIso();
  const plan = rolloutPlan(date, doneIds, today);
  const s = rolloutStats(plan);
  const toggle = (id: string) =>
    setDoneMap({ ...doneMap, [planKey]: doneIds.includes(id) ? doneIds.filter((x) => x !== id) : [...doneIds, id] });
  return (
    <Tool id="rollout" emoji="🚀" title="Release rollout planner" blurb="Pick the release date and get the full T-28 → T+7 campaign timeline. Check-offs are saved per release; overdue tasks light up.">
      <Row>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Release title…" className={`${field} min-w-40 flex-1`} aria-label="Release title" />
        <label className="flex items-center gap-2 text-sm text-sub">Release
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-xl bg-black/25 px-3 py-2.5 text-txt" />
        </label>
      </Row>
      <StatRow stats={[
        ["Progress", `${s.done}/${s.total} · ${s.pct}%`],
        ["Overdue", s.overdue ? `${s.overdue} ⚠️` : "0"],
        ["Next up", s.next ? `${s.next.label} · ${s.next.date}` : "All done 🎉"],
        ["Days to release", plan.length ? plan[5].daysUntil : "—"],
      ]} />
      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-black/30" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={s.pct} aria-label="Rollout progress">
        <div className="h-full rounded-full bg-emerald-400" style={{ width: `${s.pct}%` }} />
      </div>
      <ol className="mt-4 space-y-2">
        {plan.map((t) => (
          <li key={t.id} className={`flex items-start gap-3 rounded-xl px-3 py-2.5 text-sm ${t.status === "overdue" ? "bg-red-500/15" : t.status === "today" ? "bg-amber-400/15" : "bg-black/20"}`}>
            <input type="checkbox" checked={t.done} onChange={() => toggle(t.id)} className="mt-1 h-4 w-4 shrink-0" aria-label={`Mark ${t.title} done`} />
            <div className="flex-1">
              <div className={`font-semibold ${t.done ? "line-through opacity-60" : ""}`}>
                {t.title}
                {t.status === "overdue" && <span className="ml-2 text-red-300">⚠️ overdue</span>}
                {t.status === "today" && <span className="ml-2 text-amber-200">today</span>}
              </div>
              <div className="text-sub">{t.detail}</div>
            </div>
            <div className="shrink-0 text-right">
              <div className="font-black">{t.label}</div>
              <div className="text-xs text-sub tabular-nums">{t.date}</div>
            </div>
          </li>
        ))}
        {plan.length === 0 && <li className="text-sm text-sub">Pick a valid release date to generate the timeline.</li>}
      </ol>
      <ExportBox title="Rollout checklist (copy)" text={rolloutText(title, date, doneIds, today)} />
    </Tool>
  );
}
