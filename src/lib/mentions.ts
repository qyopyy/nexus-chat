/**
 * @mention autocomplete for the chat composer — pure helpers, no I/O.
 * A mention starts at an `@` that begins the text or follows whitespace and
 * runs to the caret with no whitespace inside.
 */

export type MentionQuery = { start: number; query: string };

/** The active mention being typed at `caret`, or null. */
export function mentionQueryAt(text: string, caret: number): MentionQuery | null {
  const upto = text.slice(0, caret);
  const at = upto.lastIndexOf("@");
  if (at < 0) return null;
  if (at > 0 && !/\s/.test(upto[at - 1])) return null;
  const query = upto.slice(at + 1);
  if (/\s/.test(query) || query.length > 32) return null;
  return { start: at, query };
}

export type MentionCandidate = { id: string; username: string; displayName: string };

/** Rank candidates: username prefix, then display-name prefix, then substring. */
export function filterMentionCandidates<T extends MentionCandidate>(list: T[], query: string, limit = 6): T[] {
  const q = query.trim().toLowerCase();
  const scored: { item: T; score: number }[] = [];
  for (const item of list) {
    const u = item.username.toLowerCase();
    const d = item.displayName.toLowerCase();
    let score = -1;
    if (!q) score = 2;
    else if (u.startsWith(q)) score = 0;
    else if (d.startsWith(q)) score = 1;
    else if (u.includes(q) || d.includes(q)) score = 2;
    if (score >= 0) scored.push({ item, score });
  }
  scored.sort((a, b) => a.score - b.score || a.item.displayName.localeCompare(b.item.displayName));
  return scored.slice(0, limit).map((s) => s.item);
}

/** Replace the active mention with `@username ` and return the new caret. */
export function applyMention(text: string, caret: number, username: string): { text: string; caret: number } | null {
  const m = mentionQueryAt(text, caret);
  if (!m) return null;
  const rest = text.slice(caret);
  const insert = `@${username}${rest.startsWith(" ") || rest === "" ? "" : " "}`;
  const next = text.slice(0, m.start) + insert + rest;
  return { text: next, caret: m.start + insert.length + (rest.startsWith(" ") ? 1 : 0) };
}

/** Usernames mentioned in a message body, e.g. for highlight/notify. */
export function mentionedUsernames(text: string): string[] {
  const out = new Set<string>();
  for (const match of text.matchAll(/(?:^|\s)@([a-zA-Z0-9_.]{2,32})/g)) out.add(match[1].toLowerCase());
  return [...out];
}
