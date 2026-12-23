/**
 * Quiet-hours window math (v1.66.0) — pure helpers, no imports, so they can
 * be unit-tested in node. A schedule is a minutes-of-day window on the
 * device's local clock; windows may wrap past midnight (22:00 → 07:00).
 */

export type QuietSchedule = { enabled: boolean; startMin: number; endMin: number };

/** Is `date` inside the schedule window? A zero-length window reads as "all day". */
export function inQuietWindow(schedule: QuietSchedule | undefined, date: Date): boolean {
  if (!schedule?.enabled) return false;
  const mins = date.getHours() * 60 + date.getMinutes();
  const { startMin, endMin } = schedule;
  if (startMin === endMin) return true;
  return startMin < endMin ? mins >= startMin && mins < endMin : mins >= startMin || mins < endMin;
}

/** Validate/clean an unknown stored value into a schedule (or null). */
export function cleanQuietSchedule(raw: unknown): QuietSchedule | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Partial<QuietSchedule>;
  const clamp = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(1439, Math.round(v))) : fallback);
  return { enabled: s.enabled === true, startMin: clamp(s.startMin, 22 * 60), endMin: clamp(s.endMin, 7 * 60) };
}
