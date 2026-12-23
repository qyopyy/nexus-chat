/**
 * Mega chat helpers (device-local) — edit history, reaction summaries,
 * quote cards, jump-to-date, quiet hours, bookmark folders, emoji
 * frequents, scheduled statuses and typing-name formatting.
 *
 * Everything here is pure logic plus guarded localStorage helpers, in the
 * same style as activityStreak.ts. Edit history can only contain versions
 * this device actually saw (the server keeps just the latest text), and
 * the UI says so wherever it is shown.
 */

/* ── edit history ──────────────────────────────────────────────────── */

export type EditVersion = { content: string; at: number };
export type EditHistoryMap = Record<string, EditVersion[]>;

export const EDIT_HISTORY_CAP = 20;

/** Append a newly-seen version of a message. No-op when identical to the last seen version. */
export function recordEditVersion(map: EditHistoryMap, messageId: string, content: string, at: number): EditHistoryMap {
  const prev = map[messageId] ?? [];
  if (prev.length && prev[prev.length - 1].content === content) return map;
  const next = [...prev, { content, at }].slice(-EDIT_HISTORY_CAP);
  return { ...map, [messageId]: next };
}

export function parseEditHistory(raw: string | null): EditHistoryMap {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    const out: EditHistoryMap = {};
    for (const [id, list] of Object.entries(v)) {
      if (!Array.isArray(list)) continue;
      const versions = list.filter(
        (x): x is EditVersion =>
          !!x && typeof x === "object" && typeof (x as EditVersion).content === "string" && typeof (x as EditVersion).at === "number",
      );
      if (versions.length) out[id] = versions.slice(-EDIT_HISTORY_CAP);
    }
    return out;
  } catch {
    return {};
  }
}

const EDIT_KEY = "nexus:mega:edit-history";

export function loadEditHistory(): EditHistoryMap {
  try {
    return parseEditHistory(localStorage.getItem(EDIT_KEY));
  } catch {
    return {};
  }
}

export function saveEditHistory(map: EditHistoryMap): void {
  try {
    localStorage.setItem(EDIT_KEY, JSON.stringify(map));
  } catch {
    /* storage full/blocked */
  }
}

/* ── line diff ─────────────────────────────────────────────────────── */

export type DiffLine = { type: "same" | "add" | "del"; text: string };

/** Small LCS line diff (inputs are capped so the DP table stays tiny). */
export function diffLines(a: string, b: string, cap = 200): DiffLine[] {
  const la = a.split("\n").slice(0, cap);
  const lb = b.split("\n").slice(0, cap);
  const dp: number[][] = Array.from({ length: la.length + 1 }, () => new Array<number>(lb.length + 1).fill(0));
  for (let i = la.length - 1; i >= 0; i--) {
    for (let j = lb.length - 1; j >= 0; j--) {
      dp[i][j] = la[i] === lb[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < la.length && j < lb.length) {
    if (la[i] === lb[j]) {
      out.push({ type: "same", text: la[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ type: "del", text: la[i] });
      i++;
    } else {
      out.push({ type: "add", text: lb[j] });
      j++;
    }
  }
  while (i < la.length) out.push({ type: "del", text: la[i++] });
  while (j < lb.length) out.push({ type: "add", text: lb[j++] });
  return out;
}

export function diffCounts(diff: DiffLine[]): { added: number; removed: number } {
  return {
    added: diff.filter((d) => d.type === "add").length,
    removed: diff.filter((d) => d.type === "del").length,
  };
}

/* ── reactions summary ─────────────────────────────────────────────── */

export type ReactionLike = { emoji: string; user_id: string };
export type ReactionSummary = { emoji: string; userIds: string[]; count: number };

/** Group reactions per emoji, most-used first, with the people behind each. */
export function summariseReactions(reactions: readonly ReactionLike[]): ReactionSummary[] {
  const by = new Map<string, string[]>();
  for (const r of reactions) {
    const list = by.get(r.emoji) ?? [];
    if (!list.includes(r.user_id)) list.push(r.user_id);
    by.set(r.emoji, list);
  }
  return [...by.entries()]
    .map(([emoji, userIds]) => ({ emoji, userIds, count: userIds.length }))
    .sort((a, b) => b.count - a.count || a.emoji.localeCompare(b.emoji));
}

/* ── quote card ────────────────────────────────────────────────────── */

/** Plain-text quote card for a message, ready to paste anywhere. */
export function quoteCardText(input: { author: string; content: string; when: string }): string {
  const body = input.content.trim().split("\n").map((l) => `│ ${l}`).join("\n");
  return `❝ ${input.author} · ${input.when}\n${body}`;
}

/* ── jump to date ──────────────────────────────────────────────────── */

export type DatedMessage = { id: string; created_at: string };

/** First message (list is oldest→newest) created on or after the given local day. */
export function jumpTargetForDate(messages: readonly DatedMessage[], day: string): string | null {
  const start = new Date(`${day}T00:00:00`).getTime();
  if (Number.isNaN(start)) return null;
  for (const m of messages) {
    if (new Date(m.created_at).getTime() >= start) return m.id;
  }
  return null;
}

/** Distinct local days present in a message list, newest first — for the date jump picker. */
export function messageDays(messages: readonly DatedMessage[]): string[] {
  const seen = new Set<string>();
  for (const m of messages) {
    const d = new Date(m.created_at);
    if (Number.isNaN(d.getTime())) continue;
    const p = (n: number) => String(n).padStart(2, "0");
    seen.add(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`);
  }
  return [...seen].sort().reverse();
}

/* ── poll results export ───────────────────────────────────────────── */

/** Poll results as CSV text (option, votes, percent), ready to download or paste into a sheet. */
export function pollResultsCsv(question: string, options: readonly string[], counts: readonly number[]): string {
  const total = counts.reduce((n, c) => n + c, 0);
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const rows = options.map((o, i) => {
    const pct = total ? Math.round(((counts[i] ?? 0) / total) * 100) : 0;
    return `${esc(o)},${counts[i] ?? 0},${pct}%`;
  });
  return [`Poll: ${question}`, "option,votes,percent", ...rows, `Total,${total},`].join("\n");
}

/* ── quiet hours (per-chat mute schedule, device-local) ────────────── */

export type QuietHours = { enabled: boolean; startMin: number; endMin: number };
export const QUIET_OFF: QuietHours = { enabled: false, startMin: 22 * 60, endMin: 7 * 60 };
export type QuietMap = Record<string, QuietHours>;

/** True when `date` falls inside the quiet window (wraps past midnight). */
export function isQuietAt(q: QuietHours, date: Date): boolean {
  if (!q.enabled) return false;
  const mins = date.getHours() * 60 + date.getMinutes();
  if (q.startMin === q.endMin) return false;
  return q.startMin < q.endMin ? mins >= q.startMin && mins < q.endMin : mins >= q.startMin || mins < q.endMin;
}

export function parseQuietMap(raw: string | null): QuietMap {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as Record<string, Partial<QuietHours>>;
    const out: QuietMap = {};
    for (const [id, q] of Object.entries(v)) {
      if (q && typeof q.startMin === "number" && typeof q.endMin === "number") {
        out[id] = {
          enabled: !!q.enabled,
          startMin: Math.max(0, Math.min(1439, Math.floor(q.startMin))),
          endMin: Math.max(0, Math.min(1439, Math.floor(q.endMin))),
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

const QUIET_KEY = "nexus:mega:quiet-hours";

export function loadQuietHours(conversationId: string): QuietHours {
  try {
    return parseQuietMap(localStorage.getItem(QUIET_KEY))[conversationId] ?? QUIET_OFF;
  } catch {
    return QUIET_OFF;
  }
}

export function saveQuietHours(conversationId: string, q: QuietHours): void {
  try {
    const map = parseQuietMap(localStorage.getItem(QUIET_KEY));
    map[conversationId] = q;
    localStorage.setItem(QUIET_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

/* ── reminder snooze math ──────────────────────────────────────────── */

/** Minutes from `from` until the next occurrence of `weekday` (0=Sun…6=Sat) at `hour`:00 local. Always in the future. */
export function minutesUntilWeekday(from: Date, weekday: number, hour: number): number {
  const target = new Date(from);
  target.setHours(hour, 0, 0, 0);
  let add = (weekday - from.getDay() + 7) % 7;
  if (add === 0 && target.getTime() <= from.getTime()) add = 7;
  target.setDate(target.getDate() + add);
  return Math.max(1, Math.round((target.getTime() - from.getTime()) / 60000));
}

/* ── bookmark folders (extend Saved/Kept, device-local) ───────────── */

export type BookmarkFolders = Record<string, string>; // messageId -> folder name

export function parseBookmarkFolders(raw: string | null): BookmarkFolders {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    const out: BookmarkFolders = {};
    for (const [id, f] of Object.entries(v)) if (typeof f === "string" && f.trim()) out[id] = f.trim().slice(0, 40);
    return out;
  } catch {
    return {};
  }
}

export function setBookmarkFolder(map: BookmarkFolders, messageId: string, folder: string | null): BookmarkFolders {
  const next = { ...map };
  if (!folder || !folder.trim()) delete next[messageId];
  else next[messageId] = folder.trim().slice(0, 40);
  return next;
}

export function folderNames(map: BookmarkFolders): string[] {
  return [...new Set(Object.values(map))].sort((a, b) => a.localeCompare(b));
}

const FOLDER_KEY = "nexus:mega:bookmark-folders";

export function loadBookmarkFolders(): BookmarkFolders {
  try {
    return parseBookmarkFolders(localStorage.getItem(FOLDER_KEY));
  } catch {
    return {};
  }
}

export function saveBookmarkFolders(map: BookmarkFolders): void {
  try {
    localStorage.setItem(FOLDER_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

/** Saved messages as a plain-text export. */
export function savedExportText(rows: readonly { author: string; when: string; content: string }[]): string {
  return rows.map((r) => `[${r.when}] ${r.author}: ${r.content}`).join("\n\n");
}

/* ── emoji frequents / recents (device-local) ──────────────────────── */

export type EmojiUsage = Record<string, { count: number; last: number }>;

export function recordEmojiUse(usage: EmojiUsage, emoji: string, at: number): EmojiUsage {
  const prev = usage[emoji] ?? { count: 0, last: 0 };
  return { ...usage, [emoji]: { count: prev.count + 1, last: at } };
}

export function frequentEmojis(usage: EmojiUsage, n = 3): string[] {
  return Object.entries(usage)
    .sort((a, b) => b[1].count - a[1].count || b[1].last - a[1].last)
    .slice(0, n)
    .map(([e]) => e);
}

export function recentEmojis(usage: EmojiUsage, n = 8): string[] {
  return Object.entries(usage)
    .sort((a, b) => b[1].last - a[1].last)
    .slice(0, n)
    .map(([e]) => e);
}

export function parseEmojiUsage(raw: string | null): EmojiUsage {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as Record<string, { count?: unknown; last?: unknown }>;
    const out: EmojiUsage = {};
    for (const [e, u] of Object.entries(v)) {
      if (u && typeof u.count === "number" && typeof u.last === "number") out[e] = { count: u.count, last: u.last };
    }
    return out;
  } catch {
    return {};
  }
}

const EMOJI_KEY = "nexus:mega:emoji-usage";

export function loadEmojiUsage(): EmojiUsage {
  try {
    return parseEmojiUsage(localStorage.getItem(EMOJI_KEY));
  } catch {
    return {};
  }
}

export function bumpEmojiUsage(emoji: string): void {
  try {
    localStorage.setItem(EMOJI_KEY, JSON.stringify(recordEmojiUse(loadEmojiUsage(), emoji, Date.now())));
  } catch {
    /* ignore */
  }
}

/* ── scheduled statuses (device-local queue) ──────────────────────── */

export type ScheduledStatus = { id: string; text: string; at: number };

export function parseScheduledStatuses(raw: string | null): ScheduledStatus[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter(
      (x): x is ScheduledStatus =>
        !!x && typeof x === "object" && typeof (x as ScheduledStatus).id === "string" &&
        typeof (x as ScheduledStatus).text === "string" && typeof (x as ScheduledStatus).at === "number",
    );
  } catch {
    return [];
  }
}

/** Split the queue into statuses due at `now` and the ones still waiting. */
export function dueScheduledStatuses(list: readonly ScheduledStatus[], now: number): { due: ScheduledStatus[]; pending: ScheduledStatus[] } {
  return {
    due: list.filter((s) => s.at <= now),
    pending: list.filter((s) => s.at > now),
  };
}

const STATUS_KEY = "nexus:mega:scheduled-statuses";

export function loadScheduledStatuses(): ScheduledStatus[] {
  try {
    return parseScheduledStatuses(localStorage.getItem(STATUS_KEY));
  } catch {
    return [];
  }
}

export function saveScheduledStatuses(list: ScheduledStatus[]): void {
  try {
    localStorage.setItem(STATUS_KEY, JSON.stringify(list.slice(0, 20)));
  } catch {
    /* ignore */
  }
}

/* ── pin notes (device-local) ──────────────────────────────────────── */

export type PinNotes = Record<string, string>;

export function parsePinNotes(raw: string | null): PinNotes {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    const out: PinNotes = {};
    for (const [id, n] of Object.entries(v)) if (typeof n === "string" && n.trim()) out[id] = n.trim().slice(0, 120);
    return out;
  } catch {
    return {};
  }
}

const PIN_NOTE_KEY = "nexus:mega:pin-notes";

export function loadPinNotes(): PinNotes {
  try {
    return parsePinNotes(localStorage.getItem(PIN_NOTE_KEY));
  } catch {
    return {};
  }
}

export function savePinNote(messageId: string, note: string | null): PinNotes {
  const map = loadPinNotes();
  if (!note || !note.trim()) delete map[messageId];
  else map[messageId] = note.trim().slice(0, 120);
  try {
    localStorage.setItem(PIN_NOTE_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
  return map;
}

/* ── typing names ──────────────────────────────────────────────────── */

/** "Ada is typing" / "Ada and Bo are typing" / "Ada, Bo and Cy are typing" / "Ada, Bo and 3 others are typing". */
export function typingNames(names: readonly string[]): string {
  if (names.length === 0) return "";
  if (names.length === 1) return `${names[0]} is typing`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing`;
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]} are typing`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} others are typing`;
}

/* ── member search ids ─────────────────────────────────────────────── */

export type MemberIdsSource = {
  channels: Record<string, readonly { id: string; space_id?: string | null }[]>;
  spaceMembers: Record<string, readonly { user_id: string }[]>;
  chatList: readonly { id: string; other_user_id?: string | null }[];
};

/**
 * Who belongs to the conversation the member-search modal shows.
 *
 * Extracted from MemberSearchModal (1.64.0): the modal used to compute
 * this inside a zustand selector, and both return paths fabricated a
 * fresh array — `.map(...)` for server channels, `[...ids]` for chats.
 * Zustand v5 reads hooks through useSyncExternalStore with an Object.is
 * snapshot check, so a selector that mints a new array per call loops
 * React until error #185 ("Maximum update depth exceeded") — the same
 * crash family as the 1.58.1 Settings fix. The component now subscribes
 * to the stable slices and memoizes this pure function instead.
 *
 * Semantics (unchanged): a server channel lists its space members; any
 * other conversation lists the DM partner plus everyone in the read
 * receipts map.
 */
export function memberIdsForConversation(src: MemberIdsSource, conversationId: string, readUserIds: readonly string[]): string[] {
  let channelSpaceId: string | null | undefined;
  for (const list of Object.values(src.channels)) {
    const ch = list.find((c) => c.id === conversationId);
    if (ch) {
      channelSpaceId = ch.space_id;
      break;
    }
  }
  if (channelSpaceId) return (src.spaceMembers[channelSpaceId] ?? []).map((m) => m.user_id);
  const chat = src.chatList.find((c) => c.id === conversationId);
  const ids = new Set<string>();
  if (chat?.other_user_id) ids.add(chat.other_user_id);
  for (const id of readUserIds) ids.add(id);
  return [...ids];
}
