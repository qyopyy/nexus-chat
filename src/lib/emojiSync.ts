/**
 * Emoji usage sync (1.61.0) — the picker's frequents/recents were
 * device-local only, so a second device started from zero. Usage now also
 * syncs through the profile's `appearance` JSON under the reserved
 * `emojiUsage` key (the same channel the Genius page uses), merged by
 * count/last-used so no device can erase another's history.
 *
 * The device-local record in megaChat stays the fast cache; this module is
 * the merge + transport layer. Fail-soft: any error leaves the local
 * record untouched.
 */

import { supabase } from "./supabase.ts";
import { loadEmojiUsage, parseEmojiUsage, type EmojiUsage } from "./megaChat.ts";

/**
 * Merge two usage maps idempotently: per emoji take the larger count and
 * the newer last-used stamp. Max-based merging means re-syncing the same
 * payload never inflates counts (a sum would double-count on every
 * sign-in, since the local record already contains previously synced use).
 */
export function mergeEmojiUsage(a: EmojiUsage, b: EmojiUsage): EmojiUsage {
  const out: EmojiUsage = { ...a };
  for (const [emoji, u] of Object.entries(b)) {
    const prev = out[emoji];
    if (!prev) out[emoji] = { count: u.count, last: u.last };
    else out[emoji] = { count: Math.max(prev.count, u.count), last: Math.max(prev.last, u.last) };
  }
  return out;
}

/** Keep the synced payload small: top 64 emojis by count. */
export function trimEmojiUsage(usage: EmojiUsage, max = 64): EmojiUsage {
  const entries = Object.entries(usage)
    .sort((x, y) => y[1].count - x[1].count || y[1].last - x[1].last)
    .slice(0, max);
  return Object.fromEntries(entries);
}

let pushTimer: ReturnType<typeof setTimeout> | null = null;
let started = false;

/**
 * Pull the synced usage once and merge it into the local record, then push
 * local changes (debounced) whenever emojis are used. Call once after
 * sign-in. Returns a stop function.
 */
export function startEmojiUsageSync(userId: string, onMerged?: () => void): () => void {
  if (started || typeof window === "undefined") return () => {};
  started = true;
  let stopped = false;

  let lastPushed = "";
  const push = () => {
    if (stopped) return;
    const payload = trimEmojiUsage(loadEmojiUsage());
    const serialized = JSON.stringify(payload);
    if (serialized === lastPushed) return;
    lastPushed = serialized;
    void (async () => {
      try {
        const { data } = await supabase.from("profiles").select("appearance").eq("id", userId).maybeSingle();
        const appearance = (data?.appearance ?? {}) as Record<string, unknown>;
        await supabase.from("profiles").update({ appearance: { ...appearance, emojiUsage: payload } }).eq("id", userId);
      } catch {
        /* fail-soft */
      }
    })();
  };

  const schedulePush = () => {
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(push, 4000);
  };

  void (async () => {
    try {
      const { data } = await supabase.from("profiles").select("appearance").eq("id", userId).maybeSingle();
      const remote = parseEmojiUsage(JSON.stringify(((data?.appearance ?? {}) as Record<string, unknown>).emojiUsage ?? null));
      if (Object.keys(remote).length) {
        lastPushed = JSON.stringify(trimEmojiUsage(remote));
        const merged = mergeEmojiUsage(loadEmojiUsage(), remote);
        try {
          localStorage.setItem("nexus:mega:emoji-usage", JSON.stringify(merged));
        } catch {
          /* ignore */
        }
        onMerged?.();
      }
    } catch {
      /* fail-soft */
    }
  })();

  const onStorage = (e: StorageEvent) => {
    if (e.key === "nexus:mega:emoji-usage") schedulePush();
  };
  window.addEventListener("storage", onStorage);
  // Same-tab writes don't fire storage events; poll cheaply while visible.
  const poll = setInterval(() => {
    if (!document.hidden) schedulePush();
  }, 30000);

  return () => {
    stopped = true;
    started = false;
    window.removeEventListener("storage", onStorage);
    clearInterval(poll);
    if (pushTimer) clearTimeout(pushTimer);
  };
}
