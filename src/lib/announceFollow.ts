/**
 * Announcement follows (v1.70.0) — follow a server's announcement channel
 * and its newest posts surface on your Home sidebar, so announcements from
 * servers you care about reach you without opening every server. The
 * follow list is device-local; posts are read with the normal message
 * queries (you only ever see channels you're a member of).
 */

import { supabase } from "./supabase.ts";

const KEY = "nexus.announceFollow.v1";
const listeners = new Set<() => void>();

/**
 * Stable snapshots for useSyncExternalStore (hotfix 1.72.1): React compares
 * getSnapshot results with Object.is, so the getter must return the SAME
 * array reference until the data actually changes. The first version of
 * loadFollows parsed localStorage fresh on every call — a new array
 * identity per read — which looped FollowingCard's renders into React
 * error #185 (maximum update depth) on the Home sidebar at app load.
 * The parsed list is therefore cached at module level; save() and
 * cross-tab storage events are the only ways the reference changes.
 */
export const EMPTY_FOLLOWS: string[] = [];
let followsCache: string[] | null = null;

export function loadFollows(): string[] {
  if (followsCache) return followsCache;
  if (typeof window === "undefined") return EMPTY_FOLLOWS;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) {
      followsCache = EMPTY_FOLLOWS;
      return followsCache;
    }
    const p = JSON.parse(raw) as unknown;
    followsCache = Array.isArray(p) ? p.filter((x): x is string => typeof x === "string") : EMPTY_FOLLOWS;
    return followsCache;
  } catch {
    return EMPTY_FOLLOWS;
  }
}

function save(ids: string[]) {
  followsCache = ids;
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    /* private mode */
  }
  for (const cb of listeners) cb();
}

// Another tab changed the follow list: drop the cached snapshot and let
// subscribers re-read, so the reference only changes when the data did.
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    followsCache = null;
    for (const cb of listeners) cb();
  });
}

export function subscribeFollows(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function isFollowing(conversationId: string): boolean {
  return loadFollows().includes(conversationId);
}

export function setFollowing(conversationId: string, on: boolean): void {
  const ids = loadFollows();
  if (on && !ids.includes(conversationId)) save([...ids, conversationId]);
  if (!on && ids.includes(conversationId)) save(ids.filter((id) => id !== conversationId));
}

export type FollowedPost = {
  conversationId: string;
  messageId: string;
  authorId: string;
  content: string;
  createdAt: string;
};

/** Latest post per followed channel (one query, grouped client-side). */
export async function latestFollowedPosts(ids: string[], perChannel = 1): Promise<FollowedPost[]> {
  if (!ids.length) return [];
  const { data, error } = await supabase
    .from("messages")
    .select("id,conversation_id,author_id,content,created_at")
    .in("conversation_id", ids)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(Math.max(10, ids.length * perChannel * 3));
  if (error || !data) return [];
  const seen = new Map<string, number>();
  const out: FollowedPost[] = [];
  for (const r of data as { id: string; conversation_id: string; author_id: string; content: string; created_at: string }[]) {
    const n = seen.get(r.conversation_id) ?? 0;
    if (n >= perChannel) continue;
    seen.set(r.conversation_id, n + 1);
    out.push({ conversationId: r.conversation_id, messageId: r.id, authorId: r.author_id, content: r.content, createdAt: r.created_at });
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
