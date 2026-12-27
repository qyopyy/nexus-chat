/**
 * Folder unread badges (nightly 2026-12-27).
 *
 * Chat folders shipped in the Dec 23 slate, but the folder chips
 * never showed how much unread is waiting inside them. These pure
 * helpers total a folder's unread from the chat store's unread map —
 * muted conversations don't count, matching the app-wide badge rule.
 *
 * Pure module — no imports — unit-testable.
 */

export type FolderLike = { id: string; conversationIds: string[] };

/** Unread total for one folder; muted chats are excluded when a muted set is given. */
export function folderUnread(folder: FolderLike, unread: Record<string, number>, muted?: ReadonlySet<string> | null): number {
  let total = 0;
  for (const id of folder.conversationIds) {
    if (muted?.has(id)) continue;
    const n = unread[id];
    if (typeof n === "number" && n > 0) total += n;
  }
  return total;
}

/** Map of folder id → unread total, only for folders with unread > 0. */
export function folderUnreadMap(folders: FolderLike[], unread: Record<string, number>, muted?: ReadonlySet<string> | null): Map<string, number> {
  const out = new Map<string, number>();
  for (const f of folders) {
    const n = folderUnread(f, unread, muted);
    if (n > 0) out.set(f.id, n);
  }
  return out;
}

/** Badge label: counts past 99 collapse to "99+". */
export function badgeLabel(n: number): string {
  return n > 99 ? "99+" : String(Math.max(0, Math.floor(n)));
}
