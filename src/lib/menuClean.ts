/** Cleaner home menu — grouping, search and pinned favourites.
 *  Pure helpers; HomeSidebar owns rendering and persistence. */

export type MenuItemDef = {
  id: string;
  label: string;
  group: "people" | "create" | "tools" | "play";
  keywords: string;
};
export const MENU_GROUPS: { id: MenuItemDef["group"]; label: string }[] = [
  { id: "people", label: "People" },
  { id: "create", label: "Create & share" },
  { id: "tools", label: "Tools" },
  { id: "play", label: "Play" },
];

export function filterMenuItems<T extends MenuItemDef>(items: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter((i) => `${i.label} ${i.keywords}`.toLowerCase().includes(q));
}

export function groupMenuItems<T extends MenuItemDef>(items: T[]) {
  return MENU_GROUPS.map((g) => ({ ...g, items: items.filter((i) => i.group === g.id) })).filter((g) => g.items.length > 0);
}

/** Pinned items first (in pin order), everything else keeps its group order. */
export function pinnedFirst<T extends MenuItemDef>(items: T[], pins: string[]): { pinned: T[]; rest: T[] } {
  const byId = new Map(items.map((i) => [i.id, i]));
  const pinned = pins.map((id) => byId.get(id)).filter((i): i is T => !!i);
  const pinnedIds = new Set(pinned.map((i) => i.id));
  return { pinned, rest: items.filter((i) => !pinnedIds.has(i.id)) };
}

export function togglePin(pins: string[], id: string, max = 6): string[] {
  if (pins.includes(id)) return pins.filter((p) => p !== id);
  return [...pins, id].slice(-max);
}

/** Recently used tools, most recent first, de-duplicated and capped. */
export function pushRecent(recents: string[], id: string, max = 4): string[] {
  return [id, ...recents.filter((r) => r !== id)].slice(0, max);
}
export function recentItems<T extends MenuItemDef>(items: T[], recents: string[], excludeIds: string[] = []): T[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  return recents.map((id) => byId.get(id)).filter((i): i is T => !!i && !excludeIds.includes(i.id));
}
