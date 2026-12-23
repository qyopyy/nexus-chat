/**
 * Gram circles (1.52.0) — close-friends lists and the story highlights
 * archive for NexusGram, plus the chat-status close-friends list. Backed
 * by supabase/migrations/20261222235900_nightly23.sql; every read fails
 * soft (empty list) until that migration is applied, so the UI can offer
 * the feature and simply find nobody there yet. Pure helpers in
 * gramCirclesCore.ts.
 */
import { supabase, errorText } from "./supabase";
import { useApp } from "@/store/app";
import type { Story } from "./gram";
import { cleanHighlightTitle, type Highlight, type HighlightItem } from "./gramCirclesCore";

export { cleanHighlightTitle, highlightCover, type Highlight, type HighlightItem } from "./gramCirclesCore";

const me = () => useApp.getState().userId;

// ───────────────────────────── close friends ────────────────────────────────

async function listClose(table: "gram_close_friends" | "close_friends"): Promise<string[]> {
  const uid = me();
  if (!uid) return [];
  const { data, error } = await supabase.from(table).select("friend_id").eq("user_id", uid).order("created_at");
  if (error) return [];
  return (data ?? []).map((r) => r.friend_id as string);
}

async function setClose(table: "gram_close_friends" | "close_friends", friendId: string, on: boolean): Promise<void> {
  const uid = me();
  if (!uid) throw new Error("Sign in required");
  if (on) {
    const { error } = await supabase.from(table).insert({ user_id: uid, friend_id: friendId });
    if (error && !/duplicate|unique/i.test(error.message)) throw new Error(errorText(error));
  } else {
    const { error } = await supabase.from(table).delete().eq("user_id", uid).eq("friend_id", friendId);
    if (error) throw new Error(errorText(error));
  }
}

export const listGramCloseFriends = () => listClose("gram_close_friends");
export const setGramCloseFriend = (id: string, on: boolean) => setClose("gram_close_friends", id, on);
export const listChatCloseFriends = () => listClose("close_friends");
export const setChatCloseFriend = (id: string, on: boolean) => setClose("close_friends", id, on);

// ───────────────────────────── highlights ───────────────────────────────────

export async function listHighlights(userId: string): Promise<Highlight[]> {
  const { data, error } = await supabase.from("gram_highlights").select("id, user_id, title, created_at").eq("user_id", userId).order("created_at");
  if (error || !data) return [];
  const heads = data as { id: string; user_id: string; title: string; created_at: string }[];
  if (!heads.length) return [];
  const { data: items } = await supabase
    .from("gram_highlight_items")
    .select("id, highlight_id, media, caption, story_created_at")
    .in("highlight_id", heads.map((h) => h.id))
    .order("story_created_at");
  const byHead = new Map<string, HighlightItem[]>();
  for (const it of (items ?? []) as HighlightItem[]) {
    const arr = byHead.get(it.highlight_id) ?? [];
    arr.push(it);
    byHead.set(it.highlight_id, arr);
  }
  return heads.map((h) => ({ ...h, items: byHead.get(h.id) ?? [] }));
}

export async function createHighlight(title: string): Promise<Highlight> {
  const uid = me();
  if (!uid) throw new Error("Sign in required");
  const clean = cleanHighlightTitle(title);
  if (!clean) throw new Error("Give the highlight a name");
  const { data, error } = await supabase.from("gram_highlights").insert({ user_id: uid, title: clean }).select().single();
  if (error) throw new Error(errorText(error));
  return { ...(data as { id: string; user_id: string; title: string; created_at: string }), items: [] };
}

export async function deleteHighlight(id: string): Promise<void> {
  const { error } = await supabase.from("gram_highlights").delete().eq("id", id);
  if (error) throw new Error(errorText(error));
}

/** Rename a highlight (v1.66.0) — the title column already exists. */
export async function renameHighlight(id: string, title: string): Promise<void> {
  const clean = cleanHighlightTitle(title);
  if (!clean) throw new Error("Give the highlight a name");
  const { error } = await supabase.from("gram_highlights").update({ title: clean }).eq("id", id);
  if (error) throw new Error(errorText(error));
}

/**
 * Highlight order (v1.66.0): gram_highlights has no position column, so the
 * order is kept on this device and applied over the created_at order.
 */
const ORDER_KEY = "nexus.gram.highlightOrder.v1";

export function loadHighlightOrder(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(ORDER_KEY) || "[]") as unknown;
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function saveHighlightOrder(ids: string[]): void {
  try {
    localStorage.setItem(ORDER_KEY, JSON.stringify(ids.slice(0, 100)));
  } catch {
    /* ignore */
  }
}

export { applyHighlightOrder } from "./gramCirclesCore";

export async function addToHighlight(highlightId: string, story: Story): Promise<void> {
  const { error } = await supabase.from("gram_highlight_items").insert({
    highlight_id: highlightId,
    media: story.media,
    caption: story.caption ?? "",
    story_created_at: story.created_at,
  });
  if (error) throw new Error(errorText(error));
}

export async function removeHighlightItem(id: string): Promise<void> {
  const { error } = await supabase.from("gram_highlight_items").delete().eq("id", id);
  if (error) throw new Error(errorText(error));
}

/** Your own Gram stories including expired ones (RLS lets the author read them) — the archive source. */
export async function myStoriesForArchive(): Promise<Story[]> {
  const uid = me();
  if (!uid) return [];
  const { data, error } = await supabase.from("gram_stories").select("*").eq("author_id", uid).order("created_at", { ascending: false }).limit(120);
  if (error) return [];
  return (data ?? []) as Story[];
}
