/**
 * Storage growth forecast (slate 2026-12-23) — a deliberately simple,
 * honest linear projection: take the current Drive total (from the
 * admin_storage_breakdown / overview RPCs) and, when a previous snapshot
 * was saved on this device, the growth between the two points. No curve
 * fitting, no invented plan quota: the quota is an input staff type in,
 * and without it the panel shows growth per day only. The reference
 * deadline is the Supabase plan-quota restriction date, 2027-01-08.
 */

export const QUOTA_DEADLINE_MS = Date.parse("2027-01-08T00:00:00Z");

export type StorageSnapshot = { at: number; bytes: number };

const LS_KEY = "nexus.storageSnapshot.v1";
const DAY_MS = 86_400_000;

export function loadSnapshot(): StorageSnapshot | null {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) ?? "null") as unknown;
    if (!raw || typeof raw !== "object") return null;
    const r = raw as Record<string, unknown>;
    if (typeof r.at !== "number" || typeof r.bytes !== "number" || !(r.bytes >= 0)) return null;
    return { at: r.at, bytes: r.bytes };
  } catch {
    return null;
  }
}

export function saveSnapshot(s: StorageSnapshot): void {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(s));
  } catch {
    /* device storage unavailable */
  }
}

export type Forecast = {
  /** bytes/day between the snapshot and now; null with <1h between points */
  growthPerDay: number | null;
  /** days until the quota is hit at the current growth rate; null when
   *  the quota is unset, growth is unknown, or growth is not positive */
  daysToQuota: number | null;
  /** projected total bytes on the deadline date; null without growth */
  projectedAtDeadline: number | null;
  /** whole days from `now` to the 2027-01-08 deadline (can be negative) */
  daysToDeadline: number;
  note: string;
};

export function forecast(input: {
  currentBytes: number;
  previous: StorageSnapshot | null;
  quotaBytes: number | null;
  now: number;
  deadlineMs?: number;
}): Forecast {
  const deadline = input.deadlineMs ?? QUOTA_DEADLINE_MS;
  const daysToDeadline = Math.floor((deadline - input.now) / DAY_MS);
  let growthPerDay: number | null = null;
  if (input.previous && input.now > input.previous.at) {
    const days = (input.now - input.previous.at) / DAY_MS;
    if (days >= 1 / 24) growthPerDay = (input.currentBytes - input.previous.bytes) / days;
  }
  let daysToQuota: number | null = null;
  if (growthPerDay !== null && growthPerDay > 0 && input.quotaBytes !== null && input.quotaBytes > input.currentBytes) {
    daysToQuota = (input.quotaBytes - input.currentBytes) / growthPerDay;
  }
  const projectedAtDeadline =
    growthPerDay !== null ? Math.max(0, Math.round(input.currentBytes + growthPerDay * Math.max(0, (deadline - input.now) / DAY_MS))) : null;
  const note =
    growthPerDay === null
      ? "Only one snapshot so far — save today's total and come back later for a growth rate. A single point can't project anything honestly."
      : growthPerDay <= 0
        ? "Storage is flat or shrinking between snapshots, so no quota-hit date can be projected."
        : input.quotaBytes === null
          ? "Growth rate only — enter the plan quota to get a days-to-quota estimate. Nexus doesn't know your plan's quota, so it isn't guessed."
          : daysToQuota === null
            ? "Current total is already at or above the quota you entered."
            : `At ${growthPerDay > 0 ? "the current growth rate" : "—"}, the quota is reached in about ${Math.ceil(daysToQuota)} days.`;
  return { growthPerDay, daysToQuota, projectedAtDeadline, daysToDeadline, note };
}
