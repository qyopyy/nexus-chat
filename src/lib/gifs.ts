/**
 * GIF library (1.46.0) — Discord-style GIF picker for the composer.
 *
 * Pure logic + tiny localStorage helpers (favorites / recents). Sending a
 * GIF writes a `[gif:<https url>]` token into the message content — the
 * same bracket-token pattern as [jam:…] / [capsule:…] — and MessageBubble
 * renders it as an inline, pausable GIF card.
 *
 * Providers: the /api/gifs route answers live search when a provider key
 * is configured on the server (GIPHY_API_KEY, or GOOGLE_API_KEY +
 * GOOGLE_CSE_ID). With no key the picker still works: a built-in starter
 * pack plus paste-a-GIF-URL. Keys are NEVER read or hardcoded client-side.
 */

export type GifItem = {
  id: string;
  /** full animated GIF (or short mp4) URL */
  url: string;
  /** still/poster URL when the provider offers one; falls back to url */
  preview?: string;
  title: string;
  source: "giphy" | "google" | "starter" | "paste";
  width?: number;
  height?: number;
};

/** Message-content token, e.g. [gif:https://media.giphy.com/media/…/giphy.gif] */
export const GIF_RE = /\[gif:(https:\/\/[^\]\s]+)\]/;

export function gifMessageContent(url: string): string {
  return `[gif:${url}]`;
}

/** The GIF url carried by a message, or null when it isn't a GIF message. */
export function parseGifContent(content: string | null | undefined): string | null {
  if (!content) return null;
  const m = content.match(GIF_RE);
  return m ? m[1] : null;
}

/** Hosts whose direct media URLs are always acceptable GIF sources. */
export const GIF_MEDIA_HOSTS = [
  "media.giphy.com",
  "media0.giphy.com",
  "media1.giphy.com",
  "media2.giphy.com",
  "media3.giphy.com",
  "media4.giphy.com",
  "i.giphy.com",
  "media.tenor.com",
  "media1.tenor.com",
  "c.tenor.com",
];

const GIF_EXTS = [".gif", ".webp", ".mp4"];

/**
 * A URL may be sent as a GIF when it is https, carries no credentials,
 * is a sane length, and either lives on a known GIF media host or its
 * path ends in an animated-image extension.
 */
export function isValidGifUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const s = raw.trim();
  if (s.length < 12 || s.length > 1000) return false;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
  if (u.username || u.password) return false;
  const path = u.pathname.toLowerCase();
  if (GIF_EXTS.some((e) => path.endsWith(e))) return true;
  return GIF_MEDIA_HOSTS.includes(u.hostname.toLowerCase());
}

export type GifRenderMode = "play" | "poster";

/**
 * How a GIF message renders: reduced motion OR Data Saver OR an explicit
 * user pause → a still poster with a play overlay; otherwise it plays.
 */
export function gifRenderMode(opts: { reduceMotion?: boolean; dataSaver?: boolean; paused?: boolean }): GifRenderMode {
  return opts.reduceMotion || opts.dataSaver || opts.paused ? "poster" : "play";
}

export const GIF_CATEGORIES = ["Trending", "Reactions", "Cats", "Dogs", "Memes", "Gaming", "Music", "Sports", "Party", "Wow"] as const;

/**
 * Built-in starter pack — shown when no live provider is connected (and
 * as the picker's first paint). Direct Giphy CDN media URLs; a tile that
 * fails to load hides itself, so a dead entry never breaks the grid.
 */
export const STARTER_GIFS: GifItem[] = [
  { id: "starter-celebration", url: "https://media.giphy.com/media/feqkVgjJpYtjy/giphy.gif", title: "Celebration", source: "starter" },
  { id: "starter-typing-cat", url: "https://media.giphy.com/media/JIX9t2j0ZTN9S/giphy.gif", title: "Typing cat", source: "starter" },
  { id: "starter-mind-blown", url: "https://media.giphy.com/media/26ufdipQqU2lhNA4g/giphy.gif", title: "Mind blown", source: "starter" },
  { id: "starter-thumbs-up", url: "https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif", title: "Thumbs up", source: "starter" },
  { id: "starter-dance", url: "https://media.giphy.com/media/3o7aCSPqXE5C6T8tBC/giphy.gif", title: "Dance party", source: "starter" },
  { id: "starter-facepalm", url: "https://media.giphy.com/media/xT5LMHxhOfscxPfIfm/giphy.gif", title: "Facepalm", source: "starter" },
  { id: "starter-wave", url: "https://media.giphy.com/media/13HgwGsXF0aiGY/giphy.gif", title: "Wave hello", source: "starter" },
  { id: "starter-fire", url: "https://media.giphy.com/media/7rj2ZgttKZBIY/giphy.gif", title: "On fire", source: "starter" },
];

/** Local search over an already-loaded list (starter pack / cached results). */
export function filterGifs(list: GifItem[], query: string): GifItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  return list.filter((g) => g.title.toLowerCase().includes(q));
}

/* ── favorites + recents (device-local) ─────────────────────────────── */

const FAV_KEY = "nexus.gif.favorites";
const RECENT_KEY = "nexus.gif.recents";
export const GIF_RECENTS_MAX = 24;

function readList(key: string): GifItem[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const arr = JSON.parse(raw) as GifItem[];
    return Array.isArray(arr) ? arr.filter((g) => g && isValidGifUrl(g.url)) : [];
  } catch {
    return [];
  }
}

function writeList(key: string, list: GifItem[]) {
  try {
    localStorage.setItem(key, JSON.stringify(list.slice(0, 200)));
  } catch {
    /* storage unavailable */
  }
}

export function loadGifFavorites(): GifItem[] {
  return readList(FAV_KEY);
}

export function isGifFavorite(favs: GifItem[], url: string): boolean {
  return favs.some((g) => g.url === url);
}

/** Toggle a favorite; returns the new list (newest first). */
export function toggleGifFavorite(favs: GifItem[], gif: GifItem): GifItem[] {
  const next = isGifFavorite(favs, gif.url) ? favs.filter((g) => g.url !== gif.url) : [gif, ...favs];
  writeList(FAV_KEY, next);
  return next;
}

export function loadGifRecents(): GifItem[] {
  return readList(RECENT_KEY);
}

/** Push a sent GIF to the front of recents (deduped, capped). */
export function pushGifRecent(recents: GifItem[], gif: GifItem): GifItem[] {
  const next = [gif, ...recents.filter((g) => g.url !== gif.url)].slice(0, GIF_RECENTS_MAX);
  writeList(RECENT_KEY, next);
  return next;
}

export type GifTab = "trending" | "favorites" | "recents";

/** Which list a picker tab shows. */
export function gifsForTab(tab: GifTab, pools: { trending: GifItem[]; favorites: GifItem[]; recents: GifItem[] }): GifItem[] {
  if (tab === "favorites") return pools.favorites;
  if (tab === "recents") return pools.recents;
  return pools.trending;
}
