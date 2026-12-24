/**
 * Per-chat privacy prefs (v1.70.0) — device-local, honest by design.
 *
 * "Hide my seen here": when on for a conversation, this client never calls
 * the mark_read RPC for it, so other people don't see my read state move.
 * My own unread badge still clears locally (data.markRead zeroes the local
 * counter before the RPC), which is exactly the trade-off the UI labels.
 */

const KEY = "nexus.chatPrivacy.v1";

type Prefs = { hideSeen: string[] };

const listeners = new Set<() => void>();

function load(): Prefs {
  if (typeof window === "undefined") return { hideSeen: [] };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { hideSeen: [] };
    const p = JSON.parse(raw) as Partial<Prefs>;
    return { hideSeen: Array.isArray(p.hideSeen) ? p.hideSeen.filter((x): x is string => typeof x === "string") : [] };
  } catch {
    return { hideSeen: [] };
  }
}

function save(p: Prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* private mode */
  }
  for (const cb of listeners) cb();
}

export function subscribeChatPrivacy(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function isSeenHidden(conversationId: string): boolean {
  return load().hideSeen.includes(conversationId);
}

export function setSeenHidden(conversationId: string, on: boolean): void {
  const p = load();
  const has = p.hideSeen.includes(conversationId);
  if (on && !has) save({ hideSeen: [...p.hideSeen, conversationId] });
  if (!on && has) save({ hideSeen: p.hideSeen.filter((id) => id !== conversationId) });
}

export function hiddenSeenChats(): string[] {
  return load().hideSeen;
}
