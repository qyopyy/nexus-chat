/**
 * Nightly social batch — pure logic for scheduled messages, a profile
 * guestbook, mood status, poll templates and a birthday calendar.
 * Everything here is dependency-free; the only side effects are the small
 * localStorage helpers, guarded exactly like activityStreak.ts so they are
 * safe to call outside a browser.
 */

/* ------------------------------------------------------------------ */
/* Shared date helpers                                                 */
/* ------------------------------------------------------------------ */

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const pad = (n: number) => String(n).padStart(2, "0");

function timeLabel(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Whole calendar days from a to b, DST-proof via UTC day stamps. */
function calendarDayDiff(a: Date, b: Date): number {
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ub - ua) / 86_400_000);
}

/* ------------------------------------------------------------------ */
/* 1. Scheduled messages                                               */
/* ------------------------------------------------------------------ */

export type ScheduledMessage = {
  id: string;
  chatId: string;
  chatLabel: string;
  text: string;
  sendAt: number;
  createdAt: number;
};

export const MAX_SCHEDULED = 50;
const SCHEDULED_KEY = "nexus:scheduled-messages";

let scheduledCounter = 0;

export function createScheduled(input: {
  id?: string;
  chatId: string;
  chatLabel: string;
  text: string;
  sendAt: number;
  createdAt?: number;
}): ScheduledMessage {
  const id =
    input.id ??
    `sched-${Date.now().toString(36)}-${(++scheduledCounter).toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
  return {
    id,
    chatId: input.chatId,
    chatLabel: input.chatLabel,
    text: input.text,
    sendAt: input.sendAt,
    createdAt: input.createdAt ?? Date.now(),
  };
}

/** Messages whose send time has arrived, in send order. */
export function dueMessages(list: ScheduledMessage[], now: number): ScheduledMessage[] {
  return sortScheduled(list.filter((m) => m.sendAt <= now));
}

/** Soonest first; ties broken by creation order. Returns a new array. */
export function sortScheduled(list: ScheduledMessage[]): ScheduledMessage[] {
  return [...list].sort((a, b) => a.sendAt - b.sendAt || a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

/** "Today 18:30", "Tomorrow 09:00", or "Mon 29 Dec 09:00". */
export function scheduledLabel(sendAt: number, now: number): string {
  const d = new Date(sendAt);
  const diff = calendarDayDiff(new Date(now), d);
  if (diff === 0) return `Today ${timeLabel(d)}`;
  if (diff === 1) return `Tomorrow ${timeLabel(d)}`;
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${timeLabel(d)}`;
}

/** Append respecting the MAX_SCHEDULED cap. */
export function addScheduled(
  list: ScheduledMessage[],
  item: ScheduledMessage,
): { list: ScheduledMessage[]; error?: string } {
  if (list.length >= MAX_SCHEDULED) {
    return { list, error: `You can schedule at most ${MAX_SCHEDULED} messages.` };
  }
  return { list: sortScheduled([...list, item]) };
}

export function parseScheduled(raw: string | null): ScheduledMessage[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter(
      (m): m is ScheduledMessage =>
        !!m &&
        typeof m === "object" &&
        typeof (m as ScheduledMessage).id === "string" &&
        typeof (m as ScheduledMessage).chatId === "string" &&
        typeof (m as ScheduledMessage).text === "string" &&
        typeof (m as ScheduledMessage).sendAt === "number",
    );
  } catch {
    return [];
  }
}

export function loadScheduled(): ScheduledMessage[] {
  try {
    return parseScheduled(localStorage.getItem(SCHEDULED_KEY));
  } catch {
    return [];
  }
}

export function saveScheduled(list: ScheduledMessage[]): void {
  try {
    localStorage.setItem(SCHEDULED_KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable — scheduling stays in memory */
  }
}

/* ------------------------------------------------------------------ */
/* 2. Profile guestbook                                                */
/* ------------------------------------------------------------------ */

export type GuestbookEntry = { id: string; author: string; text: string; emoji: string; at: number };

export const GUESTBOOK_MAX_CHARS = 200;
const GUESTBOOK_KEY = "nexus:profile-guestbook";

export function validateEntry(text: string): { ok: boolean; error?: string } {
  const trimmed = (text ?? "").trim();
  if (!trimmed) return { ok: false, error: "Write something first." };
  if (trimmed.length > GUESTBOOK_MAX_CHARS) {
    return { ok: false, error: `Keep it under ${GUESTBOOK_MAX_CHARS} characters.` };
  }
  return { ok: true };
}

/** Newest first. Returns a new array. */
export function sortGuestbook(entries: GuestbookEntry[]): GuestbookEntry[] {
  return [...entries].sort((a, b) => b.at - a.at || b.id.localeCompare(a.id));
}

export function guestbookStats(entries: GuestbookEntry[]): {
  count: number;
  uniqueAuthors: number;
  lastAt: number | null;
} {
  if (!entries.length) return { count: 0, uniqueAuthors: 0, lastAt: null };
  return {
    count: entries.length,
    uniqueAuthors: new Set(entries.map((e) => e.author)).size,
    lastAt: Math.max(...entries.map((e) => e.at)),
  };
}

export function parseGuestbook(raw: string | null): GuestbookEntry[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter(
      (e): e is GuestbookEntry =>
        !!e &&
        typeof e === "object" &&
        typeof (e as GuestbookEntry).id === "string" &&
        typeof (e as GuestbookEntry).author === "string" &&
        typeof (e as GuestbookEntry).text === "string" &&
        typeof (e as GuestbookEntry).at === "number",
    );
  } catch {
    return [];
  }
}

export function loadGuestbook(): GuestbookEntry[] {
  try {
    return parseGuestbook(localStorage.getItem(GUESTBOOK_KEY));
  } catch {
    return [];
  }
}

export function saveGuestbook(entries: GuestbookEntry[]): void {
  try {
    localStorage.setItem(GUESTBOOK_KEY, JSON.stringify(entries));
  } catch {
    /* storage unavailable */
  }
}

/* ------------------------------------------------------------------ */
/* 3. Mood status                                                      */
/* ------------------------------------------------------------------ */

export type Mood = { id: string; emoji: string; label: string; color: string };

export const MOODS: Mood[] = [
  { id: "vibing", emoji: "🎶", label: "Vibing", color: "#a78bfa" },
  { id: "focused", emoji: "🎯", label: "Focused", color: "#38bdf8" },
  { id: "studio", emoji: "🎧", label: "In the studio", color: "#f472b6" },
  { id: "sleepy", emoji: "😴", label: "Sleepy", color: "#94a3b8" },
  { id: "festive", emoji: "🎄", label: "Festive", color: "#4ade80" },
  { id: "grinding", emoji: "💪", label: "Grinding", color: "#fb923c" },
  { id: "chill", emoji: "😌", label: "Chill", color: "#2dd4bf" },
  { id: "hype", emoji: "🔥", label: "Hype", color: "#f87171" },
  { id: "lowkey", emoji: "🌙", label: "Lowkey", color: "#818cf8" },
  { id: "celebrating", emoji: "🎉", label: "Celebrating", color: "#facc15" },
];

export type MoodStatus = { moodId: string; note: string; expiresAt: number | null };

export const MOOD_DURATIONS: { id: string; label: string; ms: number | null }[] = [
  { id: "1h", label: "1 hour", ms: 3_600_000 },
  { id: "4h", label: "4 hours", ms: 14_400_000 },
  { id: "tonight", label: "Tonight", ms: 28_800_000 },
  { id: "24h", label: "24 hours", ms: 86_400_000 },
  { id: "forever", label: "Until I change it", ms: null },
];

export function moodById(moodId: string): Mood | null {
  return MOODS.find((m) => m.id === moodId) ?? null;
}

export function moodActive(mood: MoodStatus | null | undefined, now: number): boolean {
  if (!mood || !moodById(mood.moodId)) return false;
  return mood.expiresAt === null || mood.expiresAt > now;
}

function remainingLabel(msLeft: number): string {
  const totalMinutes = Math.max(1, Math.round(msLeft / 60_000));
  if (totalMinutes < 60) return `${totalMinutes}m left`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `${hours}h left` : `${hours}h ${minutes}m left`;
}

/** "🎧 In the studio — finishing the mix · 2h left". Empty when inactive. */
export function moodLabel(mood: MoodStatus | null | undefined, now: number): string {
  if (!moodActive(mood, now) || !mood) return "";
  const def = moodById(mood.moodId);
  if (!def) return "";
  let out = `${def.emoji} ${def.label}`;
  const note = (mood.note ?? "").trim();
  if (note) out += ` — ${note}`;
  if (mood.expiresAt !== null) out += ` · ${remainingLabel(mood.expiresAt - now)}`;
  return out;
}

/* ------------------------------------------------------------------ */
/* 4. Poll templates                                                   */
/* ------------------------------------------------------------------ */

export type PollTemplate = { id: string; name: string; question: string; options: string[]; multi: boolean };
export type PollDraft = { question: string; options: string[]; multi: boolean };

export const POLL_TEMPLATES: PollTemplate[] = [
  { id: "release-yes-no", name: "Release it?", question: "Should I drop this track?", options: ["Yes, drop it", "Not yet"], multi: false },
  { id: "best-track", name: "Best track", question: "Which track is the best?", options: ["Track 1", "Track 2", "Track 3", "Track 4"], multi: false },
  { id: "setlist-pick", name: "Setlist pick", question: "Which song should open the set?", options: ["Opener A", "Opener B", "Opener C"], multi: true },
  { id: "dinner", name: "Dinner", question: "What are we eating tonight?", options: ["Pizza", "Sushi", "Burgers", "Tacos"], multi: false },
  { id: "game-night", name: "Game night", question: "Game night — what are we playing?", options: ["FIFA", "Chess", "Poker", "Mario Kart"], multi: true },
  { id: "rating", name: "Rate it 1–5", question: "Rate this from 1 to 5", options: ["1", "2", "3", "4", "5"], multi: false },
];

export function pollFromTemplate(
  id: string,
  overrides?: Partial<PollDraft>,
): PollDraft | null {
  const t = POLL_TEMPLATES.find((p) => p.id === id);
  if (!t) return null;
  return {
    question: overrides?.question ?? t.question,
    options: overrides?.options ? [...overrides.options] : [...t.options],
    multi: overrides?.multi ?? t.multi,
  };
}

export function validatePoll(question: string, options: string[]): { ok: boolean; error?: string } {
  if (!(question ?? "").trim()) return { ok: false, error: "Ask a question first." };
  const cleaned = (options ?? []).map((o) => (o ?? "").trim());
  if (cleaned.length < 2) return { ok: false, error: "Add at least 2 options." };
  if (cleaned.length > 10) return { ok: false, error: "Keep it to 10 options or fewer." };
  if (cleaned.some((o) => !o)) return { ok: false, error: "Options can't be empty." };
  const seen = new Set<string>();
  for (const o of cleaned) {
    const key = o.toLowerCase();
    if (seen.has(key)) return { ok: false, error: "Options must be unique." };
    seen.add(key);
  }
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* 5. Birthday calendar                                                */
/* ------------------------------------------------------------------ */

export type Birthday = { id: string; name: string; month: number; day: number; year?: number };

/** Next occurrence of the birthday, at local midnight; today counts. */
export function nextBirthday(b: Birthday, from: Date): Date {
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const thisYear = new Date(from.getFullYear(), b.month - 1, b.day);
  return thisYear >= start ? thisYear : new Date(from.getFullYear() + 1, b.month - 1, b.day);
}

export function daysUntilBirthday(b: Birthday, from: Date): number {
  return calendarDayDiff(from, nextBirthday(b, from));
}

/** Age the person turns at their next birthday; null without a birth year. */
export function turningAge(b: Birthday, from: Date): number | null {
  if (typeof b.year !== "number") return null;
  return nextBirthday(b, from).getFullYear() - b.year;
}

export function zodiac(month: number, day: number): string {
  // Boundaries: each sign starts on the given (month, day).
  const starts: [number, number, string][] = [
    [1, 20, "Aquarius"],
    [2, 19, "Pisces"],
    [3, 21, "Aries"],
    [4, 20, "Taurus"],
    [5, 21, "Gemini"],
    [6, 21, "Cancer"],
    [7, 23, "Leo"],
    [8, 23, "Virgo"],
    [9, 23, "Libra"],
    [10, 23, "Scorpio"],
    [11, 22, "Sagittarius"],
    [12, 22, "Capricorn"],
  ];
  let sign = "Capricorn"; // Jan 1–19
  for (const [m, d, name] of starts) {
    if (month > m || (month === m && day >= d)) sign = name;
  }
  return sign;
}

/** Soonest birthday first. Returns a new array. */
export function sortBirthdays(list: Birthday[], from: Date): Birthday[] {
  return [...list].sort(
    (a, b) => daysUntilBirthday(a, from) - daysUntilBirthday(b, from) || a.name.localeCompare(b.name),
  );
}

/** "Today!", "Tomorrow", or "in 12 days · turns 24 · Leo". */
export function birthdayLabel(b: Birthday, from: Date): string {
  const days = daysUntilBirthday(b, from);
  const head = days === 0 ? "Today!" : days === 1 ? "Tomorrow" : `in ${days} days`;
  const parts = [head];
  const age = turningAge(b, from);
  if (age !== null) parts.push(`turns ${age}`);
  parts.push(zodiac(b.month, b.day));
  return parts.join(" · ");
}
