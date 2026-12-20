/** Games hub helpers — pure search / favourites / recents logic.
 *  No storage here: the caller persists the id lists (e.g. localStorage). */

export type GameSortMode = "featured" | "favorites" | "recent" | "az";

export type HubGame = { id: string; name: string; tag: string; desc: string };

/** Case-insensitive search over name/tag/desc. Every word in the query must
 *  match somewhere (words may match different fields). Empty query = all. */
export function filterGames<T extends HubGame>(games: T[], query: string): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...games];
  return games.filter((g) => {
    const haystack = `${g.name} ${g.tag} ${g.desc}`.toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
}

/** Add `id` to favourites, or remove it when already there. New favourites
 *  go to the front (most recently favourited first). */
export function toggleFavorite(favs: string[], id: string): string[] {
  return favs.includes(id) ? favs.filter((f) => f !== id) : [id, ...favs];
}

/** Record a play: `id` moves to the front, duplicates removed, list capped. */
export function pushRecent(recents: string[], id: string, cap = 8): string[] {
  return [id, ...recents.filter((r) => r !== id)].slice(0, Math.max(0, cap));
}

/** Order games for a hub view. Stable: ties keep the original order.
 *  - "featured": original order, unchanged.
 *  - "favorites": ONLY favourited games, most recently favourited first
 *    (i.e. in `favs` order).
 *  - "recent": ONLY games in `recents`, most recently played first
 *    (i.e. in `recents` order).
 *  - "az": by name when the entries carry one, otherwise by id.
 *  Ids in favs/recents that don't match a game are ignored. */
export function sortGames<T extends { id: string }>(
  games: T[],
  favs: string[],
  recents: string[],
  mode: GameSortMode,
): T[] {
  switch (mode) {
    case "favorites": {
      const rank = new Map(favs.map((id, i) => [id, i]));
      return games
        .filter((g) => rank.has(g.id))
        .sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
    }
    case "recent": {
      const rank = new Map(recents.map((id, i) => [id, i]));
      return games
        .filter((g) => rank.has(g.id))
        .sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
    }
    case "az":
      return [...games].sort((a, b) => {
        const an = (a as { name?: string }).name ?? a.id;
        const bn = (b as { name?: string }).name ?? b.id;
        return an.localeCompare(bn);
      });
    case "featured":
    default:
      return [...games];
  }
}
