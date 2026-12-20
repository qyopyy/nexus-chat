/** Wump streaks — consecutive days with Wump activity (going live on the map, a check-in, or a saved visit). */

export type StreakStats = { current: number; longest: number; days: number };

const KEY = "nx.wump.streak.days";
/** Keep a bit over a year of day keys. */
const MAX_DAYS = 400;

export function dayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function dayKeyFromTime(t: number): string {
  return dayKey(new Date(t));
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isDayKey(day: unknown): day is string {
  if (typeof day !== "string" || !DAY_RE.test(day)) return false;
  const d = new Date(`${day}T12:00:00`);
  return !Number.isNaN(d.getTime()) && dayKey(d) === day;
}

function prevDay(key: string): string {
  const d = new Date(`${key}T12:00:00`);
  d.setDate(d.getDate() - 1);
  return dayKey(d);
}

function nextDay(key: string): string {
  const d = new Date(`${key}T12:00:00`);
  d.setDate(d.getDate() + 1);
  return dayKey(d);
}

/**
 * Current streak walks back from today (or yesterday — today may not have a
 * stamp yet without breaking the run). Longest streak scans every run start.
 */
export function streakStats(days: string[], today = dayKey(new Date())): StreakStats {
  const set = new Set(days.filter(isDayKey));
  let longest = 0;
  for (const d of set) {
    if (set.has(prevDay(d))) continue; // only count the first day of a run
    let n = 1;
    for (let cursor = nextDay(d); set.has(cursor); cursor = nextDay(cursor)) n++;
    if (n > longest) longest = n;
  }
  let current = 0;
  let cursor = set.has(today) ? today : prevDay(today);
  while (set.has(cursor)) {
    current++;
    cursor = prevDay(cursor);
  }
  return { current, longest, days: set.size };
}

export function streakCopy(current: number): string {
  if (current >= 100) return `${current} days in a row — Wump legend.`;
  if (current >= 30) return `${current}-day Wump streak. Unstoppable.`;
  if (current >= 7) return `${current} days in a row on Wump.`;
  if (current >= 3) return `${current}-day streak. Keep going.`;
  if (current >= 1) return "Streak started — check in tomorrow too.";
  return "Go live on the map to start a streak.";
}

export function readStreakDays(): string[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    const days = [...new Set(raw.filter(isDayKey))].sort().reverse();
    return days.slice(0, MAX_DAYS);
  } catch {
    return [];
  }
}

/** Stamp a day (defaults to today) and persist. Returns the stored day list, newest first. */
export function recordStreakDay(day = dayKey(new Date())): string[] {
  const days = readStreakDays();
  if (!isDayKey(day)) return days;
  const next = [day, ...days.filter((d) => d !== day)].slice(0, MAX_DAYS);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode */
  }
  return next;
}
