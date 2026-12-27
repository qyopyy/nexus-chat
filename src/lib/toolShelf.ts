// The Music tab's tool shelf: finding a tool by what it is called, keeping
// favourites first, and remembering the last few that were opened. Plain
// functions; the shelf itself is kept on the device by the screen that uses it.

export interface ShelfTool {
  id: string;
  label: string;
  sub: string;
}

/** The tools whose name or description has every word of `q` in it, in their own order. Everything when `q` is empty. */
export function findTools<T extends ShelfTool>(tools: readonly T[], q: string): T[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...tools];
  return tools.filter((t) => {
    const hay = `${t.label} ${t.sub}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** Pinned tools first, in the order they were pinned; then the rest, in their own order. */
export function shelfOrder<T extends { id: string }>(tools: readonly T[], pinned: readonly string[]): T[] {
  const first = pinned.map((id) => tools.find((t) => t.id === id)).filter((t): t is T => !!t);
  return [...first, ...tools.filter((t) => !pinned.includes(t.id))];
}

/** Pin a tool, or take the pin off. At most `max` are kept: a new pin beyond that pushes the oldest out. */
export function togglePin(pinned: readonly string[], id: string, max = 6): string[] {
  return pinned.includes(id) ? pinned.filter((x) => x !== id) : [...pinned, id].slice(-max);
}

/** Note that a tool was opened: it goes to the front of the recent ones, once, and only the last `max` are kept. */
export function noteUse(recent: readonly string[], id: string, max = 3): string[] {
  return [id, ...recent.filter((x) => x !== id)].slice(0, max);
}

/** A stored list of ids as one the shelf can use: only known tools, each once, at most `max`. */
export function cleanIds(raw: unknown, known: readonly string[], max: number): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const v of raw) if (typeof v === "string" && known.includes(v) && !out.includes(v)) out.push(v);
  return out.slice(0, max);
}
