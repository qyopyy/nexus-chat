// Cutroom — the thinking behind its screens (1.109.0): sorting, filtering, totals,
// queue order, the player's key map, share-link helpers, listen summaries, cue notes.
// No DOM, no network and no store in here, so every rule below is unit tested
// (cutroomKit.test.mts). The screens are in components/untitled/.

export type CutVisibility = "private" | "unlisted" | "public";

export interface CutLike {
  id: string;
  title: string;
  note?: string | null;
  visibility: CutVisibility;
  track_count: number;
  listen_count: number;
  created_at?: string;
  updated_at: string;
}

export interface TrackLike {
  id: string;
  title: string;
  duration: number | null;
  bytes: number;
  position: number;
  folder: string | null;
  version: number;
  listen_count: number;
  created_at: string;
}

export interface ListenLike {
  id: number | string;
  track_id: string | null;
  listener_id: string | null;
  guest_name: string | null;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Words and numbers

/** 1 track, 2 tracks */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** 75 → "1:15", 3723 → "1:02:03", nothing → "–:––" */
export function fmtClock(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "–:––";
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** 1122 → "18 min 42 s", 45 → "45 s", 3720 → "1 h 2 min" */
export function fmtLength(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return m ? `${h} h ${m} min` : `${h} h`;
  return s % 60 ? `${m} min ${s % 60} s` : `${m} min`;
}

export function fmtSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(bytes >= 100 * 1024 ** 2 ? 0 : 1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", then the date. */
export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, (now - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 172800) return "yesterday";
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} days ago`;
  return new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/** Two letters to stand on a cover: "Night drive" → "ND", "demo" → "DE". */
export function initials(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "♩";
  const pick = words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words[1][0];
  return pick.toUpperCase();
}

/** 3 → "03" */
export const trackNumber = (n: number): string => String(Math.max(0, Math.floor(n))).padStart(2, "0");

// ---------------------------------------------------------------------------
// The list of cuts

export type CutSort = "updated" | "created" | "oldest" | "title" | "listens" | "quiet" | "tracks";

export const CUT_SORTS: { id: CutSort; label: string }[] = [
  { id: "updated", label: "Last changed" },
  { id: "created", label: "Newest" },
  { id: "oldest", label: "Oldest" },
  { id: "title", label: "Title A–Z" },
  { id: "listens", label: "Most listened" },
  { id: "quiet", label: "Least listened" },
  { id: "tracks", label: "Most tracks" },
];

const byTitle = (a: { title: string }, b: { title: string }) => a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true });
const when = (c: CutLike) => c.created_at ?? c.updated_at;

/** Pinned cuts first, then the chosen order; ties always fall back to the title so the list never shuffles. */
export function sortCuts<T extends CutLike>(cuts: readonly T[], sort: CutSort, pins: readonly string[] = []): T[] {
  const pinned = new Set(pins);
  return [...cuts].sort((a, b) => {
    const pin = Number(pinned.has(b.id)) - Number(pinned.has(a.id));
    if (pin) return pin;
    let d = 0;
    if (sort === "updated") d = b.updated_at.localeCompare(a.updated_at);
    else if (sort === "created") d = when(b).localeCompare(when(a));
    else if (sort === "oldest") d = when(a).localeCompare(when(b));
    else if (sort === "listens") d = b.listen_count - a.listen_count;
    else if (sort === "quiet") d = a.listen_count - b.listen_count;
    else if (sort === "tracks") d = b.track_count - a.track_count;
    return d || byTitle(a, b);
  });
}

export type VisibilityFilter = "all" | CutVisibility;

export function filterCuts<T extends CutLike>(cuts: readonly T[], f: { query?: string; visibility?: VisibilityFilter; unheard?: boolean }): T[] {
  const needle = (f.query ?? "").trim().toLowerCase();
  return cuts.filter((c) => {
    if (f.unheard && c.listen_count > 0) return false;
    if (f.visibility && f.visibility !== "all" && c.visibility !== f.visibility) return false;
    return !needle || `${c.title} ${c.note ?? ""}`.toLowerCase().includes(needle);
  });
}

export function cutStats(cuts: readonly CutLike[]) {
  const out = { cuts: cuts.length, tracks: 0, listens: 0, private: 0, unlisted: 0, public: 0, unheard: 0 };
  for (const c of cuts) {
    out.tracks += c.track_count;
    out.listens += c.listen_count;
    out[c.visibility] += 1;
    if (c.listen_count === 0) out.unheard += 1;
  }
  return out;
}

export const VISIBILITY: Record<CutVisibility, { label: string; blurb: string }> = {
  private: { label: "Private", blurb: "Only you. Share links still work for the people you send them to." },
  unlisted: { label: "Unlisted", blurb: "Not on your profile or in Explore. People open it through a share link." },
  public: { label: "Public", blurb: "On your profile and in Explore, for everyone on Nexus." },
};

/** The list of cuts as a spreadsheet: one line per cut. */
export function cutsCsv(cuts: readonly CutLike[]): string {
  const cell = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [["Title", "Tracks", "Listens", "Visibility", "Last changed"].join(",")];
  for (const c of cuts) rows.push([cell(c.title), c.track_count, c.listen_count, c.visibility, cell(c.updated_at)].join(","));
  return rows.join("\n");
}

export type CutView = "list" | "grid";

export interface HomePrefs {
  sort: CutSort;
  view: CutView;
  visibility: VisibilityFilter;
  unheard: boolean;
}

export const DEFAULT_HOME_PREFS: HomePrefs = { sort: "updated", view: "list", visibility: "all", unheard: false };

/** Whatever was stored → prefs this build understands (an unknown value falls back to its default). */
export function parseHomePrefs(raw: unknown): HomePrefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    sort: CUT_SORTS.some((s) => s.id === r.sort) ? (r.sort as CutSort) : DEFAULT_HOME_PREFS.sort,
    view: r.view === "grid" ? "grid" : "list",
    visibility: r.visibility === "private" || r.visibility === "unlisted" || r.visibility === "public" ? r.visibility : "all",
    unheard: r.unheard === true,
  };
}

// ---------------------------------------------------------------------------
// The tracks of a cut

export type TrackSort = "order" | "title" | "newest" | "longest" | "listens";

export const TRACK_SORTS: { id: TrackSort; label: string }[] = [
  { id: "order", label: "Your order" },
  { id: "title", label: "Title A–Z" },
  { id: "newest", label: "Newest" },
  { id: "longest", label: "Longest" },
  { id: "listens", label: "Most listened" },
];

export function sortTracks<T extends TrackLike>(tracks: readonly T[], sort: TrackSort): T[] {
  const inOrder = (a: T, b: T) => a.position - b.position || a.created_at.localeCompare(b.created_at);
  return [...tracks].sort((a, b) => {
    let d = 0;
    if (sort === "title") d = byTitle(a, b);
    else if (sort === "newest") d = b.created_at.localeCompare(a.created_at);
    else if (sort === "longest") d = (b.duration ?? -1) - (a.duration ?? -1);
    else if (sort === "listens") d = b.listen_count - a.listen_count;
    return d || inOrder(a, b);
  });
}

/** `folder`: "all", "" for tracks in no folder, or a folder's name. */
export function filterTracks<T extends TrackLike>(tracks: readonly T[], query: string, folder: string): T[] {
  const needle = query.trim().toLowerCase();
  return tracks.filter((t) => (folder === "all" || (t.folder ?? "") === folder) && (!needle || t.title.toLowerCase().includes(needle)));
}

export function folderCounts(tracks: readonly TrackLike[]): { folders: { name: string; count: number }[]; loose: number } {
  const map = new Map<string, number>();
  let loose = 0;
  for (const t of tracks) {
    if (t.folder) map.set(t.folder, (map.get(t.folder) ?? 0) + 1);
    else loose += 1;
  }
  return { folders: [...map].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), loose };
}

/** How long and how big a set of tracks is. `unknown` counts tracks whose length was never measured. */
export function trackTotals(tracks: readonly TrackLike[]): { seconds: number; bytes: number; unknown: number } {
  let seconds = 0;
  let bytes = 0;
  let unknown = 0;
  for (const t of tracks) {
    bytes += t.bytes || 0;
    if (t.duration != null && Number.isFinite(t.duration) && t.duration > 0) seconds += t.duration;
    else unknown += 1;
  }
  return { seconds, bytes, unknown };
}

/** Take the item at `from` out and put it in at `to`. Out-of-range moves change nothing. */
export function reorder<T>(items: readonly T[], from: number, to: number): T[] {
  const out = [...items];
  if (from < 0 || from >= out.length || to < 0 || to >= out.length || from === to) return out;
  const [moved] = out.splice(from, 1);
  out.splice(to, 0, moved);
  return out;
}

/** A name for a downloaded track: its title plus the extension its file has. */
export function downloadName(title: string, path: string, mime?: string | null): string {
  const stem = title.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+/, "").slice(0, 120) || "track";
  const fromPath = /\.([a-z0-9]{2,5})$/i.exec(path)?.[1]?.toLowerCase();
  const fromMime: Record<string, string> = { "audio/mpeg": "mp3", "audio/wav": "wav", "audio/x-wav": "wav", "audio/mp4": "m4a", "video/mp4": "m4a", "audio/flac": "flac", "audio/ogg": "ogg", "audio/aac": "aac", "audio/webm": "webm" };
  const ext = fromPath ?? fromMime[(mime ?? "").split(";")[0].trim().toLowerCase()] ?? "mp3";
  return stem.toLowerCase().endsWith(`.${ext}`) ? stem : `${stem}.${ext}`;
}

// ---------------------------------------------------------------------------
// The player

export type RepeatMode = "off" | "all" | "one";

export const nextRepeat = (mode: RepeatMode): RepeatMode => (mode === "off" ? "all" : mode === "all" ? "one" : "off");
export const REPEAT_LABEL: Record<RepeatMode, string> = { off: "Repeat is off", all: "Repeating the whole cut", one: "Repeating this track" };

export const RATES = [0.5, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2] as const;

/** The next slower (-1) or faster (+1) speed, stopping at the ends. A speed that is not on the list snaps to the nearest first. */
export function stepRate(rate: number, dir: -1 | 1): number {
  let at = 0;
  for (let i = 1; i < RATES.length; i++) if (Math.abs(RATES[i] - rate) < Math.abs(RATES[at] - rate)) at = i;
  return RATES[Math.min(RATES.length - 1, Math.max(0, at + dir))];
}

export const clampVolume = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, Math.round(v * 100) / 100)) : 1);

/** Move `delta` seconds from `t`, staying inside the track. */
export function seekBy(t: number, delta: number, duration: number): number {
  const end = Number.isFinite(duration) && duration > 0 ? duration : 0;
  return Math.min(end, Math.max(0, t + delta));
}

/** The digit keys jump through the track: 0 is the start, 5 the middle, 9 nine tenths in. */
export const digitSeek = (digit: number, duration: number): number => (duration > 0 ? (Math.min(9, Math.max(0, digit)) / 10) * duration : 0);

/** A repeatable shuffle: the same seed gives the same order, so "previous" can walk back through it. */
export function shuffled<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  let s = seed >>> 0 || 1;
  for (let i = out.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The order tracks play in: the queue as it is, or shuffled with the current track kept where it started. */
export function playOrder(queue: readonly string[], shuffle: boolean, seed: number, startId?: string): string[] {
  if (!shuffle) return [...queue];
  const rest = shuffled(queue.filter((id) => id !== startId), seed);
  return startId && queue.includes(startId) ? [startId, ...rest] : rest;
}

/**
 * What plays after (dir 1) or before (dir -1) the current track. Null means "stop here".
 * "Repeat all" wraps around; "repeat one" only repeats when the track ends by itself (`ended`),
 * so pressing Next still moves on.
 */
export function neighbour(order: readonly string[], currentId: string, dir: -1 | 1, repeat: RepeatMode, ended = false): string | null {
  if (!order.length) return null;
  if (ended && repeat === "one") return currentId;
  const at = order.indexOf(currentId);
  if (at < 0) return order[0];
  const next = at + dir;
  if (next >= 0 && next < order.length) return order[next];
  return repeat === "all" ? order[(next + order.length) % order.length] : null;
}

/** Whether to pick a track up where it was left: not for the first seconds, and not when it was nearly over. */
export function resumeAt(saved: number | null | undefined, duration: number): number {
  if (saved == null || !Number.isFinite(saved) || !Number.isFinite(duration) || duration <= 0) return 0;
  return saved > 5 && saved < duration - 8 ? saved : 0;
}

export type PlayerAction =
  | "toggle"
  | "back5"
  | "forward5"
  | "back15"
  | "forward15"
  | "volumeUp"
  | "volumeDown"
  | "mute"
  | "next"
  | "previous"
  | "loop"
  | "loopA"
  | "loopB"
  | "repeat"
  | "shuffle"
  | "slower"
  | "faster"
  | "cue"
  | { seekDigit: number };

/** The player's keys. Null for a key it does not use, and for any key pressed with Ctrl, Cmd or Alt. */
export function playerKey(e: { key: string; shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }): PlayerAction | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  switch (k) {
    case " ":
    case "k":
      return "toggle";
    case "ArrowLeft":
      return e.shiftKey ? "back15" : "back5";
    case "ArrowRight":
      return e.shiftKey ? "forward15" : "forward5";
    case "j":
      return "back15";
    case "ArrowUp":
      return "volumeUp";
    case "ArrowDown":
      return "volumeDown";
    case "m":
      return "mute";
    case "n":
      return e.shiftKey ? "next" : null;
    case "p":
      return e.shiftKey ? "previous" : null;
    case "l":
      return "loop";
    case "[":
      return "loopA";
    case "]":
      return "loopB";
    case "r":
      return "repeat";
    case "s":
      return e.shiftKey ? "shuffle" : null;
    case ",":
    case "<":
      return "slower";
    case ".":
    case ">":
      return "faster";
    case "c":
      return e.shiftKey ? "cue" : null;
    default:
      return /^[0-9]$/.test(k) ? { seekDigit: Number(k) } : null;
  }
}

export const PLAYER_KEYS: { keys: string; does: string }[] = [
  { keys: "Space or K", does: "Play or pause" },
  { keys: "← →", does: "Back or forward 5 seconds (hold Shift for 15)" },
  { keys: "↑ ↓", does: "Volume" },
  { keys: "M", does: "Mute" },
  { keys: "Shift+N, Shift+P", does: "Next or previous track" },
  { keys: "0 to 9", does: "Jump through the track" },
  { keys: "[ ]", does: "Set loop start and end" },
  { keys: "L", does: "Loop on or off" },
  { keys: "R", does: "Repeat: off, cut, track" },
  { keys: "Shift+S", does: "Shuffle" },
  { keys: ", .", does: "Slower or faster" },
  { keys: "Shift+C", does: "Add a cue note here" },
];

// ---------------------------------------------------------------------------
// Cue notes: "0:42 — the hat is late". Kept on the device, per track.

export interface CueNote {
  id: string;
  /** seconds into the track */
  at: number;
  text: string;
}

export const MAX_CUES = 60;

export function addCue(cues: readonly CueNote[], at: number, text: string, id: string): CueNote[] {
  const clean = text.trim().slice(0, 200);
  if (!clean || cues.length >= MAX_CUES) return [...cues];
  return [...cues, { id, at: Math.max(0, Math.round(at * 10) / 10), text: clean }].sort((a, b) => a.at - b.at);
}

export const removeCue = (cues: readonly CueNote[], id: string): CueNote[] => cues.filter((c) => c.id !== id);

/** The notes as plain text, to send to whoever is fixing the mix. */
export function cuesText(title: string, cues: readonly CueNote[]): string {
  if (!cues.length) return `${title}: no notes`;
  return [`${title}`, ...cues.map((c) => `${fmtClock(c.at)}  ${c.text}`)].join("\n");
}

/** Stored notes → notes this build can trust. */
export function parseCues(raw: unknown): CueNote[] {
  if (!Array.isArray(raw)) return [];
  const out: CueNote[] = [];
  for (const r of raw.slice(0, MAX_CUES)) {
    if (!r || typeof r !== "object") continue;
    const c = r as Record<string, unknown>;
    if (typeof c.id !== "string" || typeof c.text !== "string" || typeof c.at !== "number" || !Number.isFinite(c.at) || !c.text.trim()) continue;
    out.push({ id: c.id.slice(0, 40), at: Math.max(0, c.at), text: c.text.slice(0, 200) });
  }
  return out.sort((a, b) => a.at - b.at);
}

// ---------------------------------------------------------------------------
// Share links

export const EXPIRY_PRESETS: { hours: number | null; label: string }[] = [
  { hours: 1, label: "1 hour" },
  { hours: 24, label: "1 day" },
  { hours: 168, label: "1 week" },
  { hours: 720, label: "30 days" },
  { hours: null, label: "Never" },
];

/** What a person typed for "hours" → whole hours from 1 to a year, or null for "never". */
export function cleanHours(input: string | number | null | undefined): number | null {
  const n = typeof input === "number" ? input : Number(String(input ?? "").trim());
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(8760, Math.max(1, Math.round(n)));
}

export function isExpired(expiresAt: string | null | undefined, now = Date.now()): boolean {
  return !!expiresAt && Date.parse(expiresAt) <= now;
}

/** "never expires", "expired", "expires in 40 min", "expires in 5 h", "expires in 3 days" */
export function expiryText(expiresAt: string | null | undefined, now = Date.now()): string {
  if (!expiresAt) return "never expires";
  const left = (Date.parse(expiresAt) - now) / 1000;
  if (!Number.isFinite(left)) return "never expires";
  if (left <= 0) return "expired";
  if (left < 3600) return `expires in ${Math.max(1, Math.round(left / 60))} min`;
  if (left < 86400 * 2) return `expires in ${Math.round(left / 3600)} h`;
  return `expires in ${Math.round(left / 86400)} days`;
}

const PASS_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"; // no l, i, o, 0 or 1: nothing to misread over the phone

/** A password that is easy to read out: three groups of four, from random bytes. */
export function makePassword(random: Uint8Array): string {
  const chars = Array.from(random.slice(0, 12), (b) => PASS_ALPHABET[b % PASS_ALPHABET.length]);
  while (chars.length < 12) chars.push("x");
  return `${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars.slice(8, 12).join("")}`;
}

/** The text to send with a link. The password goes in only when asked for. */
export function shareMessage(title: string, url: string, o: { expiresAt?: string | null; password?: string; now?: number } = {}): string {
  const lines = [`${title} (work in progress)`, url];
  if (o.password) lines.push(`Password: ${o.password}`);
  if (o.expiresAt) lines.push(`The link ${expiryText(o.expiresAt, o.now)}.`);
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Who listened

export function listenSummary(listens: readonly ListenLike[], now = Date.now()) {
  const day = 86400_000;
  const people = new Set<string>();
  const perTrack = new Map<string, number>();
  let today = 0;
  let week = 0;
  for (const l of listens) {
    const t = Date.parse(l.created_at);
    if (now - t < day) today += 1;
    if (now - t < 7 * day) week += 1;
    people.add(l.listener_id ?? `guest:${l.guest_name ?? "anonymous"}`);
    if (l.track_id) perTrack.set(l.track_id, (perTrack.get(l.track_id) ?? 0) + 1);
  }
  let topTrackId: string | null = null;
  let top = 0;
  for (const [id, n] of perTrack) {
    if (n > top) {
      top = n;
      topTrackId = id;
    }
  }
  return { total: listens.length, today, week, people: people.size, topTrackId, topCount: top };
}

/** Listens under the day they happened on, newest day first: "Today", "Yesterday", then the date. */
export function listensByDay<T extends ListenLike>(listens: readonly T[], now = Date.now()): { day: string; items: T[] }[] {
  const start = (ms: number) => {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  const today = start(now);
  const groups = new Map<number, T[]>();
  for (const l of [...listens].sort((a, b) => b.created_at.localeCompare(a.created_at))) {
    const key = start(Date.parse(l.created_at));
    if (!Number.isFinite(key)) continue;
    const list = groups.get(key);
    if (list) list.push(l);
    else groups.set(key, [l]);
  }
  return [...groups].map(([key, items]) => ({
    day: key === today ? "Today" : key === today - 86400_000 ? "Yesterday" : new Date(key).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }),
    items,
  }));
}

/** The listens as a spreadsheet. `who` and `track` turn ids into names. */
export function listensCsv<T extends ListenLike>(listens: readonly T[], who: (l: T) => string, track: (id: string | null) => string): string {
  const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return ["When,Listener,Track", ...listens.map((l) => [cell(l.created_at), cell(who(l)), cell(track(l.track_id))].join(","))].join("\n");
}

// ---------------------------------------------------------------------------
// What the device remembers

export interface PlayerPrefs {
  volume: number;
  muted: boolean;
  rate: number;
  repeat: RepeatMode;
  shuffle: boolean;
  /** the tools row under the transport is open */
  expanded: boolean;
}

export const DEFAULT_PLAYER_PREFS: PlayerPrefs = { volume: 1, muted: false, rate: 1, repeat: "off", shuffle: false, expanded: true };

export function parsePlayerPrefs(raw: unknown): PlayerPrefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rate = typeof r.rate === "number" && Number.isFinite(r.rate) ? Math.min(2, Math.max(0.5, r.rate)) : 1;
  return {
    volume: typeof r.volume === "number" ? clampVolume(r.volume) : 1,
    muted: r.muted === true,
    rate,
    repeat: r.repeat === "all" || r.repeat === "one" ? r.repeat : "off",
    shuffle: r.shuffle === true,
    expanded: r.expanded !== false,
  };
}

/** Set `key` in a keyed record that must not grow without end: past `cap` entries the oldest go first. */
export function putCapped<T>(map: Record<string, T>, key: string, value: T, cap: number): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [k, v] of Object.entries(map)) if (k !== key) out[k] = v;
  out[key] = value;
  const keys = Object.keys(out);
  for (const k of keys.slice(0, Math.max(0, keys.length - cap))) delete out[k];
  return out;
}

export interface RecentPlay {
  projectId: string;
  trackId: string;
  title: string;
  at: number;
}

/** Newest first, one entry per track, at most `cap`. */
export function pushRecent(list: readonly RecentPlay[], play: RecentPlay, cap = 8): RecentPlay[] {
  return [play, ...list.filter((r) => r.trackId !== play.trackId)].slice(0, cap);
}

export function parseRecent(raw: unknown): RecentPlay[] {
  if (!Array.isArray(raw)) return [];
  const out: RecentPlay[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const p = r as Record<string, unknown>;
    if (typeof p.projectId === "string" && typeof p.trackId === "string" && typeof p.title === "string" && typeof p.at === "number") {
      out.push({ projectId: p.projectId, trackId: p.trackId, title: p.title.slice(0, 200), at: p.at });
    }
  }
  return out.slice(0, 24);
}
