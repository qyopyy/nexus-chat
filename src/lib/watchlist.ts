/**
 * Staff watchlist (1.98.0) — members staff want to keep an eye on,
 * shown in Admin → Ops with their open-report counts and last-seen.
 * Device-local like the other staff notes (no watchlist table exists),
 * and labelled as such in the UI.
 */

export type WatchEntry = { userId: string; note: string; at: number };

const KEY = "nexus:admin:watchlist";
const CAP = 100;

export function parseWatchlist(raw: string | null): WatchEntry[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    const out: WatchEntry[] = [];
    for (const item of v) {
      if (!item || typeof item !== "object") continue;
      const r = item as Record<string, unknown>;
      if (typeof r.userId !== "string" || !r.userId) continue;
      out.push({
        userId: r.userId,
        note: typeof r.note === "string" ? r.note.slice(0, 200) : "",
        at: typeof r.at === "number" && Number.isFinite(r.at) ? r.at : 0,
      });
    }
    return out.slice(0, CAP);
  } catch {
    return [];
  }
}

export function loadWatchlist(): WatchEntry[] {
  try {
    return parseWatchlist(localStorage.getItem(KEY));
  } catch {
    return [];
  }
}

export function saveWatchlist(list: readonly WatchEntry[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, CAP)));
  } catch {
    /* private mode — the watchlist just won't persist */
  }
}

/** Add (or refresh) a watch entry; newest first. */
export function addWatch(list: readonly WatchEntry[], entry: WatchEntry): WatchEntry[] {
  return [entry, ...list.filter((w) => w.userId !== entry.userId)].slice(0, CAP);
}

export function removeWatch(list: readonly WatchEntry[], userId: string): WatchEntry[] {
  return list.filter((w) => w.userId !== userId);
}

export const isWatched = (list: readonly WatchEntry[], userId: string): boolean => list.some((w) => w.userId === userId);
