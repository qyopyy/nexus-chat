// The rules behind the gallery's small pictures and its bin (snapThumbs.ts, SnapGallery.tsx). Pure: no DOM, no network.

/** Pixels on a side: a third of an iPhone's width, sharp on its screen. */
export const SNAP_THUMB = 360;
/** About 20 MB of them at most; the ones made longest ago go first. */
export const SNAP_THUMB_MAX = 1000;

/** The square out of the middle that fills a tile. */
export function coverCrop(w: number, h: number): { x: number; y: number; side: number } | null {
  const side = Math.floor(Math.min(w, h));
  if (!(side >= 1)) return null;
  return { x: Math.floor((w - side) / 2), y: Math.floor((h - side) / 2), side };
}

/** Which small pictures stay: this person's, and of those the newest `max`. */
export function keepOf<T extends { id: string; owner: string; at: number }>(rows: readonly T[], owner: string | null, max = SNAP_THUMB_MAX): { keep: string[]; drop: string[] } {
  const mine = rows.filter((r) => owner !== null && r.owner === owner).sort((a, b) => b.at - a.at);
  const keep = mine.slice(0, max).map((r) => r.id);
  const on = new Set(keep);
  return { keep, drop: rows.filter((r) => !on.has(r.id)).map((r) => r.id) };
}

/** "Deleted. 12 days left", for a snap in the bin. */
export function binLabel(daysLeft: number): string {
  if (daysLeft <= 0) return "Goes today";
  return `${daysLeft} day${daysLeft === 1 ? "" : "s"} left`;
}

/** What the bar says after a delete. */
export const deletedText = (n: number, canUndo: boolean): string => `${n === 1 ? "1 snap" : `${n} snaps`} deleted${canUndo ? "" : " for good"}`;
