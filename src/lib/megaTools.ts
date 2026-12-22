/**
 * Mega tools logic — unit converter (+ history), pomodoro session log,
 * per-game play streaks and call speaking totals. Pure logic plus guarded
 * localStorage helpers, same style as activityStreak.ts.
 */

/* ── unit converter ────────────────────────────────────────────────── */

export type UnitDef = { id: string; label: string; /** to base unit */ factor: number; offset?: number };
export type UnitCategory = { id: string; label: string; base: string; units: UnitDef[] };

export const UNIT_CATEGORIES: UnitCategory[] = [
  {
    id: "length", label: "Length", base: "m",
    units: [
      { id: "mm", label: "Millimetres", factor: 0.001 },
      { id: "cm", label: "Centimetres", factor: 0.01 },
      { id: "m", label: "Metres", factor: 1 },
      { id: "km", label: "Kilometres", factor: 1000 },
      { id: "in", label: "Inches", factor: 0.0254 },
      { id: "ft", label: "Feet", factor: 0.3048 },
      { id: "mi", label: "Miles", factor: 1609.344 },
    ],
  },
  {
    id: "mass", label: "Weight", base: "kg",
    units: [
      { id: "g", label: "Grams", factor: 0.001 },
      { id: "kg", label: "Kilograms", factor: 1 },
      { id: "oz", label: "Ounces", factor: 0.028349523125 },
      { id: "lb", label: "Pounds", factor: 0.45359237 },
    ],
  },
  {
    id: "temp", label: "Temperature", base: "c",
    units: [
      { id: "c", label: "Celsius", factor: 1 },
      { id: "f", label: "Fahrenheit", factor: 1 },
      { id: "k", label: "Kelvin", factor: 1 },
    ],
  },
  {
    id: "volume", label: "Volume", base: "l",
    units: [
      { id: "ml", label: "Millilitres", factor: 0.001 },
      { id: "l", label: "Litres", factor: 1 },
      { id: "cup", label: "Cups (US)", factor: 0.2365882365 },
      { id: "gal", label: "Gallons (US)", factor: 3.785411784 },
    ],
  },
  {
    id: "speed", label: "Speed", base: "mps",
    units: [
      { id: "mps", label: "m/s", factor: 1 },
      { id: "kmh", label: "km/h", factor: 1000 / 3600 },
      { id: "mph", label: "mph", factor: 0.44704 },
      { id: "kn", label: "Knots", factor: 0.514444 },
    ],
  },
  {
    id: "data", label: "Data", base: "mb",
    units: [
      { id: "kb", label: "KB", factor: 0.001 },
      { id: "mb", label: "MB", factor: 1 },
      { id: "gb", label: "GB", factor: 1000 },
      { id: "tb", label: "TB", factor: 1_000_000 },
    ],
  },
];

export function convertUnit(categoryId: string, value: number, fromId: string, toId: string): number | null {
  if (!Number.isFinite(value)) return null;
  const cat = UNIT_CATEGORIES.find((c) => c.id === categoryId);
  if (!cat) return null;
  const from = cat.units.find((u) => u.id === fromId);
  const to = cat.units.find((u) => u.id === toId);
  if (!from || !to) return null;
  if (categoryId === "temp") {
    const c = fromId === "c" ? value : fromId === "f" ? ((value - 32) * 5) / 9 : value - 273.15;
    return toId === "c" ? c : toId === "f" ? (c * 9) / 5 + 32 : c + 273.15;
  }
  return (value * from.factor) / to.factor;
}

export function formatConverted(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  const v = abs !== 0 && (abs >= 1e12 || abs < 1e-6) ? n.toExponential(4) : String(Math.round(n * 1e6) / 1e6);
  return v;
}

export type ConvertHistoryEntry = { text: string; at: number };

export function pushConvertHistory(list: readonly ConvertHistoryEntry[], entry: ConvertHistoryEntry, cap = 20): ConvertHistoryEntry[] {
  return [entry, ...list.filter((e) => e.text !== entry.text)].slice(0, cap);
}

export function parseHistory<T extends { at: number }>(raw: string | null, cap: number): T[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter((x): x is T => !!x && typeof x === "object" && typeof (x as T).at === "number").slice(0, cap);
  } catch {
    return [];
  }
}

const CONVERT_KEY = "nexus:mega:convert-history";

export function loadConvertHistory(): ConvertHistoryEntry[] {
  try {
    return parseHistory<ConvertHistoryEntry>(localStorage.getItem(CONVERT_KEY), 20);
  } catch {
    return [];
  }
}

export function saveConvertHistory(list: ConvertHistoryEntry[]): void {
  try {
    localStorage.setItem(CONVERT_KEY, JSON.stringify(list.slice(0, 20)));
  } catch {
    /* ignore */
  }
}

/* ── pomodoro session log ──────────────────────────────────────────── */

export type PomodoroSession = { startedAt: number; minutes: number; kind: "focus" | "break"; completed: boolean; at: number };

export function focusMinutesOn(sessions: readonly PomodoroSession[], dayStartMs: number): number {
  const dayEnd = dayStartMs + 86_400_000;
  return sessions
    .filter((s) => s.kind === "focus" && s.completed && s.at >= dayStartMs && s.at < dayEnd)
    .reduce((n, s) => n + s.minutes, 0);
}

export function focusStreakDays(sessions: readonly PomodoroSession[]): number {
  const days = new Set(
    sessions.filter((s) => s.kind === "focus" && s.completed).map((s) => {
      const d = new Date(s.at);
      return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    }),
  );
  let streak = 0;
  const cursor = new Date();
  // today counts if done; otherwise start counting from yesterday
  const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  if (!days.has(key(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (days.has(key(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

const POMO_KEY = "nexus:mega:pomodoro-log";

export function loadPomodoroLog(): PomodoroSession[] {
  try {
    return parseHistory<PomodoroSession>(localStorage.getItem(POMO_KEY), 200);
  } catch {
    return [];
  }
}

export function savePomodoroLog(list: PomodoroSession[]): void {
  try {
    localStorage.setItem(POMO_KEY, JSON.stringify(list.slice(0, 200)));
  } catch {
    /* ignore */
  }
}

/* ── per-game play streaks ─────────────────────────────────────────── */

export type PlayStreak = { lastDay: string | null; current: number; longest: number };
export type PlayStreakMap = Record<string, PlayStreak>;
export const EMPTY_PLAY_STREAK: PlayStreak = { lastDay: null, current: 0, longest: 0 };

export function dayKeyOf(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function dayDiffOf(a: string, b: string): number {
  const pa = Date.parse(`${a}T12:00:00`);
  const pb = Date.parse(`${b}T12:00:00`);
  if (Number.isNaN(pa) || Number.isNaN(pb)) return 0;
  return Math.round((pb - pa) / 86_400_000);
}

export function recordPlayDay(state: PlayStreak, day: string): PlayStreak {
  if (state.lastDay === day) return state;
  if (!state.lastDay) return { lastDay: day, current: 1, longest: Math.max(1, state.longest) };
  const gap = dayDiffOf(state.lastDay, day);
  if (gap <= 0) return state;
  const current = gap === 1 ? state.current + 1 : 1;
  return { lastDay: day, current, longest: Math.max(state.longest, current) };
}

export function playStreakNow(state: PlayStreak, day: string): number {
  if (!state.lastDay) return 0;
  return dayDiffOf(state.lastDay, day) <= 1 ? state.current : 0;
}

export function parsePlayStreaks(raw: string | null): PlayStreakMap {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as Record<string, Partial<PlayStreak>>;
    const out: PlayStreakMap = {};
    for (const [id, s] of Object.entries(v)) {
      if (s && typeof s.current === "number" && typeof s.longest === "number") {
        out[id] = { lastDay: typeof s.lastDay === "string" ? s.lastDay : null, current: s.current, longest: s.longest };
      }
    }
    return out;
  } catch {
    return {};
  }
}

const PLAY_KEY = "nexus:mega:game-streaks";

export function loadPlayStreaks(): PlayStreakMap {
  try {
    return parsePlayStreaks(localStorage.getItem(PLAY_KEY));
  } catch {
    return {};
  }
}

export function recordGamePlay(gameId: string): PlayStreakMap {
  const map = loadPlayStreaks();
  const next = { ...map, [gameId]: recordPlayDay(map[gameId] ?? EMPTY_PLAY_STREAK, dayKeyOf(new Date())) };
  try {
    localStorage.setItem(PLAY_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

/* ── call speaking totals ──────────────────────────────────────────── */

export type SpeakingTotals = Record<string, number>; // userId -> ms spoken

export function addSpeaking(totals: SpeakingTotals, userId: string, ms: number): SpeakingTotals {
  if (ms <= 0) return totals;
  return { ...totals, [userId]: (totals[userId] ?? 0) + ms };
}

export function topSpeaker(totals: SpeakingTotals): { userId: string; ms: number } | null {
  let best: { userId: string; ms: number } | null = null;
  for (const [userId, ms] of Object.entries(totals)) {
    if (!best || ms > best.ms) best = { userId, ms };
  }
  return best;
}

export function formatTalkTime(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}
