// NexusGram Plus (1.54.0): device-local Gram systems that don't need schema —
// save collections, post drafts, a scheduled-post queue, shorts watch history,
// explore search history, "not interested" feed training, comment pins/likes,
// feed display settings, profile link list, and story sticker presets. Pure
// logic first; thin localStorage wrappers at the bottom (same pattern as
// wumpTransit). Everything is labelled "on this device" in the UI.
import type { Post } from "./gram.ts";

// ---- collections ------------------------------------------------------------

export type Collection = { id: string; name: string; postIds: string[]; createdAt: number };

export const MAX_COLLECTIONS = 20;
export const MAX_COLLECTION_POSTS = 200;

export function cleanCollections(raw: unknown): Collection[] {
  if (!Array.isArray(raw)) return [];
  const out: Collection[] = [];
  for (const x of raw.slice(0, MAX_COLLECTIONS)) {
    if (!x || typeof x !== "object") continue;
    const r = x as Partial<Collection>;
    const name = typeof r.name === "string" ? r.name.trim().slice(0, 40) : "";
    if (!name) continue;
    out.push({
      id: typeof r.id === "string" && r.id ? r.id : `col-${out.length}-${name.toLowerCase().replace(/\s+/g, "-")}`,
      name,
      postIds: Array.isArray(r.postIds) ? [...new Set(r.postIds.filter((s): s is string => typeof s === "string"))].slice(0, MAX_COLLECTION_POSTS) : [],
      createdAt: Number.isFinite(Number(r.createdAt)) ? Number(r.createdAt) : 0,
    });
  }
  return out;
}

export function toggleInCollection(list: Collection[], collectionId: string, postId: string): Collection[] {
  return list.map((c) => {
    if (c.id !== collectionId) return c;
    const has = c.postIds.includes(postId);
    return { ...c, postIds: has ? c.postIds.filter((p) => p !== postId) : [postId, ...c.postIds].slice(0, MAX_COLLECTION_POSTS) };
  });
}

export const collectionsWithPost = (list: Collection[], postId: string): string[] => list.filter((c) => c.postIds.includes(postId)).map((c) => c.id);

// ---- drafts & scheduled posts ------------------------------------------------

export type GramDraft = { id: string; kind: "post" | "short"; caption: string; mood: string | null; genre: string | null; updatedAt: number };
export type ScheduledPost = { id: string; caption: string; at: number; mediaNote: string };

export function cleanDrafts(raw: unknown): GramDraft[] {
  if (!Array.isArray(raw)) return [];
  const out: GramDraft[] = [];
  for (const x of raw.slice(0, 20)) {
    if (!x || typeof x !== "object") continue;
    const r = x as Partial<GramDraft>;
    out.push({
      id: typeof r.id === "string" && r.id ? r.id : `draft-${out.length}`,
      kind: r.kind === "short" ? "short" : "post",
      caption: typeof r.caption === "string" ? r.caption.slice(0, 2200) : "",
      mood: typeof r.mood === "string" ? r.mood : null,
      genre: typeof r.genre === "string" ? r.genre : null,
      updatedAt: Number.isFinite(Number(r.updatedAt)) ? Number(r.updatedAt) : 0,
    });
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

export function cleanScheduled(raw: unknown): ScheduledPost[] {
  if (!Array.isArray(raw)) return [];
  const out: ScheduledPost[] = [];
  for (const x of raw.slice(0, 10)) {
    if (!x || typeof x !== "object") continue;
    const r = x as Partial<ScheduledPost>;
    const at = Number(r.at);
    if (!Number.isFinite(at)) continue;
    out.push({
      id: typeof r.id === "string" && r.id ? r.id : `sched-${out.length}`,
      caption: typeof r.caption === "string" ? r.caption.slice(0, 2200) : "",
      at,
      mediaNote: typeof r.mediaNote === "string" ? r.mediaNote.slice(0, 80) : "",
    });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Scheduled entries whose time has come (the panel offers one-tap publish). */
export const dueScheduled = (list: ScheduledPost[], now: number): ScheduledPost[] => list.filter((s) => s.at <= now);

// ---- not interested / feed training ------------------------------------------

export type NotInterested = { postIds: string[]; authors: string[]; tags: string[] };

export function cleanNotInterested(raw: unknown): NotInterested {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<NotInterested>;
  const strs = (v: unknown, cap: number) => (Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === "string"))].slice(0, cap) : []);
  return { postIds: strs(r.postIds, 200), authors: strs(r.authors, 100), tags: strs(r.tags, 50) };
}

/** Hide posts the user marked, and deprioritise (not hide) muted authors/tags. */
export function applyFeedTraining<T extends Post>(rows: T[], ni: NotInterested): T[] {
  const visible = rows.filter((p) => !ni.postIds.includes(p.id));
  const score = (p: T): number => {
    let s = 0;
    if (ni.authors.includes(p.author_id)) s += 2;
    const tags = (p.caption ?? "").toLowerCase();
    for (const t of ni.tags) if (tags.includes(`#${t.toLowerCase()}`)) s += 1;
    return s;
  };
  return [...visible].sort((a, b) => score(a) - score(b));
}

// ---- shorts watch history & prefs ---------------------------------------------

export type WatchEntry = { id: string; caption: string; author: string; at: number };

export function cleanWatchHistory(raw: unknown): WatchEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: WatchEntry[] = [];
  for (const x of raw.slice(0, 60)) {
    if (!x || typeof x !== "object") continue;
    const r = x as Partial<WatchEntry>;
    if (typeof r.id !== "string" || !r.id) continue;
    out.push({ id: r.id, caption: typeof r.caption === "string" ? r.caption.slice(0, 90) : "", author: typeof r.author === "string" ? r.author.slice(0, 40) : "", at: Number(r.at) || 0 });
  }
  return out;
}

export function addWatchEntry(list: WatchEntry[], e: WatchEntry): WatchEntry[] {
  return [e, ...list.filter((x) => x.id !== e.id)].slice(0, 60);
}

// ---- explore search history & trending -----------------------------------------

export function cleanSearchHistory(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((s): s is string => typeof s === "string" && !!s.trim()).map((s) => s.trim().slice(0, 60)))].slice(0, 12);
}

export function addSearchTerm(list: string[], term: string): string[] {
  const t = term.trim().slice(0, 60);
  if (t.length < 2) return list;
  return [t, ...list.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 12);
}

/** Trending tags from a set of posts: hashtag frequency, most-used first. */
export function trendingTags(posts: Pick<Post, "caption">[], limit = 8): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const p of posts) {
    for (const m of (p.caption ?? "").matchAll(/#([\p{L}\p{N}_]+)/gu)) {
      const tag = m[1].toLowerCase();
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return [...counts.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)).slice(0, limit);
}

// ---- comment pins & likes (device-local overlay) --------------------------------

export type CommentOverlay = { pinned: Record<string, number>; likes: Record<string, number[]> }; // postId -> commentId; commentKey -> [1]

export function cleanCommentOverlay(raw: unknown): CommentOverlay {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<CommentOverlay>;
  const pinned: Record<string, number> = {};
  if (r.pinned && typeof r.pinned === "object") for (const [k, v] of Object.entries(r.pinned)) if (Number.isFinite(Number(v))) pinned[k] = Number(v);
  const likes: Record<string, number[]> = {};
  if (r.likes && typeof r.likes === "object") for (const [k, v] of Object.entries(r.likes)) if (Array.isArray(v)) likes[k] = [1];
  return { pinned, likes };
}

/** Pinned comment first, the rest untouched (stable). */
export function orderWithPin<T extends { id: number }>(rows: T[], pinnedId: number | null | undefined): T[] {
  if (!pinnedId) return rows;
  const pin = rows.find((r) => r.id === pinnedId);
  if (!pin) return rows;
  return [pin, ...rows.filter((r) => r.id !== pinnedId)];
}

// ---- display settings -------------------------------------------------------------

export type GramSettings = { density: "comfortable" | "compact"; autoplay: "always" | "wifi" | "never"; shortsVolume: number; loopShorts: boolean };

export const DEFAULT_GRAM_SETTINGS: GramSettings = { density: "comfortable", autoplay: "always", shortsVolume: 0.8, loopShorts: true };

export function cleanGramSettings(raw: unknown): GramSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<GramSettings>;
  return {
    density: r.density === "compact" ? "compact" : "comfortable",
    autoplay: r.autoplay === "wifi" || r.autoplay === "never" ? r.autoplay : "always",
    shortsVolume: Number.isFinite(Number(r.shortsVolume)) ? Math.min(1, Math.max(0, Number(r.shortsVolume))) : 0.8,
    loopShorts: r.loopShorts !== false,
  };
}

// ---- profile links ------------------------------------------------------------------

export type ProfileLink = { label: string; url: string };

export function cleanProfileLinks(raw: unknown): ProfileLink[] {
  if (!Array.isArray(raw)) return [];
  const out: ProfileLink[] = [];
  for (const x of raw.slice(0, 5)) {
    if (!x || typeof x !== "object") continue;
    const r = x as Partial<ProfileLink>;
    const url = typeof r.url === "string" ? r.url.trim().slice(0, 200) : "";
    if (!/^https?:\/\//i.test(url)) continue;
    out.push({ label: typeof r.label === "string" && r.label.trim() ? r.label.trim().slice(0, 30) : url.replace(/^https?:\/\//, "").slice(0, 30), url });
  }
  return out;
}

// ---- story sticker presets -------------------------------------------------------------

export type StickerKind = "poll" | "question" | "slider" | "link" | "music";
export type StickerPreset = { id: string; kind: StickerKind; text: string; options: string[] };

export const STICKER_LABEL: Record<StickerKind, string> = { poll: "📊 Poll", question: "❓ Question", slider: "🎚️ Slider", link: "🔗 Link", music: "🎵 Music" };

export function cleanStickerPresets(raw: unknown): StickerPreset[] {
  if (!Array.isArray(raw)) return [];
  const kinds: StickerKind[] = ["poll", "question", "slider", "link", "music"];
  const out: StickerPreset[] = [];
  for (const x of raw.slice(0, 12)) {
    if (!x || typeof x !== "object") continue;
    const r = x as Partial<StickerPreset>;
    if (!kinds.includes(r.kind as StickerKind)) continue;
    out.push({
      id: typeof r.id === "string" && r.id ? r.id : `stk-${out.length}`,
      kind: r.kind as StickerKind,
      text: typeof r.text === "string" ? r.text.slice(0, 80) : "",
      options: Array.isArray(r.options) ? r.options.filter((s): s is string => typeof s === "string").map((s) => s.slice(0, 24)).slice(0, 4) : [],
    });
  }
  return out;
}

/** Local poll tally (device-local votes on own sticker presets). */
export function tallyPoll(votes: Record<string, number>, option: string): Record<string, number> {
  return { ...votes, [option]: (votes[option] ?? 0) + 1 };
}

// ---- creator analytics extras -------------------------------------------------------------

export type OwnPostLite = Pick<Post, "id" | "kind" | "caption" | "like_count" | "comment_count" | "view_count" | "created_at">;

export function engagementRate(p: OwnPostLite): number {
  return p.view_count > 0 ? Math.round(((p.like_count + p.comment_count) / p.view_count) * 1000) / 10 : 0;
}

export function bestPostingHour(posts: OwnPostLite[]): { hour: number; avgLikes: number } | null {
  const byHour = new Map<number, { likes: number; n: number }>();
  for (const p of posts) {
    const h = new Date(p.created_at).getHours();
    const cur = byHour.get(h) ?? { likes: 0, n: 0 };
    cur.likes += p.like_count;
    cur.n += 1;
    byHour.set(h, cur);
  }
  let best: { hour: number; avgLikes: number } | null = null;
  for (const [hour, v] of byHour) {
    if (v.n < 2) continue;
    const avgLikes = Math.round((v.likes / v.n) * 10) / 10;
    if (!best || avgLikes > best.avgLikes) best = { hour, avgLikes };
  }
  return best;
}

export function followerMilestones(likes: number): { next: number; pct: number } {
  const steps = [10, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 100000];
  const next = steps.find((s) => s > likes) ?? Math.ceil((likes + 1) / 100000) * 100000;
  const prev = [...steps].reverse().find((s) => s <= likes) ?? 0;
  return { next, pct: Math.min(100, Math.round(((likes - prev) / (next - prev)) * 100)) };
}

// ---- storage ------------------------------------------------------------------------------

const K = {
  collections: "gram.plus.collections.v1",
  drafts: "gram.plus.drafts.v1",
  scheduled: "gram.plus.scheduled.v1",
  ni: "gram.plus.notinterested.v1",
  watch: "gram.plus.watch.v1",
  search: "gram.plus.search.v1",
  comments: "gram.plus.comments.v1",
  settings: "gram.plus.settings.v1",
  links: "gram.plus.links.v1",
  stickers: "gram.plus.stickers.v1",
  votes: "gram.plus.votes.v1",
} as const;

const load = <T,>(key: string, clean: (raw: unknown) => T, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? clean(JSON.parse(raw)) : fallback;
  } catch {
    return fallback;
  }
};
const save = (key: string, v: unknown): void => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* private mode */
  }
};

export const loadCollections = (): Collection[] => load(K.collections, cleanCollections, []);
export const saveCollections = (v: Collection[]): void => save(K.collections, v);
export const loadDrafts = (): GramDraft[] => load(K.drafts, cleanDrafts, []);
export const saveDrafts = (v: GramDraft[]): void => save(K.drafts, v);
export const loadScheduled = (): ScheduledPost[] => load(K.scheduled, cleanScheduled, []);
export const saveScheduled = (v: ScheduledPost[]): void => save(K.scheduled, v);
export const loadNotInterested = (): NotInterested => load(K.ni, cleanNotInterested, { postIds: [], authors: [], tags: [] });
export const saveNotInterested = (v: NotInterested): void => save(K.ni, v);
export const loadWatchHistory = (): WatchEntry[] => load(K.watch, cleanWatchHistory, []);
export const saveWatchHistory = (v: WatchEntry[]): void => save(K.watch, v);
export const loadSearchHistory = (): string[] => load(K.search, cleanSearchHistory, []);
export const saveSearchHistory = (v: string[]): void => save(K.search, v);
export const loadCommentOverlay = (): CommentOverlay => load(K.comments, cleanCommentOverlay, { pinned: {}, likes: {} });
export const saveCommentOverlay = (v: CommentOverlay): void => save(K.comments, v);
export const loadGramSettings = (): GramSettings => load(K.settings, cleanGramSettings, DEFAULT_GRAM_SETTINGS);
export const saveGramSettings = (v: GramSettings): void => save(K.settings, v);
export const loadProfileLinks = (): ProfileLink[] => load(K.links, cleanProfileLinks, []);
export const saveProfileLinks = (v: ProfileLink[]): void => save(K.links, v);
export const loadStickerPresets = (): StickerPreset[] => load(K.stickers, cleanStickerPresets, []);
export const saveStickerPresets = (v: StickerPreset[]): void => save(K.stickers, v);
export const loadVotes = (): Record<string, Record<string, number>> => {
  try {
    const raw = JSON.parse(localStorage.getItem(K.votes) ?? "{}") as unknown;
    return raw && typeof raw === "object" ? (raw as Record<string, Record<string, number>>) : {};
  } catch {
    return {};
  }
};
export const saveVotes = (v: Record<string, Record<string, number>>): void => save(K.votes, v);
