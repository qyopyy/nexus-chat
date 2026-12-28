// Nexus Snap Trio (1.84.0): the third wave of Snap systems — a horizon level,
// hands-free recording, a custom timer, the Midnight look pack (6 param looks
// + Glitch/Duotone pixel effects), a Nexus sticker pack, editor brush styles
// and rotate/flip math, Memories favourites/search/sort/month albums/
// duplicates/slideshow, per-friend streaks, best-friend ranking, quick
// replies, streak freezes, a daily photo challenge and Snap Wrapped.
// Pure logic first; thin localStorage wrappers at the bottom. Device-local
// systems are labelled "on this device" in the UI.
import { bumpStreak, dayKey, daysBetween, EMPTY_STREAK, liveStreak, type Streak } from "./snapSocial.ts";
import type { PackLook } from "./snapPack.ts";

// ---- 1 · Midnight look pack ---------------------------------------------------

export const TRIO_LOOKS: PackLook[] = [
  { key: "filmnoir", label: "Film noir", p: { gray: 0.85, con: 1.3, bri: 0.98 } },
  { key: "ultraviolet", label: "Ultraviolet", p: { hue: 225, sat: 1.45, con: 1.12 } },
  { key: "vhs", label: "VHS", p: { sat: 1.3, con: 1.06, hue: -6, bri: 1.02 } },
  { key: "ember", label: "Ember", p: { sepia: 0.45, hue: -18, sat: 1.35 } },
  { key: "ghost", label: "Ghost", p: { bri: 1.25, con: 0.8, sat: 0.6 } },
  { key: "acid", label: "Acid", p: { hue: 120, sat: 1.6, con: 1.2 } },
];
export const trioLookByKey = (k: string | null | undefined): PackLook | null => TRIO_LOOKS.find((l) => l.key === k) ?? null;

export const TRIO_PIXEL_EFFECTS: { key: string; label: string; css: string }[] = [
  { key: "glitch", label: "Glitch", css: "saturate(1.5) contrast(1.12)" },
  { key: "duotone", label: "Duotone", css: "grayscale(1) contrast(1.08) brightness(1.02)" },
];
export const isTrioPixelEffect = (k: string | null | undefined) => TRIO_PIXEL_EFFECTS.some((e) => e.key === k);

/** Pixel work the param grades can't express. `w` is the row width in px. */
export function applyTrioPixels(d: Uint8ClampedArray, key: string, w: number): void {
  if (key === "glitch") {
    // Shift the red channel of alternating horizontal bands left/right.
    const band = Math.max(4, Math.floor(w / 24));
    const shift = Math.max(1, Math.floor(w / 160));
    for (let y = 0; y * w * 4 < d.length; y++) {
      const dir = Math.floor(y / band) % 2 === 0 ? shift : -shift;
      const row = y * w * 4;
      const copy = new Uint8ClampedArray(w);
      for (let x = 0; x < w; x++) copy[x] = d[row + x * 4];
      for (let x = 0; x < w; x++) {
        const src = Math.min(w - 1, Math.max(0, x - dir));
        d[row + x * 4] = copy[src];
      }
    }
  } else if (key === "duotone") {
    // Luminance mapped deep purple -> violet -> warm paper.
    const lo = [24, 8, 48], mid = [124, 58, 237], hi = [255, 240, 214];
    for (let i = 0; i < d.length; i += 4) {
      const lum = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
      const a = lum < 0.5 ? lo : mid;
      const b = lum < 0.5 ? mid : hi;
      const t = lum < 0.5 ? lum * 2 : (lum - 0.5) * 2;
      d[i] = a[0] + (b[0] - a[0]) * t;
      d[i + 1] = a[1] + (b[1] - a[1]) * t;
      d[i + 2] = a[2] + (b[2] - a[2]) * t;
    }
  }
}

// ---- 2 · horizon level -----------------------------------------------------------

export const levelSmoothed = (prev: number, next: number, alpha = 0.35) => prev + (next - prev) * alpha;
export type LevelState = "level" | "left" | "right";
export function levelState(deg: number, deadzone = 2): LevelState {
  if (Math.abs(deg) <= deadzone) return "level";
  return deg > 0 ? "right" : "left";
}
export const clampTilt = (deg: number) => Math.max(-45, Math.min(45, deg));

// ---- 3 · camera trio prefs ----------------------------------------------------------

export type SnapTrioPrefs = { handsFree: boolean; level: boolean; timerSec: number };
export const DEFAULT_SNAP_TRIO_PREFS: SnapTrioPrefs = { handsFree: false, level: false, timerSec: 0 };
export const cleanTimerSec = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(60, Math.round(v))) : 0);
export function cleanSnapTrioPrefs(raw: unknown): SnapTrioPrefs {
  const o = (raw ?? {}) as Partial<SnapTrioPrefs>;
  return { handsFree: o.handsFree === true, level: o.level === true, timerSec: cleanTimerSec(o.timerSec) };
}

// ---- 4 · per-friend streaks + best friends ---------------------------------------------

export type FriendStreakMap = Record<string, Streak>;

export function cleanFriendStreaks(raw: unknown): FriendStreakMap {
  if (!raw || typeof raw !== "object") return {};
  const out: FriendStreakMap = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    const s = (v ?? {}) as Partial<Streak>;
    if (typeof s.last !== "string") continue;
    out[id] = {
      count: typeof s.count === "number" && s.count >= 0 ? Math.floor(s.count) : 0,
      best: typeof s.best === "number" && s.best >= 0 ? Math.floor(s.best) : 0,
      last: s.last,
      total: typeof s.total === "number" && s.total >= 0 ? Math.floor(s.total) : 0,
    };
  }
  return out;
}

export function bumpFriendStreak(map: FriendStreakMap, userId: string, today = dayKey()): FriendStreakMap {
  if (!userId) return map;
  return { ...map, [userId]: bumpStreak(map[userId] ?? EMPTY_STREAK, today) };
}

export const friendStreakLive = (map: FriendStreakMap, userId: string, today = dayKey()) => liveStreak(map[userId] ?? EMPTY_STREAK, today);

export type SendCounts = Record<string, number>;

export function cleanSendCounts(raw: unknown): SendCounts {
  if (!raw || typeof raw !== "object") return {};
  const out: SendCounts = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) if (typeof v === "number" && v > 0) out[id] = Math.floor(v);
  return out;
}

export const bumpSendCount = (map: SendCounts, userId: string): SendCounts => (userId ? { ...map, [userId]: (map[userId] ?? 0) + 1 } : map);

export function rankFriends(map: SendCounts, limit = 5): { userId: string; sends: number }[] {
  return Object.entries(map).map(([userId, sends]) => ({ userId, sends })).sort((a, b) => b.sends - a.sends).slice(0, limit);
}

// ---- 5 · quick replies ---------------------------------------------------------------------

export const DEFAULT_QUICK_REPLIES = ["On my way! 🚗", "😂😂😂", "Say less", "Bet 🔥", "Call me 📞", "Send it 📸"];
export const MAX_QUICK_REPLIES = 12;

export function cleanQuickReplies(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [...DEFAULT_QUICK_REPLIES];
  const out: string[] = [];
  for (const r of raw) {
    if (typeof r !== "string") continue;
    const v = r.trim().slice(0, 80);
    if (v && !out.includes(v)) out.push(v);
    if (out.length >= MAX_QUICK_REPLIES) break;
  }
  return out.length ? out : [...DEFAULT_QUICK_REPLIES];
}

// ---- 6 · streak freeze ------------------------------------------------------------------------

export type FreezeState = { freezes: number; earnedAt: number };
export const MAX_FREEZES = 2;
export const cleanFreezeState = (raw: unknown): FreezeState => {
  const o = (raw ?? {}) as Partial<FreezeState>;
  return {
    freezes: typeof o.freezes === "number" ? Math.max(0, Math.min(MAX_FREEZES, Math.floor(o.freezes))) : 0,
    earnedAt: typeof o.earnedAt === "number" ? Math.floor(o.earnedAt) : 0,
  };
};

/** Earn a freeze at every 7-day streak milestone (cap 2). */
export function syncFreezes(streak: Streak, fz: FreezeState): FreezeState {
  const milestone = Math.floor(streak.best / 7);
  if (milestone <= fz.earnedAt) return fz;
  return { freezes: Math.min(MAX_FREEZES, fz.freezes + (milestone - fz.earnedAt)), earnedAt: milestone };
}

/** If the streak would break today and a freeze is banked, spend it: the
 *  streak's last day is treated as yesterday so today's snap keeps it alive. */
export function applyFreeze(streak: Streak, fz: FreezeState, today = dayKey()): { streak: Streak; freeze: FreezeState; used: boolean } {
  if (!streak.last || fz.freezes <= 0) return { streak, freeze: fz, used: false };
  const gap = daysBetween(streak.last, today);
  if (gap !== 2) return { streak, freeze: fz, used: false }; // gap 0/1: alive; gap >2: already gone
  const y = new Date(`${today}T12:00:00`);
  y.setDate(y.getDate() - 1);
  return { streak: { ...streak, last: dayKey(y) }, freeze: { ...fz, freezes: fz.freezes - 1 }, used: true };
}

// ---- 7 · daily photo challenge -------------------------------------------------------------------

export const CHALLENGES = [
  "Golden hour glow", "Something tiny, up close", "Your view right now", "Reflections", "Breakfast documentary",
  "A door with character", "Neon nights", "Hands at work", "The sky, no filter", "Shadow play",
  "Something that makes you laugh", "Your soundtrack today (show the setup)", "Green things only", "From the floor up",
  "A stranger's kindness (ask first!)", "Your favourite corner", "Motion blur magic", "One colour, whole frame",
  "What winter feels like", "The last photo you'd save", "Mirror, mirror", "Street geometry", "Warm light, cold air",
  "Your creative mess",
] as const;

export function challengeForDay(day = dayKey()): { index: number; prompt: string } {
  let h = 0;
  for (let i = 0; i < day.length; i++) h = (h * 31 + day.charCodeAt(i)) >>> 0;
  const index = h % CHALLENGES.length;
  return { index, prompt: CHALLENGES[index] };
}

export type ChallengeLog = Record<string, boolean>;

export function cleanChallengeLog(raw: unknown): ChallengeLog {
  if (!raw || typeof raw !== "object") return {};
  const out: ChallengeLog = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (v === true && /^\d{4}-\d{2}-\d{2}$/.test(k)) out[k] = true;
  return out;
}

export function challengeStreak(log: ChallengeLog, today = dayKey()): number {
  let streak = 0;
  const d = new Date(`${today}T12:00:00`);
  if (!log[dayKey(d)]) d.setDate(d.getDate() - 1); // today still open — count from yesterday
  while (log[dayKey(d)]) {
    streak++;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}

// ---- 8 · memories: favourites, search, sort, albums, duplicates, slideshow -------------------------

export type SnapFileLite = { id: string; name: string; bytes: number; created_at: string; mime?: string | null };

export const filterSnapFiles = <T extends { name: string }>(files: readonly T[], q: string): T[] => {
  const needle = q.trim().toLowerCase();
  return needle ? files.filter((f) => f.name.toLowerCase().includes(needle)) : [...files];
};

export type SnapSortKey = "new" | "old" | "big" | "name";
export const SNAP_SORTS: { id: SnapSortKey; label: string }[] = [
  { id: "new", label: "Newest" },
  { id: "old", label: "Oldest" },
  { id: "big", label: "Largest" },
  { id: "name", label: "Name" },
];

export function sortSnapFiles<T extends SnapFileLite>(files: readonly T[], key: SnapSortKey): T[] {
  const out = [...files];
  if (key === "new") out.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  else if (key === "old") out.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  else if (key === "big") out.sort((a, b) => b.bytes - a.bytes);
  else out.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return out;
}

export type MonthAlbum = { key: string; label: string; count: number; bytes: number };

export function monthAlbums(files: readonly SnapFileLite[]): MonthAlbum[] {
  const m = new Map<string, MonthAlbum>();
  for (const f of files) {
    const d = new Date(f.created_at);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const e = m.get(key) ?? { key, label: d.toLocaleDateString("en-GB", { month: "long", year: "numeric" }), count: 0, bytes: 0 };
    e.count++; e.bytes += f.bytes;
    m.set(key, e);
  }
  return [...m.values()].sort((a, b) => b.key.localeCompare(a.key));
}

export const monthKeyOf = (createdAt: string) => {
  const d = new Date(createdAt);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

export type SnapDupGroup<T> = { key: string; name: string; bytes: number; files: T[]; wasted: number };

export function snapDuplicateGroups<T extends SnapFileLite>(files: readonly T[]): SnapDupGroup<T>[] {
  const m = new Map<string, T[]>();
  for (const f of files) {
    const key = `${f.name.toLowerCase()}|${f.bytes}`;
    m.set(key, [...(m.get(key) ?? []), f]);
  }
  return [...m.entries()]
    .filter(([, g]) => g.length > 1)
    .map(([key, g]) => ({ key, name: g[0].name, bytes: g[0].bytes, files: g, wasted: g[0].bytes * (g.length - 1) }))
    .sort((a, b) => b.wasted - a.wasted);
}

export const SLIDESHOW_MS = 3500;
export const slideshowIndex = (cur: number, dir: 1 | -1, len: number) => (len <= 0 ? 0 : (cur + dir + len) % len);

// ---- 9 · editor: brush styles + rotate/flip ---------------------------------------------------------

export type BrushStyle = "normal" | "neon" | "marker";
export const BRUSH_STYLES: { id: BrushStyle; label: string }[] = [
  { id: "normal", label: "Pen" },
  { id: "neon", label: "Neon" },
  { id: "marker", label: "Marker" },
];
/** Canvas shadow/alpha settings per brush style. */
export const brushPaint = (style: BrushStyle, color: string): { shadowBlur: number; shadowColor: string; alpha: number; composite: GlobalCompositeOperation } =>
  style === "neon"
    ? { shadowBlur: 18, shadowColor: color, alpha: 1, composite: "source-over" }
    : style === "marker"
      ? { shadowBlur: 0, shadowColor: "transparent", alpha: 0.45, composite: "source-over" }
      : { shadowBlur: 0, shadowColor: "transparent", alpha: 1, composite: "source-over" };

export type Quarter = 0 | 90 | 180 | 270;
/** Output size after a quarter-turn rotation. */
export const rotatedSize = (w: number, h: number, deg: Quarter) => (deg === 90 || deg === 270 ? { w: h, h: w } : { w, h });

// ---- 10 · Snap Wrapped ---------------------------------------------------------------------------------

export type SnapWrapped = { total: number; photos: number; videos: number; thisYear: number; busiestMonth: string | null; busiestWeekday: string | null };

export function snapWrapped(files: readonly SnapFileLite[], now = new Date()): SnapWrapped {
  let photos = 0, videos = 0, thisYear = 0;
  const months = new Map<string, number>();
  const weekdays = new Map<number, number>();
  for (const f of files) {
    const isVid = /^video\//i.test(f.mime ?? "") || /\.(mp4|mov|webm|m4v)$/i.test(f.name);
    if (isVid) videos++;
    else photos++;
    const d = new Date(f.created_at);
    if (d.getFullYear() === now.getFullYear()) thisYear++;
    const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    months.set(mk, (months.get(mk) ?? 0) + 1);
    weekdays.set(d.getDay(), (weekdays.get(d.getDay()) ?? 0) + 1);
  }
  const topMonth = [...months.entries()].sort((a, b) => b[1] - a[1])[0];
  const topDay = [...weekdays.entries()].sort((a, b) => b[1] - a[1])[0];
  const DAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
  return {
    total: files.length,
    photos,
    videos,
    thisYear,
    busiestMonth: topMonth ? new Date(`${topMonth[0]}-02T12:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : null,
    busiestWeekday: topDay ? DAYS[topDay[0]] : null,
  };
}

// ---- storage wrappers -------------------------------------------------------------------------------------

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

const cleanIds = (raw: unknown): string[] => {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const id of raw) if (typeof id === "string" && id && !out.includes(id)) out.push(id);
  return out.slice(0, 500);
};
export const toggleIdIn = (list: readonly string[], id: string): string[] => (list.includes(id) ? list.filter((x) => x !== id) : [id, ...list]);

export const loadSnapTrioPrefs = (): SnapTrioPrefs => load("snap.trio.prefs.v1", cleanSnapTrioPrefs, DEFAULT_SNAP_TRIO_PREFS);
export const saveSnapTrioPrefs = (v: SnapTrioPrefs): void => save("snap.trio.prefs.v1", v);
export const loadSnapFavorites = (): string[] => load("snap.trio.favorites.v1", cleanIds, []);
export const saveSnapFavorites = (v: string[]): void => save("snap.trio.favorites.v1", v);
export const loadFriendStreaks = (): FriendStreakMap => load("snap.trio.friendStreaks.v1", cleanFriendStreaks, {});
export const saveFriendStreaks = (v: FriendStreakMap): void => save("snap.trio.friendStreaks.v1", v);
export const loadSendCounts = (): SendCounts => load("snap.trio.sendCounts.v1", cleanSendCounts, {});
export const saveSendCounts = (v: SendCounts): void => save("snap.trio.sendCounts.v1", v);
export const loadQuickReplies = (): string[] => load("snap.trio.quickReplies.v1", cleanQuickReplies, [...DEFAULT_QUICK_REPLIES]);
export const saveQuickReplies = (v: string[]): void => save("snap.trio.quickReplies.v1", v);
export const loadFreezeState = (): FreezeState => load("snap.trio.freeze.v1", cleanFreezeState, { freezes: 0, earnedAt: 0 });
export const saveFreezeState = (v: FreezeState): void => save("snap.trio.freeze.v1", v);
export const loadChallengeLog = (): ChallengeLog => load("snap.trio.challenges.v1", cleanChallengeLog, {});
export const saveChallengeLog = (v: ChallengeLog): void => save("snap.trio.challenges.v1", v);
