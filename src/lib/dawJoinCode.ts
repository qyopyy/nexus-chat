// 999 Studio — join codes (1.105.0): the six digits that put someone on a
// song, and the friends a song can be opened to with one tap. This file is
// the part with no network in it: reading what was typed, how a code is
// shown and how long it still works, what the database answered, and which
// friends can still be added. The calls are in dawShare.ts, the rules that
// make a six-digit code safe to use are in the database
// (supabase/migrations/20270109000000_daw_join_codes.sql).

export const CODE_LENGTH = 6;
/** how long a code works, as the database sets it (shown in the sheets; the real limit is the row's expires_at) */
export const CODE_MINUTES = 15;

/** What was typed or pasted, as digits only, at most six: "482 913", "482-913" and "code: 482913" all give "482913". */
export function cleanCode(input: string): string {
  return String(input ?? "")
    .replace(/[^0-9]/g, "")
    .slice(0, CODE_LENGTH);
}

export function isCode(text: string): boolean {
  return /^[0-9]{6}$/.test(text);
}

/** "482913" → "482 913": two groups of three read out and type more easily. Shorter input is grouped as far as it goes. */
export function formatCode(code: string): string {
  const d = cleanCode(code);
  return d.length > 3 ? `${d.slice(0, 3)} ${d.slice(3)}` : d;
}

export interface CodeTime {
  /** milliseconds left, never below 0 */
  ms: number;
  /** "14 min", "40 s", or "" once it has run out */
  text: string;
  over: boolean;
}

/** How much longer a code works, the way a person would say it. Minutes are rounded up: "1 min" never means "a second ago". */
export function timeLeft(expiresAt: number, now: number): CodeTime {
  const ms = Number.isFinite(expiresAt) && Number.isFinite(now) ? Math.max(0, expiresAt - now) : 0;
  if (ms <= 0) return { ms: 0, text: "", over: true };
  const s = Math.ceil(ms / 1000);
  return { ms, text: s > 90 ? `${Math.ceil(s / 60)} min` : `${s} s`, over: false };
}

export interface JoinCode {
  code: string;
  expiresAt: number;
}

/** A row of daw_join_codes (or what daw_create_join_code returned) as a code in force. Null for anything else, a code that ran out included. */
export function readCode(row: unknown, now: number): JoinCode | null {
  if (!row || typeof row !== "object") return null;
  const r = row as { code?: unknown; expires_at?: unknown };
  const code = typeof r.code === "string" ? r.code : "";
  const expiresAt = typeof r.expires_at === "string" ? Date.parse(r.expires_at) : Number.NaN;
  if (!isCode(code) || !Number.isFinite(expiresAt) || expiresAt <= now) return null;
  return { code, expiresAt };
}

/**
 * ok: on the song now. wrong: no song has that code right now. wait: too many
 * wrong codes from this account. gone: the song was deleted.
 */
export type JoinStatus = "ok" | "wrong" | "wait" | "gone";

export interface JoinAnswer {
  status: JoinStatus;
  ownerId: string;
  projectId: string;
}

/** What daw_join_by_code answered. Anything that is not a clear "ok" with a song reads as its own status, or as "wrong". */
export function readJoinAnswer(rows: unknown): JoinAnswer {
  const row = (Array.isArray(rows) ? rows[0] : rows) as { status?: unknown; owner_id?: unknown; project_id?: unknown } | null | undefined;
  const status = row && typeof row === "object" ? row.status : null;
  const ownerId = row && typeof row.owner_id === "string" ? row.owner_id : "";
  const projectId = row && typeof row.project_id === "string" ? row.project_id : "";
  if (status === "ok" && ownerId && projectId) return { status: "ok", ownerId, projectId };
  if (status === "wait" || status === "gone") return { status, ownerId: "", projectId: "" };
  return { status: "wrong", ownerId: "", projectId: "" };
}

/** What to tell someone whose code did not get them in. */
export function joinProblem(status: Exclude<JoinStatus, "ok">): string {
  if (status === "wait") return `Too many wrong codes from this account. Wait ${CODE_MINUTES} minutes, then try again.`;
  if (status === "gone") return "The song that code belonged to was deleted.";
  return `No song has that code right now. Check the digits, or ask for a new one: a code works for ${CODE_MINUTES} minutes.`;
}

/** The message to send along with a code. */
export function codeMessage(songName: string, code: string, appUrl: string): string {
  const name = songName.trim() || "my song";
  return `Work on “${name}” with me in 999 Studio. Open ${appUrl}, choose “Join with a code” and enter ${formatCode(code)}. The code works for ${CODE_MINUTES} minutes.`;
}

export interface FriendshipRow {
  requester_id: string;
  addressee_id: string;
  status: string;
}

/** The other person of every accepted friendship of mine, each once. */
export function friendIds(rows: readonly FriendshipRow[], me: string): string[] {
  const out = new Set<string>();
  for (const r of rows) {
    if (!r || r.status !== "accepted") continue;
    const other = r.requester_id === me ? r.addressee_id : r.addressee_id === me ? r.requester_id : "";
    if (other && other !== me) out.add(other);
  }
  return [...out];
}

/** Friends who can still be added to a song: not on it yet, by name, optionally only those matching what was typed. */
export function invitable<T extends { id: string; name: string; username: string }>(friends: readonly T[], onSong: readonly string[], filter = ""): T[] {
  const taken = new Set(onSong);
  const q = filter.trim().replace(/^@/, "").toLowerCase();
  return friends
    .filter((f) => !taken.has(f.id) && (!q || f.name.toLowerCase().includes(q) || f.username.toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.username.localeCompare(b.username));
}
