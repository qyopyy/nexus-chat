/**
 * Pure helpers for the staff moderation queue (Admin Ops → Reports):
 * the 24-hour response target Apple/Google expect for UGC reports, and the
 * repeat-offender badge (3+ unresolved reports against the same account).
 * Kept free of Supabase/React so the queue maths is unit-testable.
 */

export type ReportLike = {
  id: number;
  target_user: string | null;
  status: "open" | "resolved" | "dismissed" | string;
  created_at: string;
};

/** Store-review target: act on UGC reports within 24 hours. */
export const REPORT_SLA_MS = 24 * 60 * 60 * 1000;

/** Accounts with at least this many unresolved reports get flagged in the queue. */
export const REPEAT_OFFENDER_THRESHOLD = 3;

export function openReports<T extends ReportLike>(reports: readonly T[]): T[] {
  return reports.filter((r) => r.status === "open");
}

/** Age of the oldest unresolved report in ms, or null when the queue is clear. */
export function oldestOpenAgeMs(reports: readonly ReportLike[], now: number = Date.now()): number | null {
  let oldest: number | null = null;
  for (const r of reports) {
    if (r.status !== "open") continue;
    const t = new Date(r.created_at).getTime();
    if (Number.isNaN(t)) continue;
    if (oldest === null || t < oldest) oldest = t;
  }
  return oldest === null ? null : Math.max(0, now - oldest);
}

export type QueueHealth = {
  openCount: number;
  oldestAgeMs: number | null;
  /** true when the oldest unresolved report is past the response target */
  breached: boolean;
  /** ms left before the oldest report breaches (negative when breached) */
  msToBreach: number | null;
};

export function queueHealth(reports: readonly ReportLike[], now: number = Date.now(), slaMs: number = REPORT_SLA_MS): QueueHealth {
  const open = openReports(reports);
  const age = oldestOpenAgeMs(reports, now);
  return {
    openCount: open.length,
    oldestAgeMs: age,
    breached: age !== null && age > slaMs,
    msToBreach: age === null ? null : slaMs - age,
  };
}

/** Unresolved-report counts per reported user, highest first. */
export function openCountsByTarget(reports: readonly ReportLike[]): { userId: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const r of reports) {
    if (r.status !== "open" || !r.target_user) continue;
    counts.set(r.target_user, (counts.get(r.target_user) ?? 0) + 1);
  }
  return [...counts.entries()].map(([userId, count]) => ({ userId, count })).sort((a, b) => b.count - a.count);
}

/** Users at/over the repeat-offender threshold among unresolved reports. */
export function repeatOffenders(reports: readonly ReportLike[], threshold: number = REPEAT_OFFENDER_THRESHOLD): { userId: string; count: number }[] {
  return openCountsByTarget(reports).filter((x) => x.count >= threshold);
}

/** "12m", "3h 05m", "2d 4h" — compact age label for the queue header. */
export function formatAge(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return "—";
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ${String(mins % 60).padStart(2, "0")}m`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h`;
}
