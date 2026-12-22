/** Games hub Daily Challenge (1.42.0) — one featured game per day, same for
 *  everyone, with an on-device play streak. Pure date math; the hub persists
 *  the played-days list. */

export const CHALLENGE_ROTATION = [
  "wordgrid", "sudoku", "flood", "stacker", "picross", "wordforge", "typerush",
  "gems", "flowlink", "circuit", "hangman", "bubbles", "reversi", "echo",
] as const;

export function dayKeyOf(date = new Date()): string {
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${m}-${d}`;
}

export function challengeFor(date = new Date()): { gameId: string; dayKey: string } {
  const start = Date.UTC(date.getFullYear(), 0, 0);
  const today = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const dayOfYear = Math.floor((today - start) / 86_400_000);
  return { gameId: CHALLENGE_ROTATION[dayOfYear % CHALLENGE_ROTATION.length]!, dayKey: dayKeyOf(date) };
}

/** Record today as played; returns the cleaned, de-duplicated day list. */
export function markPlayed(days: string[], date = new Date()): string[] {
  const key = dayKeyOf(date);
  const set = new Set(days.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)));
  set.add(key);
  return [...set].sort();
}

/** Consecutive-day streak ending today (or yesterday, if today isn't played yet). */
export function challengeStreak(days: string[], date = new Date()): number {
  const set = new Set(days);
  const cursor = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (!set.has(dayKeyOf(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (set.has(dayKeyOf(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function playedToday(days: string[], date = new Date()): boolean {
  return days.includes(dayKeyOf(date));
}
