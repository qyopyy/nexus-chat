/** Pure helpers for Nexus Live (Snap Live): links, camera facing, chat text. No browser or network needed. */

export type Facing = "user" | "environment";

export function nextFacing(f: Facing): Facing {
  return f === "user" ? "environment" : "user";
}

/** The page anyone can open to watch. Falls back to the production site when the app runs from a non-web origin. */
export function liveLink(origin: string | undefined, id: string): string {
  const base = origin && /^https?:\/\//.test(origin) && !/localhost|127\.0\.0\.1/.test(origin) ? origin.replace(/\/$/, "") : "https://nexusproject.cc";
  return `${base}/live/${id}`;
}

export function liveIdFromPath(path: string): string | null {
  const m = path.match(/\/live\/([0-9a-f-]{36})(?:[/?#]|$)/i);
  return m ? m[1]!.toLowerCase() : null;
}

/** friendly text for a failed chat send */
export function chatErrorText(raw: string): string {
  const s = raw.toLowerCase();
  if (s.includes("row-level security") || s.includes("violates row")) return "Chat is off right now, or you're muted on this stream.";
  if (s.includes("jwt") || s.includes("not authenticated")) return "Sign in to chat.";
  if (s.includes("check constraint") || s.includes("char_length")) return "That message is too long.";
  return raw;
}

export type ChatLike = { id: number; body: string; deleted_at?: string | null };

export function isRemoved(m: ChatLike): boolean {
  return !!m.deleted_at;
}

/** newest last, one entry per id (a live update replaces the stored row), capped */
export function mergeChat<T extends ChatLike>(list: T[], incoming: T, cap = 200): T[] {
  const i = list.findIndex((m) => m.id === incoming.id);
  const next = i >= 0 ? list.map((m, k) => (k === i ? { ...m, ...incoming } : m)) : [...list, incoming];
  return next.length > cap ? next.slice(next.length - cap) : next;
}

export const TIMEOUTS: { label: string; minutes: number | null }[] = [
  { label: "1 min", minutes: 1 },
  { label: "10 min", minutes: 10 },
  { label: "1 hour", minutes: 60 },
  { label: "Ban", minutes: null },
];

export function banLabel(minutes: number | null): string {
  if (minutes === null) return "banned";
  if (minutes < 60) return `muted for ${minutes} min`;
  return `muted for ${Math.round(minutes / 60)} h`;
}

/** 1200 → "1.2K" for like / viewer counters */
export function compactCount(n: number): string {
  if (n < 1000) return String(Math.max(0, Math.floor(n)));
  if (n < 10_000) return (Math.floor(n / 100) / 10).toFixed(1).replace(/\.0$/, "") + "K";
  if (n < 1_000_000) return Math.floor(n / 1000) + "K";
  return (Math.floor(n / 100_000) / 10).toFixed(1).replace(/\.0$/, "") + "M";
}

/** Phones can't capture their screen from a web page; say so instead of showing a dead button. */
export function screenShareNote(canShare: boolean, mobile: boolean): string | null {
  if (canShare) return null;
  return mobile
    ? "Sharing your phone screen needs the native Nexus Snap update. It isn't available from a web page on iPhone or Android yet."
    : "This browser can't share the screen.";
}
