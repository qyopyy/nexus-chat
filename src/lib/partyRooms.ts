/**
 * Party rooms (1.52.0) — the watch-party queue model and the karaoke
 * sing-along session math. Pure logic; the apps render and (for parties)
 * share the queue through the existing Nexus Party code.
 */
import { activeLineIndex, parseLrc, type LyricLine } from "./genius.ts";

// ───────────────────────────── watch party ──────────────────────────────────

export type WatchItem = {
  id: string;
  url: string;
  title: string;
  addedBy: string;
  votes: number;
  addedAt: number;
};

export type Embed = { kind: "youtube" | "vimeo" | "file" | "link"; embedUrl: string | null };

/** Turn a pasted URL into an embeddable player URL where the platform allows it. */
export function parseWatchUrl(raw: string): Embed | null {
  const v = raw.trim();
  if (!v) return null;
  let u: URL;
  try {
    u = new URL(v.startsWith("http") ? v : `https://${v}`);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.replace(/^www\./, "");
  if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
    const id = u.searchParams.get("v");
    if (id && /^[A-Za-z0-9_-]{6,}$/.test(id)) return { kind: "youtube", embedUrl: `https://www.youtube-nocookie.com/embed/${id}` };
    const parts = u.pathname.split("/").filter(Boolean);
    if ((parts[0] === "shorts" || parts[0] === "live") && parts[1]) return { kind: "youtube", embedUrl: `https://www.youtube-nocookie.com/embed/${parts[1]}` };
    return { kind: "link", embedUrl: null };
  }
  if (host === "youtu.be") {
    const id = u.pathname.slice(1);
    if (/^[A-Za-z0-9_-]{6,}$/.test(id)) return { kind: "youtube", embedUrl: `https://www.youtube-nocookie.com/embed/${id}` };
    return { kind: "link", embedUrl: null };
  }
  if (host === "vimeo.com") {
    const id = u.pathname.split("/").filter(Boolean)[0];
    if (/^\d+$/.test(id ?? "")) return { kind: "vimeo", embedUrl: `https://player.vimeo.com/video/${id}` };
    return { kind: "link", embedUrl: null };
  }
  if (/\.(mp4|webm|mov|m4v)$/i.test(u.pathname)) return { kind: "file", embedUrl: u.toString() };
  return { kind: "link", embedUrl: null };
}

/** Queue order: the now-playing item is items[0]; the rest sort by votes then age. */
export function sortQueue(items: WatchItem[]): WatchItem[] {
  return [...items].sort((a, b) => b.votes - a.votes || a.addedAt - b.addedAt);
}

export function addToQueue(items: WatchItem[], item: WatchItem): WatchItem[] {
  if (items.some((i) => i.url === item.url)) return items;
  return [...items, item].slice(0, 50);
}

export function voteItem(items: WatchItem[], id: string, delta: 1 | -1): WatchItem[] {
  return items.map((i) => (i.id === id ? { ...i, votes: Math.max(0, i.votes + delta) } : i));
}

/** Advance: drop the finished head and return the new now-playing item. */
export function advanceQueue(items: WatchItem[]): { queue: WatchItem[]; now: WatchItem | null } {
  const sorted = sortQueue(items);
  const queue = sorted.slice(1);
  return { queue, now: queue[0] ?? null };
}

export function parseWatchItems(raw: string | null): WatchItem[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as WatchItem[];
    if (!Array.isArray(v)) return [];
    return v
      .filter((i) => i && typeof i.id === "string" && typeof i.url === "string")
      .slice(0, 50)
      .map((i) => ({
        id: i.id,
        url: String(i.url).slice(0, 500),
        title: String(i.title ?? "").slice(0, 120),
        addedBy: String(i.addedBy ?? "").slice(0, 60),
        votes: typeof i.votes === "number" ? Math.max(0, Math.floor(i.votes)) : 0,
        addedAt: typeof i.addedAt === "number" ? i.addedAt : 0,
      }));
  } catch {
    return [];
  }
}

// ─────────────────────────────── karaoke ────────────────────────────────────

export type KaraokeSong = { title: string; artist: string; lines: LyricLine[] };

export function parseKaraokeSong(lrc: string, title = "", artist = ""): KaraokeSong {
  const lines = parseLrc(lrc);
  return { title: title.trim().slice(0, 80), artist: artist.trim().slice(0, 80), lines };
}

/** Whose turn a line is in duet mode: even lines A, odd lines B. */
export function duetSinger(lineIndex: number): "A" | "B" {
  return lineIndex % 2 === 0 ? "A" : "B";
}

export function karaokeProgress(lines: LyricLine[], atSec: number): { index: number; total: number; done: boolean } {
  const index = activeLineIndex(lines, atSec);
  return { index, total: lines.length, done: lines.length > 0 && index >= lines.length - 1 && atSec > (lines[lines.length - 1].t ?? 0) + 4 };
}

/**
 * Sing-along score: taps land within ±1.2 s of a line start = perfect,
 * ±2.5 s = good. Returns 0..100 plus the counts.
 */
export function karaokeScore(lines: LyricLine[], tapsSec: number[]): { score: number; perfect: number; good: number; total: number } {
  const timed = lines.filter((l) => typeof l.t === "number") as { t: number }[];
  if (timed.length === 0) return { score: 0, perfect: 0, good: 0, total: 0 };
  let perfect = 0;
  let good = 0;
  const used = new Set<number>();
  for (const tap of tapsSec) {
    let best = -1;
    let bestDelta = Infinity;
    timed.forEach((l, i) => {
      if (used.has(i)) return;
      const d = Math.abs(l.t - tap);
      if (d < bestDelta) {
        bestDelta = d;
        best = i;
      }
    });
    if (best < 0) continue;
    if (bestDelta <= 1.2) {
      perfect++;
      used.add(best);
    } else if (bestDelta <= 2.5) {
      good++;
      used.add(best);
    }
  }
  const score = Math.round(((perfect + good * 0.5) / timed.length) * 100);
  return { score, perfect, good, total: timed.length };
}
