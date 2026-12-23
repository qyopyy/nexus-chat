/**
 * New-user cohort chart math (slate 2026-12-23) — buckets daily signup
 * counts (from the admin_activity RPC, the same rows AdminOps uses) into
 * Monday-start weekly cohorts for an SVG bar chart. Signups are real;
 * per-cohort first-message conversion is NOT derivable from daily
 * aggregates (messages aren't attributed per user per day), so this lib
 * deliberately produces no conversion number — the panel marks it
 * unavailable rather than inventing one.
 */

export type SignupDay = { day: string; signups: number };

export type WeekCohort = {
  /** ISO date (YYYY-MM-DD) of the Monday starting this cohort week */
  weekStart: string;
  label: string;
  signups: number;
  /** days of data inside this week (the current week is usually partial) */
  days: number;
};

function mondayOf(d: Date): Date {
  const out = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = out.getUTCDay(); // 0 = Sunday
  const shift = dow === 0 ? -6 : 1 - dow;
  out.setUTCDate(out.getUTCDate() + shift);
  return out;
}

function iso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Bucket daily signups into weekly cohorts, oldest first. */
export function weeklyCohorts(days: readonly SignupDay[], maxWeeks = 12): WeekCohort[] {
  const byWeek = new Map<string, WeekCohort>();
  for (const row of days) {
    const t = Date.parse(row.day);
    if (!Number.isFinite(t)) continue;
    const monday = mondayOf(new Date(t));
    const key = iso(monday);
    const cur = byWeek.get(key) ?? {
      weekStart: key,
      label: monday.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }),
      signups: 0,
      days: 0,
    };
    cur.signups += Math.max(0, Number(row.signups) || 0);
    cur.days += 1;
    byWeek.set(key, cur);
  }
  return [...byWeek.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart)).slice(-maxWeeks);
}

export type ChartBar = { x: number; y: number; w: number; h: number };

/** Bar geometry for an SVG chart of `width`×`height`, baseline at bottom. */
export function chartBars(values: readonly number[], width: number, height: number, gap = 4): ChartBar[] {
  if (values.length === 0 || width <= 0 || height <= 0) return [];
  const max = Math.max(1, ...values);
  const slot = width / values.length;
  const w = Math.max(1, slot - gap);
  return values.map((v, i) => {
    const h = Math.max(v > 0 ? 2 : 0, Math.round((Math.max(0, v) / max) * height));
    return { x: Math.round(i * slot + gap / 2), y: height - h, w: Math.round(w), h };
  });
}

/** Week-over-week change in signups, % — null when there's no prior week. */
export function cohortTrend(cohorts: readonly WeekCohort[]): number | null {
  if (cohorts.length < 2) return null;
  const prev = cohorts[cohorts.length - 2].signups;
  const last = cohorts[cohorts.length - 1].signups;
  if (prev <= 0) return null;
  return Math.round(((last - prev) / prev) * 100);
}
