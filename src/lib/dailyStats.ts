import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Protected daily stats for the 23:50 server report (HQ item 19).
 * Aggregates only — never message contents, emails or usernames.
 * Pure helpers live here so auth, day boundaries and shaping are testable;
 * the route (src/app/api/admin/daily-stats) does the Supabase queries.
 */

export const STATS_TIMEZONE = "Europe/Budapest";

export type StatsAuth =
  | { ok: true }
  | { ok: false; status: 401 | 503; error: string };

/** Bearer-token gate. Unconfigured token = 503, never public. */
export function checkStatsAuth(
  authorizationHeader: string | null,
  configuredToken: string | undefined,
): StatsAuth {
  const token = configuredToken?.trim();
  if (!token) {
    return { ok: false, status: 503, error: "stats token not configured" };
  }
  const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader ?? "");
  const presented = match?.[1]?.trim() ?? "";
  // Hash both sides so timingSafeEqual always compares equal-length buffers
  // and the comparison leaks neither length nor prefix.
  const a = createHash("sha256").update(presented).digest();
  const b = createHash("sha256").update(token).digest();
  if (!presented || !timingSafeEqual(a, b)) {
    return { ok: false, status: 401, error: "unauthorized" };
  }
  return { ok: true };
}

/** Today's date (YYYY-MM-DD) in Europe/Budapest. */
export function budapestToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: STATS_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function isValidStatsDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Offset (ms) of `timeZone` from UTC at instant `at`. */
function zoneOffsetMs(timeZone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/**
 * UTC instants bounding one Europe/Budapest calendar day: [start, end).
 * Handles CET/CEST (23h/25h DST days) via Intl offsets.
 */
export function budapestDayRange(date: string): { startUtc: string; endUtc: string } {
  const [y, m, d] = date.split("-").map(Number);
  const midnightUtcGuess = Date.UTC(y, m - 1, d);
  // Two passes settle the offset even when midnight sits near a DST switch.
  let start = midnightUtcGuess - zoneOffsetMs(STATS_TIMEZONE, new Date(midnightUtcGuess));
  start = midnightUtcGuess - zoneOffsetMs(STATS_TIMEZONE, new Date(start));
  const nextGuess = Date.UTC(y, m - 1, d + 1);
  let end = nextGuess - zoneOffsetMs(STATS_TIMEZONE, new Date(nextGuess));
  end = nextGuess - zoneOffsetMs(STATS_TIMEZONE, new Date(end));
  return { startUtc: new Date(start).toISOString(), endUtc: new Date(end).toISOString() };
}

export type TakedownRow = {
  id: string;
  status: string;
  created_at: string;
  updated_at: string;
};

export type DailyStats = {
  date: string;
  timezone: string;
  windowUtc: { start: string; end: string };
  /** Distinct users who sent a message, were seen on a device, or signed up that day. */
  activeUsers: number;
  activeBreakdown: { messageAuthors: number; devicesSeen: number | null; newSignups: number };
  newSignups: number;
  /** Messages created that day, including ones deleted later. */
  messagesSent: number;
  totalUsers: number | null;
  totalMessages: number | null;
  takedowns: {
    created: number;
    /** Notices updated that day that were created before that day. */
    updated: number;
    /** Status breakdown of notices created or updated that day. */
    byStatus: Record<string, number>;
  } | null;
  notes: string[];
};

export function shapeDailyStats(input: {
  date: string;
  windowUtc: { start: string; end: string };
  messageAuthorIds: string[];
  deviceUserIds: string[] | null;
  newSignupIds: string[];
  messagesSent: number;
  totalUsers: number | null;
  totalMessages: number | null;
  takedownRows: TakedownRow[] | null;
  notes?: string[];
}): DailyStats {
  const authors = new Set(input.messageAuthorIds.filter(Boolean));
  const devices = input.deviceUserIds ? new Set(input.deviceUserIds.filter(Boolean)) : null;
  const signups = new Set(input.newSignupIds.filter(Boolean));
  const active = new Set<string>([...authors, ...signups, ...(devices ?? [])]);

  let takedowns: DailyStats["takedowns"] = null;
  if (input.takedownRows) {
    const start = input.windowUtc.start;
    const byId = new Map<string, TakedownRow>();
    for (const row of input.takedownRows) byId.set(row.id, row);
    const rows = [...byId.values()];
    const created = rows.filter((r) => r.created_at >= start && r.created_at < input.windowUtc.end);
    const updated = rows.filter(
      (r) => r.updated_at >= start && r.updated_at < input.windowUtc.end && r.created_at < start,
    );
    const byStatus: Record<string, number> = {};
    for (const row of [...created, ...updated]) {
      byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
    }
    takedowns = { created: created.length, updated: updated.length, byStatus };
  }

  return {
    date: input.date,
    timezone: STATS_TIMEZONE,
    windowUtc: input.windowUtc,
    activeUsers: active.size,
    activeBreakdown: {
      messageAuthors: authors.size,
      devicesSeen: devices ? devices.size : null,
      newSignups: signups.size,
    },
    newSignups: signups.size,
    messagesSent: input.messagesSent,
    totalUsers: input.totalUsers,
    totalMessages: input.totalMessages,
    takedowns,
    notes: input.notes ?? [],
  };
}
