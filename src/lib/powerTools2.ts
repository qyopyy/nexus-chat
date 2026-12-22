/** Power Desk wave 3 (1.42.0) — pure logic for Countdowns, Song Structure,
 *  Debt Payoff, Decision Maker and Practice Journal. Components persist to
 *  localStorage; these functions own the math. */

// ── Countdowns ────────────────────────────────────────────────────────────
export type Countdown = { id: string; title: string; date: string; emoji: string; createdAt: number };

export function daysUntil(dateIso: string, now = new Date()): number {
  const target = new Date(`${dateIso}T12:00:00`);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

export function countdownLabel(days: number): string {
  if (days === 0) return "Today! 🎉";
  if (days === 1) return "Tomorrow";
  if (days > 1) return `${days} days to go`;
  if (days === -1) return "Yesterday";
  return `${-days} days ago`;
}

/** Milestones worth a nudge: 30 / 14 / 7 / 1 days before, and the day itself. */
export function nextMilestone(days: number): string | null {
  if (days < 0) return null;
  if (days === 0) return "It's today — enjoy it!";
  for (const m of [1, 7, 14, 30]) if (days <= m) return `${m === 1 ? "Tomorrow" : `${m} days out`} — time to get ready`;
  return null;
}

export function sortCountdowns(list: Countdown[], now = new Date()): Countdown[] {
  return [...list].sort((a, b) => {
    const da = daysUntil(a.date, now);
    const db = daysUntil(b.date, now);
    const upA = da >= 0 ? 0 : 1;
    const upB = db >= 0 ? 0 : 1;
    if (upA !== upB) return upA - upB;
    return upA === 0 ? da - db : db - da;
  });
}

export function parseCountdowns(raw: string | null): Countdown[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as Countdown[];
    if (!Array.isArray(v)) return [];
    return v.filter((c) => c && typeof c.title === "string" && /^\d{4}-\d{2}-\d{2}$/.test(c.date)).slice(0, 60);
  } catch {
    return [];
  }
}

// ── Song Structure planner ────────────────────────────────────────────────
export type SongSection = { id: string; kind: string; bars: number };

export const SECTION_KINDS = [
  "Intro", "Verse", "Pre-chorus", "Chorus", "Post-chorus", "Bridge", "Drop", "Breakdown", "Interlude", "Outro", "Hook", "Solo",
] as const;

/** Rough energy 1–10 per section kind, for the energy curve. */
export const SECTION_ENERGY: Record<string, number> = {
  Intro: 3, Verse: 5, "Pre-chorus": 7, Chorus: 9, "Post-chorus": 8, Bridge: 4,
  Drop: 10, Breakdown: 2, Interlude: 3, Outro: 2, Hook: 8, Solo: 7,
};

export function songDurationSec(sections: SongSection[], bpm: number, beatsPerBar = 4): number {
  const bars = sections.reduce((a, s) => a + Math.max(0, s.bars), 0);
  if (!bpm) return 0;
  return Math.round((bars * beatsPerBar * 60) / bpm);
}

export function formatClock(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

/** Radio edit check: most singles land 2:30–3:45; flag structures outside. */
export function structureVerdict(sections: SongSection[], bpm: number): string {
  if (!sections.length) return "Add sections to see your track take shape.";
  const sec = songDurationSec(sections, bpm);
  const hasChorus = sections.some((s) => s.kind === "Chorus" || s.kind === "Drop" || s.kind === "Hook");
  if (!hasChorus) return "No chorus, drop or hook yet — listeners need a peak to come back to.";
  if (sec < 150) return `${formatClock(sec)} — short side. Fine for a skit or interlude; singles usually run 2:30+.`;
  if (sec > 225) return `${formatClock(sec)} — long side. Great for a journey; a radio edit might trim a verse.`;
  return `${formatClock(sec)} — right in the single sweet spot (2:30–3:45).`;
}

export function parseSections(raw: string | null): SongSection[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as SongSection[];
    if (!Array.isArray(v)) return [];
    return v.filter((s) => s && (SECTION_KINDS as readonly string[]).includes(s.kind) && s.bars > 0).slice(0, 40);
  } catch {
    return [];
  }
}

// ── Debt Payoff planner ───────────────────────────────────────────────────
export type Debt = { id: string; name: string; balance: number; apr: number; minPayment: number };

export type PayoffPlan = {
  months: number;
  totalInterest: number;
  totalPaid: number;
  order: string[];
  feasible: boolean;
  note: string;
};

/** Simulate month-by-month payoff. Strategy: "avalanche" (highest APR
 *  first) or "snowball" (smallest balance first). Extra money rolls into
 *  the target debt after minimums. */
export function payoffPlan(debts: Debt[], monthlyBudget: number, strategy: "avalanche" | "snowball"): PayoffPlan {
  const live = debts.filter((d) => d.balance > 0).map((d) => ({ ...d }));
  const mins = live.reduce((a, d) => a + Math.min(d.minPayment, d.balance), 0);
  if (!live.length) return { months: 0, totalInterest: 0, totalPaid: 0, order: [], feasible: true, note: "No debts — you're clear." };
  if (monthlyBudget < mins) {
    return { months: 0, totalInterest: 0, totalPaid: 0, order: live.map((d) => d.name), feasible: false, note: `Budget ${monthlyBudget} doesn't cover the minimums (${Math.round(mins)}). Raise the budget or lower a minimum.` };
  }
  const order = [...live].sort((a, b) => (strategy === "avalanche" ? b.apr - a.apr : a.balance - b.balance)).map((d) => d.name);
  let months = 0;
  let interest = 0;
  let paid = 0;
  const guard = 1200; // 100 years — treat as never
  while (live.some((d) => d.balance > 0.005) && months < guard) {
    months += 1;
    for (const d of live) {
      if (d.balance <= 0) continue;
      const i = (d.balance * d.apr) / 1200;
      d.balance += i;
      interest += i;
    }
    let money = monthlyBudget;
    for (const d of live) {
      if (d.balance <= 0 || money <= 0) continue;
      const pay = Math.min(d.minPayment, d.balance, money);
      d.balance -= pay; money -= pay; paid += pay;
    }
    const target = [...live].filter((d) => d.balance > 0).sort((a, b) => (strategy === "avalanche" ? b.apr - a.apr : a.balance - b.balance))[0];
    if (target && money > 0) {
      const pay = Math.min(target.balance, money);
      target.balance -= pay; paid += pay;
    }
  }
  const done = !live.some((d) => d.balance > 0.005);
  return {
    months: done ? months : 0,
    totalInterest: Math.round(interest),
    totalPaid: Math.round(paid),
    order,
    feasible: done,
    note: done
      ? `Debt-free in ${months} months (${Math.floor(months / 12)}y ${months % 12}m) with ${Math.round(interest)} total interest.`
      : "This budget never clears the debts — interest outruns payments. Increase the monthly budget.",
  };
}

// ── Decision Maker ────────────────────────────────────────────────────────
export type DecisionOption = { id: string; name: string; pros: string[]; cons: string[]; score: number };

export function optionTotal(o: DecisionOption): number {
  return o.score + o.pros.length * 2 - o.cons.length * 2;
}

export function rankOptions(options: DecisionOption[]): DecisionOption[] {
  return [...options].sort((a, b) => optionTotal(b) - optionTotal(a));
}

/** Deterministic "spin" — same options + same seed give the same pick, so a
 *  shared decision can be re-spun and verified. */
export function spinPick(options: DecisionOption[], seed: number): DecisionOption | null {
  if (!options.length) return null;
  let s = (seed >>> 0) || 1;
  s = (s * 1664525 + 1013904223) >>> 0;
  return options[Math.floor((s / 4294967296) * options.length)]!;
}

export function parseOptions(raw: string | null): DecisionOption[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as DecisionOption[];
    if (!Array.isArray(v)) return [];
    return v.filter((o) => o && typeof o.name === "string" && Array.isArray(o.pros) && Array.isArray(o.cons)).slice(0, 12);
  } catch {
    return [];
  }
}

// ── Practice Journal ──────────────────────────────────────────────────────
export type PracticeEntry = { id: string; day: string; minutes: number; focus: string };

export function practiceTotals(entries: PracticeEntry[], now = new Date()): { weekMinutes: number; totalMinutes: number; sessions: number; streak: number } {
  const totalMinutes = entries.reduce((a, e) => a + Math.max(0, e.minutes), 0);
  const weekAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
  const weekMinutes = entries
    .filter((e) => new Date(`${e.day}T12:00:00`) >= weekAgo)
    .reduce((a, e) => a + Math.max(0, e.minutes), 0);
  const days = new Set(entries.map((e) => e.day));
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  if (!days.has(key(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(key(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return { weekMinutes, totalMinutes, sessions: entries.length, streak };
}

/** Minutes per day for the last 7 days, oldest first — the week bars. */
export function practiceWeek(entries: PracticeEntry[], now = new Date()): { day: string; minutes: number }[] {
  const out: { day: string; minutes: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    out.push({ day: key, minutes: entries.filter((e) => e.day === key).reduce((a, e) => a + Math.max(0, e.minutes), 0) });
  }
  return out;
}

export function parsePractice(raw: string | null): PracticeEntry[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as PracticeEntry[];
    if (!Array.isArray(v)) return [];
    return v.filter((e) => e && /^\d{4}-\d{2}-\d{2}$/.test(e.day) && e.minutes > 0).slice(0, 500);
  } catch {
    return [];
  }
}
