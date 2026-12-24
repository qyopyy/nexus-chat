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

export function loadFollows(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const p = JSON.parse(raw) as unknown;
    return Array.isArray(p) ? p.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function save(ids: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    /* private mode */
  }
  for (const cb of listeners) cb();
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
