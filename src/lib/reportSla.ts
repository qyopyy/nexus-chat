/**
 * Report SLA math (slate 2026-12-23) — pure analysis over the staff
 * reports queue rows (the `reports` table shape from adminTools). Every
 * number is derived from the rows handed in; anything the rows can't
 * support comes back null so the panel can show "—" instead of a guess.
 */

export type SlaReportRow = {
  status: "open" | "resolved" | "dismissed" | string;
  reason: string;
  created_at: string;
  resolved_at: string | null;
};

export type ReasonBar = { reason: string; total: number; open: number };

export type SlaStats = {
  total: number;
  open: number;
  resolved: number;
  dismissed: number;
  /** age of the oldest open report in ms, or null when nothing is open */
  oldestOpenAgeMs: number | null;
  /** % of resolved reports closed within 24h of creation; null when no
   *  resolved row carries a resolved_at timestamp to measure from */
  within24hPct: number | null;
  /** resolved rows that had a usable resolved_at (the SLA sample size) */
  slaSample: number;
  byReason: ReasonBar[];
};

const DAY_MS = 86_400_000;

export function slaStats(rows: readonly SlaReportRow[], now: number): SlaStats {
  let open = 0;
  let resolved = 0;
  let dismissed = 0;
  let oldestOpen: number | null = null;
  let slaSample = 0;
  let within = 0;
  const reasons = new Map<string, ReasonBar>();
  for (const r of rows) {
    const bar = reasons.get(r.reason) ?? { reason: r.reason, total: 0, open: 0 };
    bar.total += 1;
    const created = Date.parse(r.created_at);
    if (r.status === "open") {
      open += 1;
      bar.open += 1;
      if (Number.isFinite(created)) oldestOpen = oldestOpen === null ? created : Math.min(oldestOpen, created);
    } else if (r.status === "resolved") {
      resolved += 1;
      const resAt = r.resolved_at ? Date.parse(r.resolved_at) : NaN;
      if (Number.isFinite(created) && Number.isFinite(resAt)) {
        slaSample += 1;
        if (resAt - created <= DAY_MS) within += 1;
      }
    } else if (r.status === "dismissed") {
      dismissed += 1;
    }
    reasons.set(r.reason, bar);
  }
  return {
    total: rows.length,
    open,
    resolved,
    dismissed,
    oldestOpenAgeMs: oldestOpen === null ? null : Math.max(0, now - oldestOpen),
    within24hPct: slaSample > 0 ? Math.round((within / slaSample) * 100) : null,
    slaSample,
    byReason: [...reasons.values()].sort((a, b) => b.open - a.open || b.total - a.total || a.reason.localeCompare(b.reason)),
  };
}

/** Human age for the dashboard: "3h", "2d 4h", "—" for null. */
export function ageText(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return "—";
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${Math.max(1, mins)}m`;
  const h = Math.floor(mins / 60);
  if (h < 48) return `${h}h`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}
