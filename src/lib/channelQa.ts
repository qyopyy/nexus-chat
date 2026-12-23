/**
 * Channel Q&A + slow-mode host toolkit (slate 2026-12-23).
 *
 * Honest scope: slow-mode here is a per-channel setting stored on this
 * device (localStorage) that other chat code can read via getSlowmode()
 * — it is NOT enforced server-side, and the panel says so. The Q&A queue
 * is a host-run list kept on this device: questions are submitted or
 * pasted in by the host/audience on this device, upvoted and marked
 * answered during the session.
 */

export type SlowmodeSetting = { seconds: number; updatedAt: number };

export type QaQuestion = {
  id: string;
  channelId: string;
  text: string;
  author: string;
  votes: number;
  answered: boolean;
  createdAt: number;
};

const SLOW_KEY = "nexus.slowmode.v1";
const QA_KEY = "nexus.channelQa.v1";
const MAX_QUESTIONS = 300;

export const SLOWMODE_PRESETS: { label: string; seconds: number }[] = [
  { label: "Off", seconds: 0 },
  { label: "5s", seconds: 5 },
  { label: "10s", seconds: 10 },
  { label: "30s", seconds: 30 },
  { label: "1m", seconds: 60 },
  { label: "2m", seconds: 120 },
  { label: "5m", seconds: 300 },
  { label: "15m", seconds: 900 },
];

export function clampSlowmode(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.min(3600, Math.round(seconds));
}

type SlowStore = Record<string, SlowmodeSetting>;

function loadSlowStore(): SlowStore {
  try {
    const raw = JSON.parse(localStorage.getItem(SLOW_KEY) ?? "{}") as unknown;
    return raw && typeof raw === "object" ? (raw as SlowStore) : {};
  } catch {
    return {};
  }
}

/** The per-channel slow-mode other chat code can read. 0 = off. */
export function getSlowmode(channelId: string): number {
  const s = loadSlowStore()[channelId];
  return s ? clampSlowmode(s.seconds) : 0;
}

export function setSlowmode(channelId: string, seconds: number, now = Date.now()): void {
  try {
    const store = loadSlowStore();
    store[channelId] = { seconds: clampSlowmode(seconds), updatedAt: now };
    localStorage.setItem(SLOW_KEY, JSON.stringify(store));
  } catch {
    /* device storage unavailable */
  }
}

export function loadSlowmodeSetting(channelId: string): SlowmodeSetting | null {
  return loadSlowStore()[channelId] ?? null;
}

/**
 * Slow-mode check: given when this user last sent in the channel and the
 * cooldown, how many ms must they still wait? 0 = may send now.
 */
export function slowmodeWaitMs(lastSentAt: number | null, cooldownSec: number, now: number): number {
  const cd = clampSlowmode(cooldownSec);
  if (cd === 0 || lastSentAt === null) return 0;
  const elapsed = now - lastSentAt;
  return Math.max(0, cd * 1000 - elapsed);
}

export function qaId(): string {
  return `qa${Date.now().toString(36)}${Math.floor(Math.random() * 1e9).toString(36)}`;
}

export function addQuestion(list: readonly QaQuestion[], channelId: string, text: string, author: string, now = Date.now()): QaQuestion[] {
  const clean = text.trim().slice(0, 500);
  if (!clean) return [...list];
  const q: QaQuestion = { id: qaId(), channelId, text: clean, author: author.trim().slice(0, 60) || "anon", votes: 0, answered: false, createdAt: now };
  return [q, ...list].slice(0, MAX_QUESTIONS);
}

export function upvoteQuestion(list: readonly QaQuestion[], id: string): QaQuestion[] {
  return list.map((q) => (q.id === id ? { ...q, votes: q.votes + 1 } : q));
}

export function setQuestionAnswered(list: readonly QaQuestion[], id: string, answered: boolean): QaQuestion[] {
  return list.map((q) => (q.id === id ? { ...q, answered } : q));
}

export function removeQuestion(list: readonly QaQuestion[], id: string): QaQuestion[] {
  return list.filter((q) => q.id !== id);
}

/** Host order: unanswered first (most upvoted, then oldest), answered last. */
export function sortQa(list: readonly QaQuestion[]): QaQuestion[] {
  return [...list].sort((a, b) => Number(a.answered) - Number(b.answered) || b.votes - a.votes || a.createdAt - b.createdAt);
}

type QaStore = Record<string, QaQuestion[]>;

export function loadQa(channelId: string): QaQuestion[] {
  try {
    const raw = JSON.parse(localStorage.getItem(QA_KEY) ?? "{}") as unknown;
    const store = raw && typeof raw === "object" ? (raw as QaStore) : {};
    const list = store[channelId];
    return Array.isArray(list) ? list.filter((q) => !!q && typeof q.text === "string").slice(0, MAX_QUESTIONS) : [];
  } catch {
    return [];
  }
}

export function saveQa(channelId: string, list: QaQuestion[]): void {
  try {
    const raw = JSON.parse(localStorage.getItem(QA_KEY) ?? "{}") as unknown;
    const store = raw && typeof raw === "object" ? (raw as QaStore) : {};
    store[channelId] = list.slice(0, MAX_QUESTIONS);
    localStorage.setItem(QA_KEY, JSON.stringify(store));
  } catch {
    /* device storage unavailable */
  }
}
