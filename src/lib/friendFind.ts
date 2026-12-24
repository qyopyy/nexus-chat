/**
 * Friend-find by ANY username — an account owns one main @username plus up to
 * 10 alias usernames (see usernames.ts / the username_aliases table). People
 * must be findable and addable by every name they own, not just the main one.
 *
 * This module is the pure half: handle normalisation, new-username
 * validation, and ranking of people-search candidates. The data half
 * (resolving a typed name to the real account before the friend-request RPC
 * runs) lives in data.ts `sendFriendRequest` / `searchPeopleByName`, which
 * use these helpers so the UI, the RPC call and the tests all agree.
 */

export type FriendCandidate = {
  userId: string;
  /** main username (the one the account's profile shows) */
  username: string;
  displayName: string;
  /** every alias the account owns */
  aliases: string[];
};

export type FriendMatch = FriendCandidate & {
  /** the name that matched the query — the main username or one alias */
  matchedName: string;
  /** true when the match came through an alias, not the main username */
  viaAlias: boolean;
  /** lower is better: 0 exact main, 1 exact alias, 2 prefix main, 3 prefix alias, 4 display name */
  rank: number;
};

/**
 * Normalise whatever a person typed or pasted into a bare lowercase handle:
 * strips a leading @, whitespace, and full Nexus profile links
 * (nexusproject.cc/u/name, /u/name, …/@name).
 */
export function normalizeHandle(raw: string): string {
  let s = (raw ?? "").trim().toLowerCase();
  if (!s) return "";
  // pasted profile link → keep only the last path segment
  if (s.includes("/")) {
    const parts = s.split("/").filter(Boolean);
    s = parts[parts.length - 1] ?? "";
  }
  s = s.replace(/^@+/, "").trim();
  // a handle never contains spaces or URL debris
  s = s.split(/[\s?#]/)[0] ?? "";
  return s;
}

const USERNAME_RE = /^[a-z0-9][a-z0-9_.]*$/;

/** Shape rules shared by main usernames and aliases. Minimum length is 1:
 * one- and two-letter usernames are allowed (founder request, 2026-12-24),
 * matching the database's check_username_rules ({1,24}). */
export function isValidUsernameShape(name: string): boolean {
  return (
    name.length >= 1 &&
    name.length <= 24 &&
    USERNAME_RE.test(name) &&
    !name.endsWith(".") &&
    !name.includes("..")
  );
}

export const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
  "admin",
  "administrator",
  "nexus",
  "nexuschat",
  "support",
  "help",
  "staff",
  "mod",
  "moderator",
  "owner",
  "founder",
  "system",
  "official",
  "security",
  "billing",
  "root",
  "null",
  "undefined",
  "everyone",
  "here",
]);

export type UsernameVerdict =
  | { ok: true }
  | { ok: false; reason: string };

/** Validate a NEW alias/main username before it is claimed. */
export function validateNewUsername(raw: string): UsernameVerdict {
  const name = normalizeHandle(raw);
  if (!name) return { ok: false, reason: "Type a username first." };
  if (name.length > 24) return { ok: false, reason: "Usernames can be at most 24 characters." };
  if (!USERNAME_RE.test(name)) return { ok: false, reason: "Only letters, numbers, dots and underscores — and it must start with a letter or number." };
  if (name.endsWith(".") || name.includes("..")) return { ok: false, reason: "Dots can't repeat or end the name." };
  if (RESERVED_USERNAMES.has(name)) return { ok: false, reason: "That name is reserved for Nexus itself." };
  return { ok: true };
}

/**
 * Rank people-search candidates for a query. Matches on the main username,
 * ANY alias, or the display name. Exact beats prefix; main beats alias at the
 * same strength (an alias hit is still a first-class result — it resolves to
 * the same account). Non-matches are dropped. Stable within a rank by
 * display name so results don't jump around while typing.
 */
export function rankFriendMatches(candidates: FriendCandidate[], rawQuery: string, limit = 8): FriendMatch[] {
  const q = normalizeHandle(rawQuery);
  if (!q) return [];
  const out: FriendMatch[] = [];
  for (const c of candidates) {
    const main = c.username.toLowerCase();
    const aliases = c.aliases.map((a) => a.toLowerCase());
    let best: { matchedName: string; viaAlias: boolean; rank: number } | null = null;
    const consider = (matchedName: string, viaAlias: boolean, rank: number) => {
      if (!best || rank < best.rank) best = { matchedName, viaAlias, rank };
    };
    if (main === q) consider(c.username, false, 0);
    const exactAlias = aliases.findIndex((a) => a === q);
    if (exactAlias >= 0) consider(c.aliases[exactAlias], true, 1);
    if (main.startsWith(q)) consider(c.username, false, 2);
    const prefixAlias = aliases.findIndex((a) => a.startsWith(q));
    if (prefixAlias >= 0) consider(c.aliases[prefixAlias], true, 3);
    if (!best && c.displayName.toLowerCase().includes(q)) consider(c.username, false, 4);
    if (best) out.push({ ...c, ...(best as { matchedName: string; viaAlias: boolean; rank: number }) });
  }
  return out
    .sort((a, b) => a.rank - b.rank || a.displayName.localeCompare(b.displayName))
    .slice(0, limit);
}

/** Exact resolution: the candidate whose main username OR any alias equals the query. */
export function resolveExactName(candidates: FriendCandidate[], rawQuery: string): FriendMatch | null {
  const q = normalizeHandle(rawQuery);
  if (!q) return null;
  for (const c of candidates) {
    if (c.username.toLowerCase() === q) return { ...c, matchedName: c.username, viaAlias: false, rank: 0 };
    const i = c.aliases.findIndex((a) => a.toLowerCase() === q);
    if (i >= 0) return { ...c, matchedName: c.aliases[i], viaAlias: true, rank: 1 };
  }
  return null;
}
