// Small helpers for the Live and Snap extras. Pure functions first (tested), then thin browser wrappers.

export const LIVE_CATEGORIES = ["IRL", "Music", "Talk", "Q&A", "Gaming", "Art"] as const;
export type LiveCategory = (typeof LIVE_CATEGORIES)[number];

export type LiveSetup = {
  title: string;
  category: string;
  facing: "user" | "environment";
  sharp: boolean; // false = 720p (saves data), true = 1080p
  chatOn: boolean;
  copyLink: boolean;
};

export const DEFAULT_SETUP: LiveSetup = { title: "Live on Nexus Snap", category: "IRL", facing: "user", sharp: false, chatOn: true, copyLink: true };
const SETUP_KEY = "snap.live.setup";

export function parseSetup(raw: string | null): LiveSetup {
  if (!raw) return DEFAULT_SETUP;
  try {
    const o = JSON.parse(raw) as Partial<LiveSetup>;
    return {
      title: typeof o.title === "string" && o.title.trim() ? o.title.slice(0, 120) : DEFAULT_SETUP.title,
      category: typeof o.category === "string" && (LIVE_CATEGORIES as readonly string[]).includes(o.category) ? o.category : DEFAULT_SETUP.category,
      facing: o.facing === "environment" ? "environment" : "user",
      sharp: o.sharp === true,
      chatOn: o.chatOn !== false,
      copyLink: o.copyLink !== false,
    };
  } catch {
    return DEFAULT_SETUP;
  }
}

export function loadSetup(): LiveSetup {
  try {
    return parseSetup(localStorage.getItem(SETUP_KEY));
  } catch {
    return DEFAULT_SETUP;
  }
}
export function saveSetup(s: LiveSetup) {
  try {
    localStorage.setItem(SETUP_KEY, JSON.stringify(s));
  } catch {
    /* private mode */
  }
}

/** 75000 → "1:15", 3_725_000 → "1:02:05". */
export function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export type Summary = { duration: string; peak: number; likes: number; messages: number };
export function streamSummary(a: { startedAt: string; now?: number; peak: number; likes: number; messages: number }): Summary {
  const start = Date.parse(a.startedAt);
  return { duration: formatElapsed((a.now ?? Date.now()) - (Number.isFinite(start) ? start : a.now ?? Date.now())), peak: a.peak, likes: a.likes, messages: a.messages };
}

// ---- chat text size
export const CHAT_SIZES = ["s", "m", "l"] as const;
export type ChatSize = (typeof CHAT_SIZES)[number];
export const CHAT_SIZE_CLASS: Record<ChatSize, string> = { s: "text-xs", m: "text-sm", l: "text-base" };
const CHAT_SIZE_KEY = "snap.live.chatSize";
export const nextChatSize = (s: ChatSize): ChatSize => CHAT_SIZES[(CHAT_SIZES.indexOf(s) + 1) % CHAT_SIZES.length]!;
export function loadChatSize(): ChatSize {
  try {
    const v = localStorage.getItem(CHAT_SIZE_KEY);
    return v === "s" || v === "l" ? v : "m";
  } catch {
    return "m";
  }
}
export function saveChatSize(s: ChatSize) {
  try {
    localStorage.setItem(CHAT_SIZE_KEY, s);
  } catch {
    /* ignore */
  }
}

// ---- small on/off flags kept on this device
export function loadFlag(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === "1";
  } catch {
    return fallback;
  }
}
export function saveFlag(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? "1" : "0");
  } catch {
    /* ignore */
  }
}
export const PING_KEY = "snap.live.ping";
export const VIEWER_MUTED_KEY = "snap.live.viewerMuted";

/** A short soft beep (WebAudio, no file). Silent where audio isn't allowed yet. */
export function playPing() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.2);
    o.onended = () => void ctx.close();
  } catch {
    /* ignore */
  }
}

// ---- admin helpers
type StreamLike = { title: string; host: string; status: string };
export function filterStreams<T extends StreamLike>(rows: T[], query: string, status: "all" | "live" | "ended"): T[] {
  const q = query.trim().toLowerCase();
  return rows.filter((r) => (status === "all" || r.status === status) && (!q || r.title.toLowerCase().includes(q) || r.host.toLowerCase().includes(q)));
}

function csvCell(v: unknown): string {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheets running a message as a formula
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function chatToCsv(rows: { id: number; created_at: string; author: string; body: string; deleted_at: string | null; banned?: boolean }[]): string {
  const head = ["id", "time", "author", "message", "removed", "author_banned"].join(",");
  const lines = rows.map((r) => [r.id, r.created_at, r.author, r.body, r.deleted_at ? "yes" : "no", r.banned ? "yes" : "no"].map(csvCell).join(","));
  return [head, ...lines].join("\r\n") + "\r\n";
}

// ---- Snap captions
const RECENT_CAPS_KEY = "snap.recentCaptions";
export function pushRecent(list: string[], text: string, max = 8): string[] {
  const t = text.trim();
  if (t.length < 2) return list;
  return [t, ...list.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, max);
}
export function loadRecentCaptions(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_CAPS_KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 8) : [];
  } catch {
    return [];
  }
}
export function rememberCaption(text: string): string[] {
  const next = pushRecent(loadRecentCaptions(), text);
  try {
    localStorage.setItem(RECENT_CAPS_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}
export function quickCaptions(hour: number): string[] {
  const part = hour < 5 ? ["Night owl 🦉", "Can't sleep 🌙"] : hour < 12 ? ["Good morning ☀️", "Coffee first ☕"] : hour < 18 ? ["Afternoon vibes 😎", "Out and about 🚶"] : ["Good evening 🌆", "Tonight 🌙"];
  return [...part, "Just because ✨", "On my way 🚀"];
}
