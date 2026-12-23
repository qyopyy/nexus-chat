/**
 * Download history (1.61.0) — a device-local record of files saved through
 * the central saveFile helpers, so the Downloads panel can show what was
 * saved, when, how big it was, and re-save URL-backed items.
 *
 * Honest scope: this is a history of saves made on THIS device through
 * Nexus (not the browser's own download list, which web pages cannot read).
 */

export type DownloadRecord = {
  id: string;
  name: string;
  bytes: number | null;
  /** present when the item can be re-downloaded from a URL */
  url: string | null;
  at: number;
  result: string;
};

const KEY = "nexus.downloads.history.v1";
const MAX = 100;

export function parseDownloadHistory(raw: string | null): DownloadRecord[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    const out: DownloadRecord[] = [];
    for (const r of v as Record<string, unknown>[]) {
      if (r && typeof r.name === "string" && typeof r.at === "number") {
        out.push({
          id: typeof r.id === "string" ? r.id : `${r.at}-${r.name}`,
          name: r.name,
          bytes: typeof r.bytes === "number" ? r.bytes : null,
          url: typeof r.url === "string" ? r.url : null,
          at: r.at,
          result: typeof r.result === "string" ? r.result : "saved",
        });
      }
    }
    return out.slice(0, MAX);
  } catch {
    return [];
  }
}

export function loadDownloadHistory(): DownloadRecord[] {
  try {
    return parseDownloadHistory(localStorage.getItem(KEY));
  } catch {
    return [];
  }
}

export function recordDownload(rec: Omit<DownloadRecord, "id" | "at">, at = Date.now()): DownloadRecord[] {
  const next = [{ ...rec, id: `${at}-${Math.random().toString(36).slice(2, 8)}`, at }, ...loadDownloadHistory()].slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* quota / private mode */
  }
  return next;
}

export function clearDownloadHistory(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export function downloadTotals(rows: readonly DownloadRecord[]): { count: number; bytes: number; unknownSizes: number } {
  let bytes = 0;
  let unknown = 0;
  for (const r of rows) {
    if (typeof r.bytes === "number") bytes += r.bytes;
    else unknown += 1;
  }
  return { count: rows.length, bytes, unknownSizes: unknown };
}
