"use client";

import { useMemo, useState } from "react";
import { useStored, uid } from "@/components/apps/pro/kit";
import { Row, StatRow, Tool, btn, field, ghost } from "./ui";
import {
  SECTION_ENERGY, SECTION_KINDS, countdownLabel, daysUntil, formatClock, nextMilestone,
  optionTotal, parseCountdowns, parseOptions, parsePractice, parseSections, payoffPlan,
  practiceTotals, practiceWeek, rankOptions, songDurationSec, sortCountdowns, spinPick,
  structureVerdict, type Countdown, type Debt, type DecisionOption, type PracticeEntry, type SongSection,
} from "@/lib/powerTools2";

// ── Countdowns ────────────────────────────────────────────────────────────
export function CountdownsTool() {
  const [raw, setRaw] = useStored<Countdown[]>("power.countdowns.v1", []);
  const list = useMemo(() => parseCountdowns(JSON.stringify(raw)), [raw]);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [emoji, setEmoji] = useState("🎉");
  const sorted = sortCountdowns(list);
  const add = () => {
    if (!title.trim() || !date) return;
    setRaw([...list, { id: uid(), title: title.trim(), date, emoji, createdAt: Date.now() }]);
    setTitle("");
  };
  return (
    <Tool id="countdowns" emoji="⏳" title="Countdowns" blurb="Days-until for releases, gigs and birthdays — with get-ready milestones. Saved on this device.">
      <Row>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What's coming up…" className={`${field} min-w-44 flex-1`} />
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-xl bg-black/25 px-3 py-2.5" aria-label="Date" />
        <select value={emoji} onChange={(e) => setEmoji(e.target.value)} className="rounded-xl bg-black/25 px-3 py-2.5" aria-label="Emoji">
          {["🎉", "🎤", "💿", "🎂", "✈️", "🎓", "❤️", "🏆", "🚀", "🎄"].map((e) => <option key={e} value={e}>{e}</option>)}
        </select>
        <button className={btn} disabled={!title.trim() || !date} onClick={add}>Add countdown</button>
      </Row>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {sorted.map((c) => {
          const d = daysUntil(c.date);
          const ms = nextMilestone(d);
          return (
            <div key={c.id} className="flex items-center gap-3 rounded-xl bg-black/25 px-3 py-2.5">
              <span className="text-2xl">{c.emoji}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{c.title}</div>
                <div className="text-xs text-sub">{c.date} · {countdownLabel(d)}{ms ? ` · ${ms}` : ""}</div>
              </div>
              <span className="text-xl font-black tabular-nums">{d >= 0 ? d : "—"}</span>
              <button className={ghost} onClick={() => setRaw(list.filter((x) => x.id !== c.id))} aria-label={`Delete ${c.title}`}>✕</button>
            </div>
          );
        })}
        {!sorted.length && <p className="text-sm text-sub">No countdowns yet — add the next release date above.</p>}
      </div>
    </Tool>
  );
}

// ── Song Structure ────────────────────────────────────────────────────────
export function SongStructureTool() {
  const [raw, setRaw] = useStored<SongSection[]>("power.songstructure.v1", [
    { id: "s1", kind: "Intro", bars: 8 }, { id: "s2", kind: "Verse", bars: 16 },
    { id: "s3", kind: "Chorus", bars: 16 }, { id: "s4", kind: "Verse", bars: 16 }, { id: "s5", kind: "Chorus", bars: 16 },
  ]);
  const sections = useMemo(() => parseSections(JSON.stringify(raw)), [raw]);
  const [bpm, setBpm] = useState(128);
  const [kind, setKind] = useState<string>("Chorus");
  const maxEnergy = 10;
  return (
    <Tool id="songstructure" emoji="🧱" title="Song structure planner" blurb="Stack sections, watch the energy curve and the clock — know your runtime before you bounce.">
      <Row>
        <label className="text-sm text-sub">BPM <input type="number" value={bpm} min={40} max={240} onChange={(e) => setBpm(Number(e.target.value) || 120)} className="w-20 rounded-xl bg-black/25 px-3 py-2.5" /></label>
        <select value={kind} onChange={(e) => setKind(e.target.value)} className="rounded-xl bg-black/25 px-3 py-2.5" aria-label="Section kind">
          {SECTION_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
        <button className={btn} onClick={() => setRaw([...sections, { id: uid(), kind, bars: 16 }])}>Add section</button>
        <span className="text-sm font-semibold">⏱ {formatClock(songDurationSec(sections, bpm))} at {bpm} BPM</span>
      </Row>
      <div className="mt-3 flex h-24 items-end gap-1" aria-label="Energy curve">
        {sections.map((s) => (
          <div key={s.id} className="group relative flex-1 rounded-t-lg bg-accent/70" style={{ height: `${(SECTION_ENERGY[s.kind]! / maxEnergy) * 100}%`, minWidth: 14 }} title={`${s.kind} · ${s.bars} bars`}>
            <span className="absolute inset-x-0 -top-5 truncate text-center text-[10px] font-semibold text-sub">{s.kind}</span>
          </div>
        ))}
        {!sections.length && <p className="text-sm text-sub">No sections yet.</p>}
      </div>
      <div className="mt-2 space-y-1.5">
        {sections.map((s, i) => (
          <div key={s.id} className="flex items-center gap-2 rounded-xl bg-black/25 px-3 py-2 text-sm">
            <span className="w-6 text-sub">{i + 1}.</span>
            <span className="flex-1 font-semibold">{s.kind}</span>
            <label className="text-sub">bars <input type="number" value={s.bars} min={1} max={64} onChange={(e) => setRaw(sections.map((x) => (x.id === s.id ? { ...x, bars: Math.max(1, Number(e.target.value) || 1) } : x)))} className="w-16 rounded-lg bg-black/30 px-2 py-1" /></label>
            <button className={ghost} disabled={i === 0} onClick={() => { const n = [...sections]; [n[i - 1], n[i]] = [n[i]!, n[i - 1]!]; setRaw(n); }} aria-label="Move up">↑</button>
            <button className={ghost} disabled={i === sections.length - 1} onClick={() => { const n = [...sections]; [n[i + 1], n[i]] = [n[i]!, n[i + 1]!]; setRaw(n); }} aria-label="Move down">↓</button>
            <button className={ghost} onClick={() => setRaw(sections.filter((x) => x.id !== s.id))} aria-label="Remove">✕</button>
          </div>
        ))}
      </div>
      <p className="mt-3 rounded-xl bg-black/25 px-3 py-2.5 text-sm">{structureVerdict(sections, bpm)}</p>
    </Tool>
  );
}

// ── Debt Payoff ───────────────────────────────────────────────────────────
export function DebtPayoffTool() {
  const [debts, setDebts] = useStored<Debt[]>("power.debts.v1", [
    { id: "d1", name: "Credit card", balance: 1200, apr: 24, minPayment: 40 },
  ]);
  const [budget, setBudget] = useState(300);
  const [strategy, setStrategy] = useState<"avalanche" | "snowball">("avalanche");
  const [name, setName] = useState("");
  const plan = useMemo(() => payoffPlan(debts, budget, strategy), [debts, budget, strategy]);
  const num = (v: string) => Math.max(0, Number(v) || 0);
  return (
    <Tool id="debtpayoff" emoji="🧨" title="Debt payoff planner" blurb="Avalanche (highest interest first) vs snowball (smallest balance first) — see your debt-free date and total interest.">
      <div className="space-y-1.5">
        {debts.map((d) => (
          <div key={d.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-black/25 px-3 py-2 text-sm">
            <span className="min-w-24 flex-1 font-semibold">{d.name}</span>
            <label className="text-sub">balance <input type="number" value={d.balance} onChange={(e) => setDebts(debts.map((x) => (x.id === d.id ? { ...x, balance: num(e.target.value) } : x)))} className="w-24 rounded-lg bg-black/30 px-2 py-1" /></label>
            <label className="text-sub">APR % <input type="number" value={d.apr} onChange={(e) => setDebts(debts.map((x) => (x.id === d.id ? { ...x, apr: num(e.target.value) } : x)))} className="w-16 rounded-lg bg-black/30 px-2 py-1" /></label>
            <label className="text-sub">min <input type="number" value={d.minPayment} onChange={(e) => setDebts(debts.map((x) => (x.id === d.id ? { ...x, minPayment: num(e.target.value) } : x)))} className="w-16 rounded-lg bg-black/30 px-2 py-1" /></label>
            <button className={ghost} onClick={() => setDebts(debts.filter((x) => x.id !== d.id))} aria-label={`Remove ${d.name}`}>✕</button>
          </div>
        ))}
      </div>
      <Row>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New debt name…" className={`${field} min-w-40 flex-1`} />
        <button className={btn} disabled={!name.trim()} onClick={() => { setDebts([...debts, { id: uid(), name: name.trim(), balance: 500, apr: 10, minPayment: 25 }]); setName(""); }}>Add debt</button>
        <label className="text-sm text-sub">Monthly budget <input type="number" value={budget} onChange={(e) => setBudget(num(e.target.value))} className="w-24 rounded-xl bg-black/25 px-3 py-2.5" /></label>
        <select value={strategy} onChange={(e) => setStrategy(e.target.value as "avalanche" | "snowball")} className="rounded-xl bg-black/25 px-3 py-2.5" aria-label="Strategy">
          <option value="avalanche">Avalanche · save interest</option>
          <option value="snowball">Snowball · quick wins</option>
        </select>
      </Row>
      <StatRow stats={[["Payoff order", plan.order.join(" → ") || "—"], ["Months", plan.feasible ? plan.months : "—"], ["Total interest", plan.feasible ? plan.totalInterest : "—"], ["Total paid", plan.feasible ? plan.totalPaid : "—"]]} />
      <p className="mt-3 rounded-xl bg-black/25 px-3 py-2.5 text-sm">{plan.note}</p>
    </Tool>
  );
}

// ── Decision Maker ────────────────────────────────────────────────────────
export function DecisionTool() {
  const [raw, setRaw] = useStored<DecisionOption[]>("power.decisions.v1", []);
  const options = useMemo(() => parseOptions(JSON.stringify(raw)), [raw]);
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const ranked = rankOptions(options);
  const addLine = (id: string, kind: "pros" | "cons", text: string) =>
    setRaw(options.map((o) => (o.id === id ? { ...o, [kind]: [...o[kind], text] } : o)));
  return (
    <Tool id="decision" emoji="⚖️" title="Decision maker" blurb="Weigh options with pros, cons and a gut score — or let the wheel decide (same options + spin, same result).">
      <Row>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Add an option…" className={`${field} min-w-44 flex-1`} onKeyDown={(e) => { if (e.key === "Enter" && name.trim()) { setRaw([...options, { id: uid(), name: name.trim(), pros: [], cons: [], score: 5 }]); setName(""); } }} />
        <button className={btn} disabled={!name.trim()} onClick={() => { setRaw([...options, { id: uid(), name: name.trim(), pros: [], cons: [], score: 5 }]); setName(""); }}>Add option</button>
        <button className={ghost} disabled={options.length < 2} onClick={() => setPicked(spinPick(options, Date.now())?.name ?? null)}>🎡 Spin the wheel</button>
      </Row>
      {picked && <p className="mt-3 rounded-xl bg-accent/25 px-3 py-2.5 font-semibold">🎡 The wheel says: {picked}</p>}
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {ranked.map((o, i) => (
          <DecisionCard key={o.id} option={o} rank={i} onChange={(next) => setRaw(options.map((x) => (x.id === o.id ? next : x)))} onDelete={() => setRaw(options.filter((x) => x.id !== o.id))} onLine={addLine} />
        ))}
        {!options.length && <p className="text-sm text-sub">Add at least two options — a release date, a distributor, a setlist order…</p>}
      </div>
    </Tool>
  );
}

function DecisionCard({ option, rank, onChange, onDelete, onLine }: { option: DecisionOption; rank: number; onChange: (o: DecisionOption) => void; onDelete: () => void; onLine: (id: string, kind: "pros" | "cons", text: string) => void }) {
  const [pro, setPro] = useState("");
  const [con, setCon] = useState("");
  return (
    <div className="rounded-xl bg-black/25 p-3">
      <div className="flex items-center gap-2">
        <span className="font-black text-sub">#{rank + 1}</span>
        <span className="flex-1 truncate font-semibold">{option.name}</span>
        <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs font-bold">{optionTotal(option)} pts</span>
        <button className={ghost} onClick={onDelete} aria-label={`Delete ${option.name}`}>✕</button>
      </div>
      <label className="mt-2 block text-xs text-sub">Gut score {option.score}/10
        <input type="range" min={0} max={10} value={option.score} onChange={(e) => onChange({ ...option, score: Number(e.target.value) })} className="w-full" />
      </label>
      <ul className="mt-1 space-y-0.5 text-sm">
        {option.pros.map((p, i) => <li key={`p${i}`} className="text-emerald-300">+ {p}</li>)}
        {option.cons.map((c, i) => <li key={`c${i}`} className="text-rose-300">− {c}</li>)}
      </ul>
      <div className="mt-2 flex gap-1.5">
        <input value={pro} onChange={(e) => setPro(e.target.value)} placeholder="Add a pro…" className="min-w-0 flex-1 rounded-lg bg-black/30 px-2 py-1.5 text-sm" onKeyDown={(e) => { if (e.key === "Enter" && pro.trim()) { onLine(option.id, "pros", pro.trim()); setPro(""); } }} />
        <input value={con} onChange={(e) => setCon(e.target.value)} placeholder="Add a con…" className="min-w-0 flex-1 rounded-lg bg-black/30 px-2 py-1.5 text-sm" onKeyDown={(e) => { if (e.key === "Enter" && con.trim()) { onLine(option.id, "cons", con.trim()); setCon(""); } }} />
      </div>
    </div>
  );
}

// ── Practice Journal ──────────────────────────────────────────────────────
export function PracticeTool() {
  const [raw, setRaw] = useStored<PracticeEntry[]>("power.practice.v1", []);
  const entries = useMemo(() => parsePractice(JSON.stringify(raw)), [raw]);
  const [minutes, setMinutes] = useState(30);
  const [focus, setFocus] = useState("");
  const totals = practiceTotals(entries);
  const week = practiceWeek(entries);
  const max = Math.max(30, ...week.map((d) => d.minutes));
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  return (
    <Tool id="practice" emoji="🎹" title="Practice journal" blurb="Log practice and production sessions — weekly minutes, totals and your streak.">
      <Row>
        <label className="text-sm text-sub">Minutes <input type="number" value={minutes} min={1} max={1440} onChange={(e) => setMinutes(Math.max(1, Number(e.target.value) || 1))} className="w-20 rounded-xl bg-black/25 px-3 py-2.5" /></label>
        <input value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="Focus — scales, mixing, live set…" className={`${field} min-w-44 flex-1`} />
        <button className={btn} onClick={() => { setRaw([...entries, { id: uid(), day: todayKey, minutes, focus: focus.trim() || "Session" }]); setFocus(""); }}>Log session</button>
      </Row>
      <StatRow stats={[["This week", `${totals.weekMinutes} min`], ["Total", `${totals.totalMinutes} min`], ["Sessions", totals.sessions], ["Streak", `${totals.streak} 🔥`]]} />
      <div className="mt-3 flex h-20 items-end gap-1.5" aria-label="Last 7 days">
        {week.map((d) => (
          <div key={d.day} className="flex flex-1 flex-col items-center gap-1">
            <div className="w-full rounded-t-lg bg-accent/70" style={{ height: `${Math.max(4, (d.minutes / max) * 100)}%` }} title={`${d.day}: ${d.minutes} min`} />
            <span className="text-[10px] text-sub">{d.day.slice(8)}</span>
          </div>
        ))}
      </div>
      <div className="mt-2 space-y-1.5">
        {[...entries].slice(-5).reverse().map((e) => (
          <div key={e.id} className="flex items-center gap-2 rounded-xl bg-black/25 px-3 py-2 text-sm">
            <span className="text-sub">{e.day}</span><span className="flex-1 truncate font-semibold">{e.focus}</span><span>{e.minutes} min</span>
            <button className={ghost} onClick={() => setRaw(entries.filter((x) => x.id !== e.id))} aria-label="Delete entry">✕</button>
          </div>
        ))}
      </div>
    </Tool>
  );
}
