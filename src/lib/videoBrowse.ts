// Browsing the Videos tab: the order videos are listed in, a filter by
// length, what is worth carrying on with, and a pick at random. Plain
// functions over whatever list the tab already has.

export type VideoSort = "new" | "views" | "long" | "short";
export type VideoLength = "any" | "short" | "mid" | "long";
export const VIDEO_SORTS: readonly { id: VideoSort; label: string }[] = [
  { id: "new", label: "Newest" },
  { id: "views", label: "Most viewed" },
  { id: "long", label: "Longest" },
  { id: "short", label: "Shortest" },
];
export const VIDEO_LENGTHS: readonly { id: VideoLength; label: string }[] = [
  { id: "any", label: "Any length" },
  { id: "short", label: "Under 4 min" },
  { id: "mid", label: "4 to 20 min" },
  { id: "long", label: "Over 20 min" },
];

interface Listed {
  views: number;
  duration: number | null;
  published_at?: string | null;
  created_at: string;
}

const when = (v: Listed) => Date.parse(v.published_at ?? v.created_at) || 0;

/** The list in another order. Videos that tie keep the order they came in; a video of unknown length goes last when sorting by length. */
export function sortVideos<T extends Listed>(list: readonly T[], mode: VideoSort): T[] {
  const at = new Map(list.map((v, i) => [v, i]));
  const by = (f: (v: T) => number) => [...list].sort((a, b) => f(b) - f(a) || (at.get(a) ?? 0) - (at.get(b) ?? 0));
  if (mode === "views") return by((v) => v.views);
  if (mode === "long") return by((v) => v.duration ?? -1);
  if (mode === "short") return by((v) => (v.duration === null ? -Infinity : -v.duration));
  return by(when);
}

/** Only the videos of the asked length. A video of unknown length is listed under "any" alone. */
export function byLength<T extends Listed>(list: readonly T[], len: VideoLength): T[] {
  if (len === "any") return [...list];
  return list.filter((v) => v.duration !== null && (len === "short" ? v.duration < 240 : len === "mid" ? v.duration >= 240 && v.duration <= 1200 : v.duration > 1200));
}

/** The next choice after `now` in a list of choices, round to the first again: what a tap on a chip moves to. */
export function nextOf<T>(choices: readonly { id: T }[], now: T): T {
  const i = choices.findIndex((c) => c.id === now);
  return choices[(i + 1) % choices.length].id;
}

/** One entry of the watch history: which video, when, how far in (seconds), and how long the video is when that is known. */
export interface Watched {
  id: string;
  at: number;
  t: number;
  d?: number;
}

/** What is worth carrying on with: started (ten seconds in) and not nearly over (more than fifteen seconds and a twentieth still to go). Newest first, at most `max`. */
export function resumable(hist: readonly Watched[], max = 8): Watched[] {
  return hist
    .filter((h) => h.t >= 10 && typeof h.d === "number" && h.d > 0 && h.d - h.t > Math.max(15, h.d * 0.05))
    .sort((a, b) => b.at - a.at)
    .slice(0, max);
}

/** How much of the video has been watched, 0 to 1. */
export function watchedShare(h: Watched): number {
  return h.d && h.d > 0 ? Math.max(0, Math.min(1, h.t / h.d)) : 0;
}

/** The history with this video's place in it brought up to date and moved to the front; at most 200 entries. */
export function withProgress(hist: readonly Watched[], id: string, t: number, d: number, now: number): Watched[] {
  const entry: Watched = { id, at: now, t: Math.max(0, Math.floor(t)), ...(Number.isFinite(d) && d > 0 ? { d: Math.floor(d) } : {}) };
  return [entry, ...hist.filter((h) => h.id !== id)].slice(0, 200);
}

/** One of the list, by chance; null when it is empty. */
export function pickOne<T>(list: readonly T[], rnd: () => number = Math.random): T | null {
  return list.length ? list[Math.min(list.length - 1, Math.floor(rnd() * list.length))] : null;
}
