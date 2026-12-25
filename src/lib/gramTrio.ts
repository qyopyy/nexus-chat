// NexusGram Trio (1.84.0): the third wave of Gram systems — feed transparency
// ("why this post"), muted words, followed hashtags, a caught-up digest,
// Creator Studio analytics, a caption assistant with templates, accessibility
// + quiet-hours settings, story reactions and segmented tray rings, Shorts
// playback speed and a Watch Later queue, Explore trending rails, grouped
// activity and profile totals. Pure logic first; thin localStorage wrappers
// at the bottom (same pattern as gramPlus). Everything device-local is
// labelled "on this device" in the UI; nothing here invents server data.
import { extractHashtags } from "./gramCore.ts";
import type { Post } from "./gram.ts";

export type PostLite = Pick<Post, "id" | "author_id" | "kind" | "caption" | "like_count" | "comment_count" | "view_count" | "created_at"> & {
  genre?: string | null;
  mood?: string | null;
  following?: boolean;
};

// ---- 1 · why am I seeing this? ---------------------------------------------

export type ScoreFactor = { key: string; label: string; points: number };

/** Transparent breakdown of the signals that rank a post in the For You feed.
 *  Pure: the component resolves the post's genre and passes it in. */
export function explainScore(
  p: PostLite,
  opts: { genrePrefs?: readonly string[]; mood?: string | null; now?: number } = {},
): { total: number; factors: ScoreFactor[] } {
  const now = opts.now ?? Date.now();
  const factors: ScoreFactor[] = [];
  if (p.genre && (opts.genrePrefs ?? []).includes(p.genre)) factors.push({ key: "genre", label: "Matches a genre you follow", points: 30 });
  if (p.following) factors.push({ key: "follow", label: "From someone you follow", points: 25 });
  if (opts.mood && p.mood && opts.mood === p.mood) factors.push({ key: "mood", label: "Matches the mood you're browsing", points: 15 });
  const ageH = Math.max(0, (now - Date.parse(p.created_at)) / 3_600_000);
  const fresh = ageH < 6 ? 20 : ageH < 24 ? 12 : ageH < 72 ? 5 : 0;
  if (fresh > 0) factors.push({ key: "fresh", label: ageH < 1 ? "Posted in the last hour" : `Posted ${Math.round(ageH)}h ago`, points: fresh });
  const eng = Math.round(Math.min(20, Math.log10(1 + p.like_count + 2 * p.comment_count + p.view_count / 20) * 8));
  if (eng > 0) factors.push({ key: "engagement", label: "Getting a lot of love", points: eng });
  const tags = extractHashtags(p.caption ?? "");
  if (tags.length) factors.push({ key: "tags", label: `Tagged #${tags[0]}${tags.length > 1 ? ` +${tags.length - 1} more` : ""}`, points: Math.min(10, tags.length * 3) });
  factors.sort((a, b) => b.points - a.points);
  return { total: factors.reduce((s, f) => s + f.points, 0), factors };
}

// ---- 2 · muted words ---------------------------------------------------------

export const MAX_MUTED_WORDS = 50;

export function cleanMutedWords(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const w of raw) {
    if (typeof w !== "string") continue;
    const v = w.replace(/^#+/, "").trim().toLowerCase().slice(0, 40);
    if (v && !out.includes(v)) out.push(v);
    if (out.length >= MAX_MUTED_WORDS) break;
  }
  return out;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A caption matches when a muted word appears as a whole word (or hashtag). */
export function captionMuted(caption: string, words: readonly string[]): string | null {
  const text = (caption ?? "").toLowerCase();
  if (!text || !words.length) return null;
  for (const w of words) {
    if (!w) continue;
    if (new RegExp(`(^|[^\\p{L}\\p{N}_])#?${escapeRe(w)}(?=$|[^\\p{L}\\p{N}_])`, "u").test(text)) return w;
  }
  return null;
}

export function applyMutedWords<T extends { caption: string }>(rows: readonly T[], words: readonly string[]): T[] {
  if (!words.length) return [...rows];
  return rows.filter((r) => captionMuted(r.caption, words) === null);
}

// ---- 3 · followed hashtags ----------------------------------------------------

export const MAX_FOLLOWED_TAGS = 30;

export function cleanTagList(raw: unknown, max = MAX_FOLLOWED_TAGS): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const t of raw) {
    if (typeof t !== "string") continue;
    const v = t.replace(/^#+/, "").trim().toLowerCase().slice(0, 40);
    if (v && !out.includes(v)) out.push(v);
    if (out.length >= max) break;
  }
  return out;
}

export const toggleTag = (list: readonly string[], tag: string): string[] => {
  const v = tag.replace(/^#+/, "").trim().toLowerCase();
  if (!v) return [...list];
  return list.includes(v) ? list.filter((t) => t !== v) : [v, ...list].slice(0, MAX_FOLLOWED_TAGS);
};

/** Stable partition: posts carrying a followed hashtag float up, order kept. */
export function boostFollowedTags<T extends { caption: string }>(rows: readonly T[], tags: readonly string[]): T[] {
  if (!tags.length) return [...rows];
  const set = new Set(tags);
  const hit = (r: T) => extractHashtags(r.caption ?? "").some((t) => set.has(t.toLowerCase()));
  return [...rows.filter(hit), ...rows.filter((r) => !hit(r))];
}

// ---- 4 · caught-up digest ------------------------------------------------------

export type FeedDigest = { seen: number; posts: number; shorts: number; likes: number; comments: number; views: number; topTag: string | null; authors: number };

export function feedDigest(rows: readonly PostLite[]): FeedDigest {
  const tagCount = new Map<string, number>();
  const authors = new Set<string>();
  let likes = 0, comments = 0, views = 0, shorts = 0;
  for (const r of rows) {
    likes += r.like_count; comments += r.comment_count; views += r.view_count;
    if (r.kind === "short") shorts++;
    authors.add(r.author_id);
    for (const t of extractHashtags(r.caption ?? "")) tagCount.set(t.toLowerCase(), (tagCount.get(t.toLowerCase()) ?? 0) + 1);
  }
  const topTag = [...tagCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return { seen: rows.length, posts: rows.length - shorts, shorts, likes, comments, views, topTag, authors: authors.size };
}

// ---- 5–8 · Creator Studio -------------------------------------------------------

export type TagPerf = { tag: string; count: number; avgLikes: number; avgViews: number };

export function hashtagPerformance(posts: readonly PostLite[], limit = 6): TagPerf[] {
  const m = new Map<string, { count: number; likes: number; views: number }>();
  for (const p of posts) {
    for (const t of new Set(extractHashtags(p.caption ?? "").map((x) => x.toLowerCase()))) {
      const e = m.get(t) ?? { count: 0, likes: 0, views: 0 };
      e.count++; e.likes += p.like_count; e.views += p.view_count;
      m.set(t, e);
    }
  }
  return [...m.entries()]
    .map(([tag, e]) => ({ tag, count: e.count, avgLikes: Math.round((e.likes / e.count) * 10) / 10, avgViews: Math.round(e.views / e.count) }))
    .sort((a, b) => b.avgLikes - a.avgLikes || b.count - a.count)
    .slice(0, limit);
}

export const DAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function bestPostingDay(posts: readonly PostLite[]): { day: number; label: string; avg: number; count: number } | null {
  if (!posts.length) return null;
  const m = new Map<number, { sum: number; count: number }>();
  for (const p of posts) {
    const d = new Date(p.created_at).getDay();
    const e = m.get(d) ?? { sum: 0, count: 0 };
    e.sum += p.like_count + 2 * p.comment_count; e.count++;
    m.set(d, e);
  }
  let best: { day: number; label: string; avg: number; count: number } | null = null;
  for (const [day, e] of m) {
    const avg = e.sum / e.count;
    if (!best || avg > best.avg) best = { day, label: DAY_LABELS[day], avg: Math.round(avg * 10) / 10, count: e.count };
  }
  return best;
}

export type TrendDay = { day: string; likes: number; comments: number; views: number; posts: number };

const dayKeyOf = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Zero-filled per-day engagement for the last `days` days, oldest first. */
export function engagementTrend(posts: readonly PostLite[], days = 14, now = Date.now()): TrendDay[] {
  const out: TrendDay[] = [];
  const byDay = new Map<string, TrendDay>();
  for (let i = days - 1; i >= 0; i--) {
    const key = dayKeyOf(now - i * 86_400_000);
    const row: TrendDay = { day: key, likes: 0, comments: 0, views: 0, posts: 0 };
    byDay.set(key, row);
    out.push(row);
  }
  for (const p of posts) {
    const row = byDay.get(dayKeyOf(Date.parse(p.created_at)));
    if (!row) continue;
    row.likes += p.like_count; row.comments += p.comment_count; row.views += p.view_count; row.posts++;
  }
  return out;
}

export const trendPoints = (trend: readonly TrendDay[], w = 260, h = 56): string => {
  const max = Math.max(1, ...trend.map((d) => d.likes + d.comments));
  return trend.map((d, i) => `${((i / Math.max(1, trend.length - 1)) * w).toFixed(1)},${(h - 4 - ((d.likes + d.comments) / max) * (h - 10)).toFixed(1)}`).join(" ");
};

export type GoalProgress = { count: number; goal: number; pct: number; remaining: number; daysLeft: number };

/** Posts published since Monday 00:00 local, against a weekly goal. */
export function weeklyGoalProgress(posts: readonly PostLite[], goal: number, now = Date.now()): GoalProgress {
  const d = new Date(now);
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime();
  const count = posts.filter((p) => Date.parse(p.created_at) >= monday).length;
  const g = Math.max(1, Math.min(50, Math.round(goal) || 1));
  const daysLeft = 7 - ((d.getDay() + 6) % 7);
  return { count, goal: g, pct: Math.min(100, Math.round((count / g) * 100)), remaining: Math.max(0, g - count), daysLeft };
}

// ---- 9–10 · caption assistant + templates ---------------------------------------

export function captionHealth(caption: string): { chars: number; words: number; tags: number; mentions: number; lines: number } {
  const text = caption ?? "";
  return {
    chars: text.length,
    words: text.trim() ? text.trim().split(/\s+/).length : 0,
    tags: extractHashtags(text).length,
    mentions: (text.match(/@[\p{L}\p{N}_.]+/gu) ?? []).length,
    lines: text ? text.split("\n").length : 0,
  };
}

const STOPWORDS = new Set(["the", "and", "for", "with", "this", "that", "from", "your", "you", "are", "was", "were", "have", "has", "just", "like", "love", "new", "now", "out", "all", "one", "day", "get", "got", "let", "lets", "song", "music", "through", "about", "when", "what", "your", "yours", "into", "over", "under", "again", "been", "were", "they", "them", "then", "than", "more", "most", "some", "any", "each", "other", "another"]);

/** Suggest hashtags from the caption's own keywords plus a known-tag pool. */
export function suggestHashtags(caption: string, pool: readonly string[] = [], limit = 6): string[] {
  const have = new Set(extractHashtags(caption ?? "").map((t) => t.toLowerCase()));
  const out: string[] = [];
  const push = (t: string) => {
    const v = t.replace(/^#+/, "").trim().toLowerCase();
    if (v && !have.has(v) && !out.includes(v)) out.push(v);
  };
  for (const t of pool) if (out.length < limit) push(t);
  const words = (caption ?? "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  for (const w of words) {
    if (out.length >= limit) break;
    if (w.length >= 4 && !STOPWORDS.has(w)) push(w);
  }
  return out.slice(0, limit);
}

export type CaptionTemplate = { id: string; name: string; text: string; updatedAt: number };
export const MAX_TEMPLATES = 12;

export function cleanTemplates(raw: unknown): CaptionTemplate[] {
  if (!Array.isArray(raw)) return [];
  const out: CaptionTemplate[] = [];
  for (const t of raw as CaptionTemplate[]) {
    if (!t || typeof t.text !== "string" || !t.text.trim()) continue;
    out.push({
      id: typeof t.id === "string" && t.id ? t.id : `tpl-${out.length}`,
      name: typeof t.name === "string" && t.name.trim() ? t.name.trim().slice(0, 40) : "Template",
      text: t.text.slice(0, 2200),
      updatedAt: typeof t.updatedAt === "number" ? t.updatedAt : 0,
    });
    if (out.length >= MAX_TEMPLATES) break;
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

export function upsertTemplate(list: readonly CaptionTemplate[], tpl: CaptionTemplate): CaptionTemplate[] {
  return cleanTemplates([tpl, ...list.filter((t) => t.id !== tpl.id)]);
}

// ---- 11–12 · trio settings: accessibility, quiet hours, shorts speed ---------------

export type GramTrioSettings = {
  contrast: boolean;
  bigText: boolean;
  reduceMotion: boolean;
  /** Hide like counts across Gram (device-local display pref, 1.93.0). */
  hideLikeCounts: boolean;
  quietOn: boolean;
  quietFrom: number; // minutes from midnight
  quietTo: number;
  speed: number;
};

export const SPEED_STEPS = [0.5, 1, 1.5, 2] as const;
export const nextSpeed = (cur: number): number => SPEED_STEPS[(SPEED_STEPS.findIndex((s) => s === cur) + 1) % SPEED_STEPS.length] ?? 1;

export const DEFAULT_TRIO_SETTINGS: GramTrioSettings = { contrast: false, bigText: false, reduceMotion: false, hideLikeCounts: false, quietOn: false, quietFrom: 22 * 60, quietTo: 7 * 60, speed: 1 };

export function cleanTrioSettings(raw: unknown): GramTrioSettings {
  const o = (raw ?? {}) as Partial<GramTrioSettings>;
  const mins = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1440 ? Math.round(v) : d);
  return {
    contrast: o.contrast === true,
    bigText: o.bigText === true,
    reduceMotion: o.reduceMotion === true,
    hideLikeCounts: o.hideLikeCounts === true,
    quietOn: o.quietOn === true,
    quietFrom: mins(o.quietFrom, DEFAULT_TRIO_SETTINGS.quietFrom),
    quietTo: mins(o.quietTo, DEFAULT_TRIO_SETTINGS.quietTo),
    speed: (SPEED_STEPS as readonly number[]).includes(o.speed as number) ? (o.speed as number) : 1,
  };
}

export function inQuietHours(s: Pick<GramTrioSettings, "quietOn" | "quietFrom" | "quietTo">, date = new Date()): boolean {
  if (!s.quietOn) return false;
  const m = date.getHours() * 60 + date.getMinutes();
  return s.quietFrom <= s.quietTo ? m >= s.quietFrom && m < s.quietTo : m >= s.quietFrom || m < s.quietTo;
}

export const minsToTime = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
export const timeToMins = (v: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  return h < 24 && mi < 60 ? h * 60 + mi : null;
};

// ---- 13–14 · story reactions + tray rings -------------------------------------------

export const STORY_REACTIONS = ["❤️", "🔥", "😮", "👏"] as const;
export type StoryReactionState = { counts: Record<string, Record<string, number>>; mine: Record<string, string> };

export function cleanStoryReactions(raw: unknown): StoryReactionState {
  const o = (raw ?? {}) as Partial<StoryReactionState>;
  const counts: Record<string, Record<string, number>> = {};
  if (o.counts && typeof o.counts === "object") {
    for (const [id, per] of Object.entries(o.counts)) {
      if (!per || typeof per !== "object") continue;
      const clean: Record<string, number> = {};
      for (const e of STORY_REACTIONS) {
        const n = (per as Record<string, unknown>)[e];
        if (typeof n === "number" && n > 0) clean[e] = Math.floor(n);
      }
      if (Object.keys(clean).length) counts[id] = clean;
    }
  }
  const mine: Record<string, string> = {};
  if (o.mine && typeof o.mine === "object") {
    for (const [id, e] of Object.entries(o.mine)) if ((STORY_REACTIONS as readonly string[]).includes(e as string)) mine[id] = e as string;
  }
  return { counts, mine };
}

/** Toggle my reaction on a story; counts are this device's tally (labelled). */
export function toggleStoryReaction(state: StoryReactionState, storyId: string, emoji: string): StoryReactionState {
  if (!(STORY_REACTIONS as readonly string[]).includes(emoji)) return state;
  const counts: Record<string, Record<string, number>> = { ...state.counts, [storyId]: { ...(state.counts[storyId] ?? {}) } };
  const mine = { ...state.mine };
  const prev = mine[storyId];
  if (prev) {
    counts[storyId][prev] = Math.max(0, (counts[storyId][prev] ?? 0) - 1);
    if (!counts[storyId][prev]) delete counts[storyId][prev];
    delete mine[storyId];
  }
  if (prev !== emoji) {
    counts[storyId][emoji] = (counts[storyId][emoji] ?? 0) + 1;
    mine[storyId] = emoji;
  }
  if (!Object.keys(counts[storyId]).length) delete counts[storyId];
  return { counts, mine };
}

export type RingSegment = { dash: number; gap: number; offset: number; unseen: boolean };

/** Equal arc segments for a story tray ring; the first `unseen` are unread. */
export function ringSegments(count: number, unseen: number, r = 30): RingSegment[] {
  const n = Math.max(1, Math.min(12, Math.round(count) || 1));
  const c = 2 * Math.PI * r;
  const gap = n > 1 ? Math.min(6, c / n / 4) : 0;
  const dash = c / n - gap;
  return Array.from({ length: n }, (_, i) => ({ dash, gap: c / n - dash, offset: -((c / n) * i), unseen: i < Math.min(n, Math.max(0, unseen)) }));
}

// ---- 15 · watch later -----------------------------------------------------------------

export const MAX_WATCH_LATER = 100;

export function cleanIdList(raw: unknown, max = MAX_WATCH_LATER): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const id of raw) {
    if (typeof id === "string" && id && !out.includes(id)) out.push(id);
    if (out.length >= max) break;
  }
  return out;
}

export const toggleId = (list: readonly string[], id: string, max = MAX_WATCH_LATER): string[] =>
  list.includes(id) ? list.filter((x) => x !== id) : [id, ...list].slice(0, max);

// ---- 16–17 · explore rails --------------------------------------------------------------

export function trendingPosts<T extends PostLite>(rows: readonly T[], now = Date.now(), limit = 8): T[] {
  const score = (p: PostLite) => {
    const ageH = Math.max(0.25, (now - Date.parse(p.created_at)) / 3_600_000);
    return (p.like_count + 2 * p.comment_count + p.view_count / 25) / Math.pow(ageH + 2, 1.15);
  };
  return [...rows].sort((a, b) => score(b) - score(a)).slice(0, limit);
}

export type RisingCreator = { authorId: string; posts: number; avgEngagement: number; totalViews: number };

export function risingCreators(rows: readonly PostLite[], limit = 6): RisingCreator[] {
  const m = new Map<string, { posts: number; eng: number; views: number }>();
  for (const p of rows) {
    const e = m.get(p.author_id) ?? { posts: 0, eng: 0, views: 0 };
    e.posts++; e.eng += p.like_count + 2 * p.comment_count; e.views += p.view_count;
    m.set(p.author_id, e);
  }
  return [...m.entries()]
    .filter(([, e]) => e.posts >= 2)
    .map(([authorId, e]) => ({ authorId, posts: e.posts, avgEngagement: Math.round((e.eng / e.posts) * 10) / 10, totalViews: e.views }))
    .sort((a, b) => b.avgEngagement - a.avgEngagement)
    .slice(0, limit);
}

// ---- 18 · activity digest -----------------------------------------------------------------

export type TrioActivityItem = { id: string; kind: string; createdAt: string };
export type ActivityGroup<T = TrioActivityItem> = { key: "today" | "yesterday" | "earlier"; label: string; items: T[] };

export function groupActivity<T extends TrioActivityItem>(items: readonly T[], now = Date.now()): ActivityGroup<T>[] {
  const startOf = (t: number) => {
    const d = new Date(t);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  const today = startOf(now);
  const yesterday = today - 86_400_000;
  const groups: ActivityGroup<T>[] = [
    { key: "today", label: "Today", items: [] },
    { key: "yesterday", label: "Yesterday", items: [] },
    { key: "earlier", label: "Earlier", items: [] },
  ];
  for (const it of items) {
    const t = Date.parse(it.createdAt);
    groups[t >= today ? 0 : t >= yesterday ? 1 : 2].items.push(it);
  }
  return groups.filter((g) => g.items.length);
}

export function activitySummary(items: readonly TrioActivityItem[], now = Date.now()): { likes: number; comments: number; follows: number; total: number; today: number } {
  const d = new Date(now);
  const startToday = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const s = { likes: 0, comments: 0, follows: 0, total: items.length, today: 0 };
  for (const it of items) {
    if (it.kind === "like") s.likes++;
    else if (it.kind === "comment") s.comments++;
    else if (it.kind === "follow") s.follows++;
    if (Date.parse(it.createdAt) >= startToday) s.today++;
  }
  return s;
}

// ---- 19 · profile totals ----------------------------------------------------------------------

export type ProfileGridLite = { kind: "post" | "short"; like_count: number; comment_count: number; view_count: number };

export function profileTotals(grid: readonly ProfileGridLite[]): { posts: number; shorts: number; likes: number; comments: number; views: number } {
  const t = { posts: 0, shorts: 0, likes: 0, comments: 0, views: 0 };
  for (const g of grid) {
    if (g.kind === "short") t.shorts++;
    else t.posts++;
    t.likes += g.like_count; t.comments += g.comment_count; t.views += g.view_count;
  }
  return t;
}

// ---- storage wrappers ----------------------------------------------------------------------------

const K = {
  settings: "nexus.gram.trio.settings.v1",
  muted: "nexus.gram.trio.muted.v1",
  tags: "nexus.gram.trio.tags.v1",
  later: "nexus.gram.trio.later.v1",
  templates: "nexus.gram.trio.templates.v1",
  reactions: "nexus.gram.trio.reactions.v1",
  goal: "nexus.gram.trio.goal.v1",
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

export const loadTrioSettings = (): GramTrioSettings => load(K.settings, cleanTrioSettings, DEFAULT_TRIO_SETTINGS);

/** Whether like counts are hidden on this device (Gram display pref). */
export const gramHideLikeCounts = (): boolean => loadTrioSettings().hideLikeCounts;
export const saveTrioSettings = (v: GramTrioSettings): void => save(K.settings, v);
export const loadMutedWords = (): string[] => load(K.muted, cleanMutedWords, []);
export const saveMutedWords = (v: string[]): void => save(K.muted, v);
export const loadFollowedTags = (): string[] => load(K.tags, (r) => cleanTagList(r), []);
export const saveFollowedTags = (v: string[]): void => save(K.tags, v);
export const loadWatchLater = (): string[] => load(K.later, (r) => cleanIdList(r), []);
export const saveWatchLater = (v: string[]): void => save(K.later, v);
export const loadTemplates = (): CaptionTemplate[] => load(K.templates, cleanTemplates, []);
export const saveTemplates = (v: CaptionTemplate[]): void => save(K.templates, v);
export const loadStoryReactions = (): StoryReactionState => load(K.reactions, cleanStoryReactions, { counts: {}, mine: {} });
export const saveStoryReactions = (v: StoryReactionState): void => save(K.reactions, v);
export const loadWeeklyGoal = (): number => load(K.goal, (r) => (typeof r === "number" && r >= 1 && r <= 50 ? Math.round(r) : 3), 3);
export const saveWeeklyGoal = (v: number): void => save(K.goal, v);
