/**
 * 999 Studio — autosave history (nightly 2026-12-27).
 *
 * Every autosave of a project also drops a snapshot into a small
 * per-project ring (the last 10). Restoring a snapshot is just
 * loading that project JSON again — the current state is pushed
 * first, so a restore is itself undoable. Snapshots are project
 * JSON only; recorded takes live in IndexedDB and are shared, which
 * the history UI states plainly.
 *
 * Pure ring logic + a localStorage adapter — unit-testable.
 */

export type DawSnapshot = {
  /** epoch ms the snapshot was taken */
  at: number;
  /** Project name at snapshot time (renames don't rewrite history). */
  name: string;
  /** The full project JSON, as stored by dawStore. */
  project: string;
};

export const MAX_SNAPSHOTS = 10;
const KEY_PREFIX = "nexus.daw.history.v1:";

export function historyKey(projectId: string): string {
  return `${KEY_PREFIX}${projectId}`;
}

/** Push a snapshot onto the ring; the oldest falls off past the cap. Identical consecutive snapshots collapse. */
export function pushSnapshot(list: DawSnapshot[], snap: DawSnapshot, cap = MAX_SNAPSHOTS): DawSnapshot[] {
  const last = list[list.length - 1];
  if (last && last.project === snap.project) return list;
  const next = [...list, snap];
  return next.length > cap ? next.slice(next.length - cap) : next;
}

export function parseSnapshots(raw: string | null | undefined): DawSnapshot[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((s): s is DawSnapshot => !!s && typeof s === "object" && typeof (s as DawSnapshot).project === "string" && typeof (s as DawSnapshot).at === "number")
      .map((s) => ({ at: s.at, name: typeof s.name === "string" ? s.name.slice(0, 80) : "Project", project: s.project }))
      .slice(-MAX_SNAPSHOTS);
  } catch {
    return [];
  }
}

export function loadSnapshots(projectId: string): DawSnapshot[] {
  try {
    return parseSnapshots(localStorage.getItem(historyKey(projectId)));
  } catch {
    return [];
  }
}

export function recordSnapshot(projectId: string, name: string, projectJson: string, now = Date.now()): DawSnapshot[] {
  const next = pushSnapshot(loadSnapshots(projectId), { at: now, name, project: projectJson });
  try {
    localStorage.setItem(historyKey(projectId), JSON.stringify(next));
  } catch {
    /* quota/private mode — history is best-effort */
  }
  return next;
}

export function clearSnapshots(projectId: string): void {
  try {
    localStorage.removeItem(historyKey(projectId));
  } catch {
    /* ignore */
  }
}

/** "Today 14:03" / "Yesterday 09:12" / "Dec 24, 18:40" style label for a snapshot row. */
export function snapshotLabel(at: number, now = Date.now()): string {
  const d = new Date(at);
  const today = new Date(now);
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  const sameDay = d.toDateString() === today.toDateString();
  const y = new Date(now - 86_400_000);
  if (sameDay) return `Today ${hm}`;
  if (d.toDateString() === y.toDateString()) return `Yesterday ${hm}`;
  return `${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })}, ${hm}`;
}
