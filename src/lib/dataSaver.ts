/**
 * Data Saver mode + app data counter (pure logic, tested).
 *
 * Choice rule: an explicit user choice always wins. With no choice,
 * the browser's Save-Data hint or a slow connection (2g / slow-2g)
 * turns Data Saver on — handy when roaming. Turning it off in
 * Settings stamps an explicit choice, so it stays off.
 */

export type ConnectionHints = {
  saveData?: boolean | null;
  effectiveType?: string | null;
};

export function effectiveDataSaver(choice: boolean | null | undefined, hints?: ConnectionHints | null): boolean {
  if (choice !== null && choice !== undefined) return choice;
  if (hints?.saveData) return true;
  const t = (hints?.effectiveType ?? "").toLowerCase();
  return t === "slow-2g" || t === "2g";
}

/** Read live connection hints (Save-Data / effectiveType) when available. */
export function connectionHints(): ConnectionHints {
  if (typeof navigator === "undefined") return {};
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return { saveData: c?.saveData ?? null, effectiveType: c?.effectiveType ?? null };
}

/** Poll interval multiplier: background checks run far less often in Data Saver. */
export function saverPollMs(baseMs: number, saver: boolean): number {
  return saver ? Math.max(baseMs * 4, 5 * 60_000) : baseMs;
}

/**
 * Version-check poll (1.43.0 ping pass): the /api/version check is pure
 * overhead when nothing changed, and realtime release announces already
 * cover the fast path — so under Data Saver it backs off to at least
 * 15 minutes (6× the web base), half the chatter of the old 4× rule.
 */
export function versionPollMs(baseMs: number, saver: boolean): number {
  return saver ? Math.max(baseMs * 6, 15 * 60_000) : baseMs;
}

/** Cap requested image width in Data Saver (avatars/banners/thumbs). */
export function saverImageWidth(width: number, saver: boolean): number {
  return saver ? Math.min(width, 480) : width;
}

/** Upload compression target edge in Data Saver. */
export function saverUploadEdge(edge: number, saver: boolean): number {
  return saver ? Math.min(edge, 1280) : edge;
}

// ── data counter ────────────────────────────────────────────────────

export type DataUsage = {
  /** local calendar day (YYYY-MM-DD) the today counter belongs to */
  day: string;
  todayBytes: number;
  totalBytes: number;
};

export function dayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function emptyUsage(now = new Date()): DataUsage {
  return { day: dayKey(now), todayBytes: 0, totalBytes: 0 };
}

/** Add measured bytes, rolling the today counter over at local midnight. */
export function addUsage(u: DataUsage, bytes: number, now = new Date()): DataUsage {
  const b = Number.isFinite(bytes) && bytes > 0 ? Math.round(bytes) : 0;
  const today = dayKey(now);
  const base = u.day === today ? u : { day: today, todayBytes: 0, totalBytes: u.totalBytes || 0 };
  return { day: today, todayBytes: base.todayBytes + b, totalBytes: base.totalBytes + b };
}

export function parseUsage(raw: string | null | undefined, now = new Date()): DataUsage {
  try {
    const j = raw ? (JSON.parse(raw) as Partial<DataUsage>) : null;
    if (!j || typeof j.day !== "string") return emptyUsage(now);
    return addUsage(
      { day: j.day, todayBytes: Math.max(0, Number(j.todayBytes) || 0), totalBytes: Math.max(0, Number(j.totalBytes) || 0) },
      0,
      now,
    );
  } catch {
    return emptyUsage(now);
  }
}

/** Bytes a resource timing entry actually transferred (0 when cached/opaque). */
export function entryBytes(e: { transferSize?: number; encodedBodySize?: number }): number {
  const t = Number(e.transferSize) || 0;
  if (t > 0) return t;
  // transferSize is 0 for cache hits and some cross-origin entries;
  // encodedBodySize is the closest honest fallback.
  return Math.max(0, Number(e.encodedBodySize) || 0);
}

export function formatBytes(bytes: number): string {
  const b = Math.max(0, Number(bytes) || 0);
  if (b < 1024) return `${Math.round(b)} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(b < 10 * 1024 ? 1 : 0)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(b < 10 * 1024 * 1024 ? 2 : 1)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
