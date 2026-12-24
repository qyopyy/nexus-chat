/**
 * New-user checklist (v1.70.0) — a first-week checklist for new accounts.
 * Each item is detected from a real signal (profile, memberships, friends,
 * server counts) — never faked. Detection results are cached on-device;
 * the card hides itself once everything is done or the user dismisses it.
 */

import { supabase } from "./supabase.ts";

export { CHECKLIST_ITEMS, checklistProgress, type ChecklistItem, type ChecklistSignals } from "./onboardingChecklistCore.ts";
import type { ChecklistSignals } from "./onboardingChecklistCore.ts";

const KEY = "nexus.onboardingChecklist.v1";

type Store = { dismissed: boolean; celebrated: boolean; cached?: ChecklistSignals; cachedAt?: number };

function loadStore(): Store {
  if (typeof window === "undefined") return { dismissed: false, celebrated: false };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { dismissed: false, celebrated: false };
    const p = JSON.parse(raw) as Partial<Store>;
    return { dismissed: !!p.dismissed, celebrated: !!p.celebrated, cached: p.cached, cachedAt: p.cachedAt };
  } catch {
    return { dismissed: false, celebrated: false };
  }
}

function saveStore(s: Store) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode */
  }
}

export function checklistDismissed(): boolean {
  return loadStore().dismissed;
}

export function dismissChecklist() {
  saveStore({ ...loadStore(), dismissed: true });
}

export function checklistCelebrated(): boolean {
  return loadStore().celebrated;
}

export function markChecklistCelebrated() {
  saveStore({ ...loadStore(), celebrated: true });
}

/** Detect the six signals with cheap existence queries. Fails soft to the cache. */
export async function detectSignals(userId: string, opts: { hasAvatar: boolean; joinedServer: boolean; hasFriend: boolean }): Promise<ChecklistSignals> {
  const store = loadStore();
  if (store.cached && store.cachedAt && Date.now() - store.cachedAt < 5 * 60_000) {
    return { ...store.cached, hasAvatar: opts.hasAvatar, joinedServer: opts.joinedServer, hasFriend: opts.hasFriend };
  }
  const base: ChecklistSignals = {
    hasAvatar: opts.hasAvatar,
    joinedServer: opts.joinedServer,
    hasFriend: opts.hasFriend,
    sentMessage: false,
    playedGame: false,
    postedGram: false,
  };
  try {
    const [msg, score, post] = await Promise.all([
      supabase.from("messages").select("id", { count: "exact", head: true }).eq("author_id", userId).limit(1),
      supabase.from("game_scores").select("id", { count: "exact", head: true }).eq("user_id", userId).limit(1),
      supabase.from("gram_posts").select("id", { count: "exact", head: true }).eq("author_id", userId).limit(1),
    ]);
    base.sentMessage = (msg.count ?? 0) > 0;
    base.playedGame = (score.count ?? 0) > 0;
    base.postedGram = (post.count ?? 0) > 0;
  } catch {
    /* offline — keep the optimistic local signals */
  }
  saveStore({ ...loadStore(), cached: base, cachedAt: Date.now() });
  return base;
}
