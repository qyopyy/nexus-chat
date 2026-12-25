/** Power Desk studio batch — budget, habits, focus, invoice, tempo, key, rollout. Pure logic, local-first, no network. */



// ── Shared helpers ───────────────────────────────────────────────────────────
export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));
export const round2 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
const round1 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 10) / 10;
const pct = (part: number, whole: number) => (whole > 0 ? round1((part / whole) * 100) : 0);

export function fmtMoney(n: number, currency = "€"): string {
  const v = round2(n);
  const sign = v < 0 ? "-" : "";
  return `${sign}${currency}${Math.abs(v).toFixed(2)}`;
}

/** Local-calendar ISO date (YYYY-MM-DD) for a Date, default now. */
export function todayIso(d = new Date()): string {
  const pad = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
export function isIsoDate(s: string): boolean {
  if (!ISO_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Add days to an ISO date using UTC math (month/year/leap safe). Invalid input is returned unchanged. */
export function addDays(iso: string, days: number): string {
  if (!isIsoDate(iso)) return iso;
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Math.trunc(days));
  return d.toISOString().slice(0, 10);
}

/** Whole days from a to b (b - a). NaN-safe: invalid dates give 0. */
export function diffDays(a: string, b: string): number {
  if (!isIsoDate(a) || !isIsoDate(b)) return 0;
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** The n ISO dates ending at `endIso` (inclusive), oldest first. */
export function lastNDays(endIso: string, n = 7): string[] {
  return Array.from({ length: Math.max(0, n) }, (_, i) => addDays(endIso, i - (n - 1)));
}

// ── 1. Budget planner ────────────────────────────────────────────────────────
export type BudgetKind = "income" | "expense";
export type BudgetBucket = "needs" | "wants" | "savings";
export type BudgetEntry = { id: string; name: string; amount: number; category: string; kind: BudgetKind };

export const BUDGET_CATEGORIES: { name: string; bucket: BudgetBucket }[] = [
  { name: "Housing", bucket: "needs" },
  { name: "Food", bucket: "needs" },
  { name: "Transport", bucket: "needs" },
  { name: "Bills & utilities", bucket: "needs" },
  { name: "Health", bucket: "needs" },
  { name: "Eating out", bucket: "wants" },
  { name: "Fun", bucket: "wants" },
  { name: "Gear", bucket: "wants" },
  { name: "Subscriptions", bucket: "wants" },
  { name: "Savings & investing", bucket: "savings" },
  { name: "Other", bucket: "wants" },
];

export function budgetBucket(category: string): BudgetBucket {
  return BUDGET_CATEGORIES.find((c) => c.name === category)?.bucket ?? "wants";
}

export function budgetStats(entries: BudgetEntry[], savingsBalance = 0) {
  const clean = entries.map((e) => ({ ...e, amount: Math.max(0, Number.isFinite(e.amount) ? e.amount : 0) }));
  const income = round2(clean.filter((e) => e.kind === "income").reduce((s, e) => s + e.amount, 0));
  const expenses = round2(clean.filter((e) => e.kind === "expense").reduce((s, e) => s + e.amount, 0));
  const net = round2(income - expenses);
  const byCategory = new Map<string, number>();
  for (const e of clean) if (e.kind === "expense") byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amount);
  const categoryShares = [...byCategory.entries()]
    .map(([category, total]) => ({
      category,
      bucket: budgetBucket(category),
      total: round2(total),
      pctOfExpenses: pct(total, expenses),
      pctOfIncome: pct(total, income),
    }))
    .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category));
  const buckets: Record<BudgetBucket, number> = { needs: 0, wants: 0, savings: 0 };
  for (const e of clean) if (e.kind === "expense") buckets[budgetBucket(e.category)] += e.amount;
  // Money left over at month end counts towards the savings side of 50/30/20.
  const savedTotal = round2(buckets.savings + Math.max(0, net));
  const rule = {
    needsPct: pct(buckets.needs, income),
    wantsPct: pct(buckets.wants, income),
    savingsPct: pct(savedTotal, income),
    needsTarget: round2(income * 0.5),
    wantsTarget: round2(income * 0.3),
    savingsTarget: round2(income * 0.2),
    needsOk: income > 0 && pct(buckets.needs, income) <= 50,
    wantsOk: income > 0 && pct(buckets.wants, income) <= 30,
    savingsOk: income > 0 && pct(savedTotal, income) >= 20,
  };
  return {
    income,
    expenses,
    net,
    /** Share of income left after all planned spending (savings entries included as spending). */
    savingsRatePct: income > 0 ? round1((net / income) * 100) : 0,
    categoryShares,
    buckets: { needs: round2(buckets.needs), wants: round2(buckets.wants), savings: round2(buckets.savings) },
    rule,
    rulePasses: rule.needsOk && rule.wantsOk && rule.savingsOk,
    /** Months the current savings balance covers planned monthly spending. */
    runwayMonths: expenses > 0 ? round1(Math.max(0, savingsBalance) / expenses) : null,
  };
}

export function budgetText(entries: BudgetEntry[], savingsBalance = 0, currency = "€"): string {
  const s = budgetStats(entries, savingsBalance);
  const lines = [
    `💶 Monthly budget`,
    `Income ${fmtMoney(s.income, currency)} · Spending ${fmtMoney(s.expenses, currency)} · Left ${fmtMoney(s.net, currency)} (${s.savingsRatePct}% of income)`,
    `50/30/20 — needs ${s.rule.needsPct}% ${s.rule.needsOk ? "✅" : "⚠️"} · wants ${s.rule.wantsPct}% ${s.rule.wantsOk ? "✅" : "⚠️"} · savings ${s.rule.savingsPct}% ${s.rule.savingsOk ? "✅" : "⚠️"}`,
    ...s.categoryShares.map((c) => `• ${c.category}: ${fmtMoney(c.total, currency)} (${c.pctOfExpenses}% of spending)`),
  ];
  if (s.runwayMonths !== null) lines.push(`Runway: ${s.runwayMonths} months on ${fmtMoney(savingsBalance, currency)} saved`);
  return lines.join("\n");
}

// ── 2. Habit tracker ─────────────────────────────────────────────────────────
export type Habit = { id: string; name: string; days: string[] };

export function toggleHabitDay(habit: Habit, iso: string): Habit {
  const set = new Set(habit.days.filter(isIsoDate));
  if (set.has(iso)) set.delete(iso);
  else if (isIsoDate(iso)) set.add(iso);
  return { ...habit, days: [...set].sort() };
}

/** Consecutive days ending today — or yesterday, so an unchecked today doesn't break the streak yet. */
export function currentStreak(days: string[], today: string): number {
  const set = new Set(days);
  let cursor = set.has(today) ? today : addDays(today, -1);
  if (!set.has(cursor)) return 0;
  let streak = 0;
  while (set.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function bestStreak(days: string[]): number {
  const sorted = [...new Set(days.filter(isIsoDate))].sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of sorted) {
    run = prev !== null && diffDays(prev, d) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

export function habitStats(habit: Habit, today: string) {
  const week = lastNDays(today, 7);
  const set = new Set(habit.days);
  const weekDone = week.filter((d) => set.has(d)).length;
  return {
    current: currentStreak(habit.days, today),
    best: bestStreak(habit.days),
    weekDone,
    weekPct: Math.round((weekDone / 7) * 100),
    total: set.size,
    doneToday: set.has(today),
  };
}

export function habitsSummary(habits: Habit[], today: string) {
  const stats = habits.map((h) => habitStats(h, today));
  return {
    count: habits.length,
    doneToday: stats.filter((s) => s.doneToday).length,
    avgWeekPct: stats.length ? Math.round(stats.reduce((s, x) => s + x.weekPct, 0) / stats.length) : 0,
    bestCurrent: stats.reduce((m, s) => Math.max(m, s.current), 0),
  };
}

// ── 3. Focus timer (Pomodoro) ────────────────────────────────────────────────
export type FocusKind = "focus" | "break";
export type FocusSession = { id: string; date: string; minutes: number; label: string; kind: FocusKind };
export const FOCUS_PRESETS: { label: string; minutes: number; kind: FocusKind }[] = [
  { label: "Focus 25", minutes: 25, kind: "focus" },
  { label: "Break 5", minutes: 5, kind: "break" },
  { label: "Focus 50", minutes: 50, kind: "focus" },
  { label: "Break 10", minutes: 10, kind: "break" },
];

/** Timestamp-based remaining seconds — immune to interval drift. */
export function remainingSeconds(endAtMs: number, nowMs: number): number {
  return Math.max(0, Math.ceil((endAtMs - nowMs) / 1000));
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (x: number) => String(x).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

export function focusStats(sessions: FocusSession[], today: string) {
  const focus = sessions.filter((s) => s.kind === "focus");
  const week = new Set(lastNDays(today, 7));
  const sum = (list: FocusSession[]) => round1(list.reduce((t, s) => t + Math.max(0, s.minutes || 0), 0));
  const activeDays = [...new Set(focus.map((s) => s.date))];
  return {
    todayMinutes: sum(focus.filter((s) => s.date === today)),
    todaySessions: focus.filter((s) => s.date === today).length,
    weekMinutes: sum(focus.filter((s) => week.has(s.date))),
    totalMinutes: sum(focus),
    totalSessions: focus.length,
    streakDays: currentStreak(activeDays, today),
  };
}

// ── 4. Gig invoice calculator ────────────────────────────────────────────────
export type InvoiceInput = {
  client: string;
  date: string;
  description: string;
  fee: number;
  travel: number;
  hours: number;
  taxPct: number;
  depositPct: number;
  currency?: string;
};

export function invoiceCalc(input: InvoiceInput) {
  const fee = Math.max(0, input.fee || 0);
  const travel = Math.max(0, input.travel || 0);
  const hours = Math.max(0, input.hours || 0);
  const taxPct = clamp(input.taxPct || 0, 0, 100);
  const depositPct = clamp(input.depositPct || 0, 0, 100);
  const subtotal = round2(fee + travel);
  const taxSetAside = round2((subtotal * taxPct) / 100);
  const deposit = round2((subtotal * depositPct) / 100);
  return {
    fee: round2(fee),
    travel: round2(travel),
    subtotal,
    taxPct,
    taxSetAside,
    net: round2(subtotal - taxSetAside),
    depositPct,
    deposit,
    balanceDue: round2(subtotal - deposit),
    perHour: hours > 0 ? round2(subtotal / hours) : null,
    netPerHour: hours > 0 ? round2((subtotal - taxSetAside) / hours) : null,
  };
}

/** The gig invoice as a real PDF (1.98.0) — same numbers as invoiceText, laid out with the shared Pdf builder.
 *  The Pdf module is imported lazily: it pulls extensionless sub-imports that only the
 *  bundler resolves, so a static import would break this module's node --test suite. */
export async function buildInvoicePdf(input: InvoiceInput, issuer: string): Promise<Uint8Array> {
  const { Pdf } = await import("./pdf.ts");
  const c = invoiceCalc(input);
  const cur = input.currency ?? "€";
  const pdf = new Pdf({ title: `Invoice${input.client.trim() ? ` — ${input.client.trim()}` : ""}`, author: issuer || "Nexus Power Desk" });
  pdf.footer = `Invoice generated with Nexus Power Desk${issuer ? ` · ${issuer}` : ""}`;
  pdf.h1("Invoice");
  if (issuer) pdf.para(`From: ${issuer}`, { size: 11 });
  if (input.client.trim()) pdf.para(`Bill to: ${input.client.trim()}`, { size: 11 });
  if (input.date) pdf.para(`Date: ${input.date}`, { size: 11 });
  if (input.description.trim()) pdf.para(`For: ${input.description.trim()}`, { size: 11 });
  pdf.rule(10);
  const rows: string[][] = [
    ["Performance fee", fmtMoney(c.fee, cur)],
    ...(c.travel > 0 ? [["Travel", fmtMoney(c.travel, cur)]] : []),
    ["Total", fmtMoney(c.subtotal, cur)],
  ];
  if (c.deposit > 0) {
    rows.push([`Deposit (${c.depositPct}%)`, fmtMoney(c.deposit, cur)]);
    rows.push(["Balance on the day", fmtMoney(c.balanceDue, cur)]);
  } else {
    rows.push(["Balance due", fmtMoney(c.balanceDue, cur)]);
  }
  pdf.table(rows, { widths: [360, 140], size: 11 });
  pdf.para("Thank you!", { size: 11, gap: 14 });
  return pdf.output();
}

export function invoiceText(input: InvoiceInput): string {
  const c = invoiceCalc(input);
  const cur = input.currency ?? "€";
  const lines = [
    `INVOICE${input.client.trim() ? ` — ${input.client.trim()}` : ""}`,
    ...(input.date ? [`Date: ${input.date}`] : []),
    ...(input.description.trim() ? [`For: ${input.description.trim()}`] : []),
    ``,
    `Performance fee: ${fmtMoney(c.fee, cur)}`,
  ];
  if (c.travel > 0) lines.push(`Travel: ${fmtMoney(c.travel, cur)}`);
  lines.push(`Total: ${fmtMoney(c.subtotal, cur)}`);
  if (c.deposit > 0) lines.push(`Deposit (${c.depositPct}%): ${fmtMoney(c.deposit, cur)} — balance on the day: ${fmtMoney(c.balanceDue, cur)}`);
  else lines.push(`Balance due: ${fmtMoney(c.balanceDue, cur)}`);
  lines.push(``, `Thank you!`);
  return lines.join("\n");
}

// ── 5. Tap tempo & delay calculator ──────────────────────────────────────────
export const TAP_GAP_MS = 2000;

/** Append a tap; a gap longer than gapMs starts a fresh sequence. Keeps the last 16 taps. */
export function nextTaps(prev: number[], nowMs: number, gapMs = TAP_GAP_MS): number[] {
  const last = prev[prev.length - 1];
  if (last === undefined || nowMs - last > gapMs || nowMs <= last) return [nowMs];
  return [...prev, nowMs].slice(-16);
}

/** BPM from tap timestamps, ignoring anything before the last long gap. Null until 2 usable taps. */
export function bpmFromTaps(timestamps: number[], gapMs = TAP_GAP_MS): number | null {
  const sorted = [...timestamps].filter(Number.isFinite).sort((a, b) => a - b);
  let start = 0;
  for (let i = 1; i < sorted.length; i++) if (sorted[i] - sorted[i - 1] > gapMs) start = i;
  const taps = sorted.slice(start);
  if (taps.length < 2) return null;
  const span = taps[taps.length - 1] - taps[0];
  if (span <= 0) return null;
  return round1((60000 * (taps.length - 1)) / span);
}

export function delayTimes(bpm: number) {
  const safe = clamp(bpm || 0, 20, 400);
  const quarter = 60000 / safe;
  const row = (label: string, ms: number) => ({ label, ms: round1(ms), hz: round2(1000 / ms) });
  return {
    bpm: safe,
    rows: [
      row("1/4 note", quarter),
      row("1/8 note", quarter / 2),
      row("Dotted 1/8", quarter * 0.75),
      row("1/16 note", quarter / 4),
      row("1/8 triplet", quarter / 3),
      row("1/4 triplet", (quarter * 2) / 3),
      row("Dotted 1/4", quarter * 1.5),
      row("1/2 note", quarter * 2),
    ],
    /** A 1/64-note pre-delay keeps the dry signal clear of the reverb wash. */
    reverbPreDelayMs: round1(quarter / 16),
    reverbDecayHintMs: Math.round(quarter * 4),
  };
}

export function delayText(bpm: number): string {
  const d = delayTimes(bpm);
  return [
    `⏱️ ${d.bpm} BPM delay times`,
    ...d.rows.map((r) => `${r.label}: ${r.ms} ms (${r.hz} Hz)`),
    `Reverb pre-delay: ${d.reverbPreDelayMs} ms · decay ≈ ${d.reverbDecayHintMs} ms (1 bar)`,
  ].join("\n");
}

// ── 6. Key & chords explorer ─────────────────────────────────────────────────
export type KeyMode = "major" | "minor";
export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
const MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11];
const MINOR_STEPS = [0, 2, 3, 5, 7, 8, 10]; // natural minor
const MAJOR_DEGREES = ["I", "ii", "iii", "IV", "V", "vi", "vii°"];
const MINOR_DEGREES = ["i", "ii°", "III", "iv", "v", "VI", "VII"];
const MAJOR_QUALITIES = ["", "m", "m", "", "", "m", "dim"];
const MINOR_QUALITIES = ["m", "dim", "", "m", "m", "", ""];

/** Pitch class 0–11 for a note name like "F#", "Bb" or "e". Null if unrecognised. */
export function rootPc(name: string): number | null {
  const m = /^([A-Ga-g])([#b♯♭]?)$/.exec(name.trim());
  if (!m) return null;
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1].toUpperCase() as "C"];
  const acc = m[2] === "#" || m[2] === "♯" ? 1 : m[2] === "b" || m[2] === "♭" ? -1 : 0;
  return ((base + acc) % 12 + 12) % 12;
}

export function scaleNotes(root: number, mode: KeyMode): string[] {
  const steps = mode === "major" ? MAJOR_STEPS : MINOR_STEPS;
  return steps.map((s) => NOTE_NAMES[(((root + s) % 12) + 12) % 12]);
}

export function diatonicChords(root: number, mode: KeyMode) {
  const degrees = mode === "major" ? MAJOR_DEGREES : MINOR_DEGREES;
  const qualities = mode === "major" ? MAJOR_QUALITIES : MINOR_QUALITIES;
  return scaleNotes(root, mode).map((note, i) => ({
    degree: degrees[i],
    root: note,
    quality: qualities[i],
    name: `${note}${qualities[i]}`,
  }));
}

/** Camelot wheel code, e.g. C major = 8B, A minor = 8A. */
export function camelotCode(root: number, mode: KeyMode): string {
  const majorRoot = mode === "major" ? root : root + 3; // relative major
  const fifths = (((majorRoot % 12) + 12) % 12 * 7) % 12;
  const number = ((7 + fifths) % 12) + 1;
  return `${number}${mode === "major" ? "B" : "A"}`;
}

/** Harmonically compatible Camelot codes: itself, ±1 on the wheel, and the relative major/minor. */
export function compatibleCamelot(code: string): string[] {
  const m = /^(\d{1,2})([AB])$/.exec(code);
  if (!m) return [];
  const n = Number(m[1]);
  const letter = m[2];
  const wrap = (x: number) => ((x - 1 + 12) % 12) + 1;
  return [`${n}${letter}`, `${wrap(n - 1)}${letter}`, `${wrap(n + 1)}${letter}`, `${n}${letter === "A" ? "B" : "A"}`];
}

const PROGRESSIONS: Record<KeyMode, { name: string; degrees: number[] }[]> = {
  major: [
    { name: "Pop anthem", degrees: [0, 4, 5, 3] }, // I–V–vi–IV
    { name: "Sensitive", degrees: [5, 3, 0, 4] }, // vi–IV–I–V
    { name: "50s doo-wop", degrees: [0, 5, 3, 4] }, // I–vi–IV–V
    { name: "Jazz turnaround", degrees: [1, 4, 0] }, // ii–V–I
  ],
  minor: [
    { name: "Andalusian-ish lift", degrees: [0, 5, 2, 6] }, // i–VI–III–VII
    { name: "Dark loop", degrees: [0, 6, 5, 6] }, // i–VII–VI–VII
    { name: "Minor groove", degrees: [0, 3, 0, 4] }, // i–iv–i–v
    { name: "Epic rise", degrees: [0, 5, 3, 6] }, // i–VI–iv–VII
  ],
};

export function keyInfo(root: number, mode: KeyMode) {
  const pc = ((Math.trunc(root) % 12) + 12) % 12;
  const chords = diatonicChords(pc, mode);
  const camelot = camelotCode(pc, mode);
  const relativePc = mode === "major" ? (pc + 9) % 12 : (pc + 3) % 12;
  return {
    root: NOTE_NAMES[pc],
    rootPc: pc,
    mode,
    label: `${NOTE_NAMES[pc]} ${mode}`,
    scale: scaleNotes(pc, mode),
    chords,
    camelot,
    compatible: compatibleCamelot(camelot),
    relative: `${NOTE_NAMES[relativePc]} ${mode === "major" ? "minor" : "major"}`,
    progressions: PROGRESSIONS[mode].map((p) => ({
      name: p.name,
      roman: p.degrees.map((d) => chords[d].degree).join(" – "),
      chords: p.degrees.map((d) => chords[d].name),
    })),
  };
}

export function keyText(root: number, mode: KeyMode): string {
  const k = keyInfo(root, mode);
  return [
    `🎹 ${k.label} · Camelot ${k.camelot} (mixes with ${k.compatible.join(", ")})`,
    `Scale: ${k.scale.join(" ")}`,
    `Chords: ${k.chords.map((c) => `${c.degree} ${c.name}`).join(" · ")}`,
    ...k.progressions.map((p) => `${p.name} (${p.roman}): ${p.chords.join(" → ")}`),
  ].join("\n");
}

// ── 7. Release rollout planner ───────────────────────────────────────────────
export const ROLLOUT_TEMPLATE: { id: string; offset: number; title: string; detail: string }[] = [
  { id: "pitch", offset: -28, title: "Pitch playlists & press", detail: "Submit to editorial playlists, send press/radio pitches with a private link." },
  { id: "teaser", offset: -21, title: "Teaser content", detail: "Post the first teaser clip and announce the release date." },
  { id: "presave", offset: -14, title: "Pre-save push", detail: "Share the pre-save link everywhere; pin it on every profile." },
  { id: "assets", offset: -7, title: "Final assets", detail: "Cover art, visualiser, lyrics, credits and short-form clips locked in." },
  { id: "links", offset: -1, title: "Check every link", detail: "Test smart links, store pages and scheduled posts end to end." },
  { id: "release", offset: 0, title: "Release day", detail: "Post the announcement, reply to comments, share to stories and chats." },
  { id: "recap", offset: 7, title: "Recap & thank-yous", detail: "Share first-week numbers, thank supporters, plan the next single." },
];

export type RolloutTask = {
  id: string;
  offset: number;
  label: string;
  title: string;
  detail: string;
  date: string;
  done: boolean;
  status: "done" | "overdue" | "today" | "upcoming";
  daysUntil: number;
};

export function rolloutPlan(releaseIso: string, doneIds: string[] = [], today = todayIso()): RolloutTask[] {
  if (!isIsoDate(releaseIso)) return [];
  const done = new Set(doneIds);
  return ROLLOUT_TEMPLATE.map((t) => {
    const date = addDays(releaseIso, t.offset);
    const daysUntil = diffDays(today, date);
    const isDone = done.has(t.id);
    return {
      ...t,
      label: t.offset === 0 ? "Release day" : t.offset < 0 ? `T${t.offset}` : `T+${t.offset}`,
      date,
      done: isDone,
      status: isDone ? "done" : daysUntil < 0 ? "overdue" : daysUntil === 0 ? "today" : "upcoming",
      daysUntil,
    } as RolloutTask;
  });
}

export function rolloutStats(plan: RolloutTask[]) {
  return {
    total: plan.length,
    done: plan.filter((t) => t.done).length,
    overdue: plan.filter((t) => t.status === "overdue").length,
    pct: plan.length ? Math.round((plan.filter((t) => t.done).length / plan.length) * 100) : 0,
    next: plan.find((t) => !t.done) ?? null,
  };
}

export function rolloutText(title: string, releaseIso: string, doneIds: string[] = [], today = todayIso()): string {
  const plan = rolloutPlan(releaseIso, doneIds, today);
  if (!plan.length) return "Pick a release date to generate the rollout plan.";
  return [
    `🚀 Release rollout — ${title.trim() || "Untitled"} (${releaseIso})`,
    ...plan.map((t) => `${t.done ? "☑" : "☐"} ${t.date} · ${t.label} — ${t.title}${t.status === "overdue" ? " ⚠️ overdue" : ""}`),
  ].join("\n");
}
