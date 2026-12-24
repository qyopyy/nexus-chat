/**
 * Message threads (v1.70.0) — reply threads built on the existing
 * reply_to_id graph. A thread is a root message plus every message that
 * replies to it directly or transitively. No new tables: threads are a
 * view over messages the client already loads, plus a bounded fetch of
 * replies for the thread panel.
 */

export type ThreadMessage = {
  id: string;
  reply_to_id: string | null;
  author_id: string;
  created_at: string;
  deleted_at?: string | null;
};

export type ThreadInfo = {
  rootId: string;
  /** all reply ids in the thread (transitive), oldest first by created_at */
  replyIds: string[];
  count: number;
  participants: string[];
  lastAt: string | null;
};

/** Map every message id to the root of its thread (itself when it has no parent in the set). */
export function threadRootOf<T extends ThreadMessage>(messages: T[], id: string): string {
  const byId = new Map(messages.map((m) => [m.id, m]));
  let cur = byId.get(id);
  if (!cur) return id;
  const seen = new Set<string>();
  while (cur.reply_to_id && byId.has(cur.reply_to_id) && !seen.has(cur.id)) {
    seen.add(cur.id);
    cur = byId.get(cur.reply_to_id)!;
  }
  return cur.id;
}

/** Build thread info for every root that has at least one reply. */
export function buildThreads<T extends ThreadMessage>(messages: T[]): Map<string, ThreadInfo> {
  const live = messages.filter((m) => !m.deleted_at);
  const byId = new Map(live.map((m) => [m.id, m]));
  const children = new Map<string, T[]>();
  for (const m of live) {
    if (m.reply_to_id && byId.has(m.reply_to_id)) {
      const arr = children.get(m.reply_to_id) ?? [];
      arr.push(m);
      children.set(m.reply_to_id, arr);
    }
  }
  const out = new Map<string, ThreadInfo>();
  for (const m of live) {
    // a root is a message whose parent is absent or not in this set
    const isRoot = !m.reply_to_id || !byId.has(m.reply_to_id);
    if (!isRoot) continue;
    const replies: T[] = [];
    const queue = [...(children.get(m.id) ?? [])];
    const seen = new Set<string>();
    while (queue.length) {
      const n = queue.shift()!;
      if (seen.has(n.id)) continue;
      seen.add(n.id);
      replies.push(n);
      queue.push(...(children.get(n.id) ?? []));
    }
    if (!replies.length) continue;
    replies.sort((a, b) => a.created_at.localeCompare(b.created_at));
    out.set(m.id, {
      rootId: m.id,
      replyIds: replies.map((r) => r.id),
      count: replies.length,
      participants: [...new Set(replies.map((r) => r.author_id))],
      lastAt: replies[replies.length - 1]?.created_at ?? null,
    });
  }
  return out;
}

/** The thread a message belongs to: its root id (the message itself when it starts the thread). */
export function rootForReply<T extends ThreadMessage>(messages: T[], messageId: string): string {
  return threadRootOf(messages, messageId);
}

/** Collect the full thread (root + replies, chronological) from a message set. */
export function threadMessages<T extends ThreadMessage>(messages: T[], rootId: string): T[] {
  const byId = new Map(messages.map((m) => [m.id, m]));
  const root = byId.get(rootId);
  if (!root) return [];
  const info = buildThreads(messages).get(rootId);
  if (!info) return [root];
  const rest = info.replyIds.map((id) => byId.get(id)!).filter(Boolean);
  return [root, ...rest];
}
