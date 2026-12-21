/**
 * Daily activity streak — pure day math plus a tiny localStorage record.
 * A streak continues when the last active day is today or yesterday; any
 * longer gap resets the current streak to 1 on the next active day.
 */

export type StreakState = { lastDay: string | null; current: number; longest: number };

export const EMPTY_STREAK: StreakState = { lastDay: null, current: 0, longest: 0 };
const KEY = "nexus:activity-streak";

/** Local calendar day key, e.g. 2026-12-21. */
export function dayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Whole days between two day keys (b - a). */
export function dayDiff(a: string, b: string): number {
  const pa = Date.parse(`${a}T12:00:00`);
  const pb = Date.parse(`${b}T12:00:00`);
  if (Number.isNaN(pa) || Number.isNaN(pb)) return 0;
  return Math.round((pb - pa) / 86_400_000);
}

/** Fold an active day into the streak. Same day is a no-op. */
export function recordDay(state: StreakState, day: string): StreakState {
  if (state.lastDay === day) return state;
  if (!state.lastDay) return { lastDay: day, current: 1, longest: Math.max(1, state.longest) };
  const gap = dayDiff(state.lastDay, day);
  if (gap <= 0) return state;
  const current = gap === 1 ? state.current + 1 : 1;
  return { lastDay: day, current, longest: Math.max(state.longest, current) };
}

/** Current streak as of `day` — 0 when the streak has lapsed. */
export function streakNow(state: StreakState, day: string): number {
  if (!state.lastDay) return 0;
  const gap = dayDiff(state.lastDay, day);
  return gap <= 1 ? state.current : 0;
}

export function parseStreak(raw: string | null): StreakState {
  if (!raw) return EMPTY_STREAK;
  try {
    const v = JSON.parse(raw) as Partial<StreakState>;
    if (typeof v.current !== "number" || typeof v.longest !== "number") return EMPTY_STREAK;
    return { lastDay: typeof v.lastDay === "string" ? v.lastDay : null, current: v.current, longest: v.longest };
  } catch {
    return EMPTY_STREAK;
  }
}

/** Record today on this device and return the live streak count. Browser-only. */
export function touchActivityStreak(): StreakState {
  try {
    const next = recordDay(parseStreak(localStorage.getItem(KEY)), dayKey(new Date()));
    localStorage.setItem(KEY, JSON.stringify(next));
    return next;
  } catch {
    return EMPTY_STREAK;
  }
}

export function readActivityStreak(): StreakState {
  try {
    return parseStreak(localStorage.getItem(KEY));
  } catch {
    return EMPTY_STREAK;
  }
}
