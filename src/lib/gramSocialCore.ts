/** @username mentions in a caption or comment. Usernames are 1–32 letters, numbers, dots, or underscores. */
export function extractMentions(text: string): string[] {
  const found = text.match(/@([a-z0-9_.]{1,32})/gi) ?? [];
  return [...new Set(found.map((m) => m.slice(1).toLowerCase()))].slice(0, 20);
}

export type GramActivityKind = "like" | "comment" | "follow";

export type GramActivityItem = {
  id: string;
  kind: GramActivityKind;
  actorId: string;
  postId: string | null;
  text: string;
  createdAt: string;
};

export function mergeGramActivity(items: GramActivityItem[], limit = 40): GramActivityItem[] {
  return [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id)).slice(0, limit);
}

/**
 * True when an activity item is a comment that @mentions the given user.
 * Comment activity text is the raw comment body, so the Mentions tab in
 * Gram activity is exactly this filter — no extra data source.
 */
export function activityMentionsUser(item: GramActivityItem, username: string | null | undefined): boolean {
  if (!username || item.kind !== "comment") return false;
  return extractMentions(item.text).includes(username.toLowerCase());
}

export type ThreadComment = { id: number; parent_id?: number | null };

/** Top-level comments first, each followed by its replies. Orphan replies stay visible. */
export function threadComments<T extends ThreadComment>(rows: T[]): { comment: T; depth: 0 | 1 }[] {
  const ids = new Set(rows.map((r) => r.id));
  const replies = new Map<number, T[]>();
  const roots: T[] = [];
  for (const row of rows) {
    const parent = row.parent_id ?? null;
    if (parent && ids.has(parent)) {
      const list = replies.get(parent) ?? [];
      list.push(row);
      replies.set(parent, list);
    } else roots.push(row);
  }
  const out: { comment: T; depth: 0 | 1 }[] = [];
  for (const root of roots) {
    out.push({ comment: root, depth: 0 });
    for (const reply of replies.get(root.id) ?? []) out.push({ comment: reply, depth: 1 });
  }
  return out;
}
