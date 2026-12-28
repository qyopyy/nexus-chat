/**
 * Conversation message-cache trim (nightly 2026-12-28).
 *
 * data.ts keeps the last-loaded page of every opened conversation in a
 * module Map so switching chats is instant. Until tonight nothing ever
 * evicted: a long session that opened fifty chats held fifty pages of
 * messages in memory, and on a phone that competes with the call and
 * media code. The cache now keeps the newest MAX_CACHED_CONVERSATIONS
 * conversations; the currently open one is never evicted (the caller
 * passes it as `keep`). An evicted chat simply refetches its newest
 * page on open — one small windowed query, the same one a cold open
 * makes.
 *
 * Pure module — no imports — unit-testable.
 */

export const MAX_CACHED_CONVERSATIONS = 12;

/**
 * Given insertion-ordered cache keys (oldest first, as a Map preserves),
 * return the keys to evict so at most `max` remain. `keep` (the open
 * conversation) is never returned, even if that leaves max+1 entries —
 * correctness beats the cap.
 */
export function cacheEvictions(keysInOrder: string[], keep: string | null, max = MAX_CACHED_CONVERSATIONS): string[] {
  const evict: string[] = [];
  let remaining = keysInOrder.length;
  for (const key of keysInOrder) {
    if (remaining <= max) break;
    if (key === keep) continue;
    evict.push(key);
    remaining--;
  }
  return evict;
}
