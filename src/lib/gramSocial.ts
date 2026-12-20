"use client";

import { supabase, errorText } from "./supabase";
import { useApp, toast } from "@/store/app";
import { loadProfiles } from "./data";
import { mergeGramActivity, type GramActivityItem } from "./gramSocialCore";

export type GramPerson = { id: string; username: string; display_name: string; avatar_url: string | null };

const me = () => useApp.getState().userId;

export async function searchGramPeople(query: string): Promise<GramPerson[]> {
  const raw = query.replace(/^@/, "").trim().slice(0, 32);
  const user = raw.replace(/[^a-z0-9_.]/gi, "");
  const name = raw.replace(/[%_,()]/g, "");
  if (user.length < 1 && name.length < 2) return [];
  const filters = [user ? `username.ilike.${user}%` : "", name.length >= 2 ? `display_name.ilike.%${name}%` : ""].filter(Boolean).join(",");
  const { data, error } = await supabase
    .from("profiles")
    .select("id,username,display_name,avatar_url")
    .or(filters)
    .limit(8);
  if (error) {
    toast(errorText(error), "error");
    return [];
  }
  const rows = ((data ?? []) as GramPerson[]).filter((p) => p.id !== me());
  void loadProfiles(rows.map((p) => p.id));
  return rows;
}

export async function suggestedGramPeople(): Promise<GramPerson[]> {
  const uid = me();
  if (!uid) return [];
  const [{ data: follows }, { data: posts }] = await Promise.all([
    supabase.from("gram_follows").select("followee_id").eq("follower_id", uid),
    supabase.from("gram_posts").select("author_id").order("created_at", { ascending: false }).limit(40),
  ]);
  const skip = new Set<string>([uid, ...((follows ?? []) as { followee_id: string }[]).map((f) => f.followee_id)]);
  const ids = [...new Set(((posts ?? []) as { author_id: string }[]).map((p) => p.author_id).filter((id) => !skip.has(id)))].slice(0, 8);
  if (!ids.length) return [];
  const { data } = await supabase.from("profiles").select("id,username,display_name,avatar_url").in("id", ids);
  const rows = (data ?? []) as GramPerson[];
  void loadProfiles(rows.map((p) => p.id));
  return rows;
}

export async function gramActivity(): Promise<GramActivityItem[]> {
  const uid = me();
  if (!uid) return [];
  const { data: mine } = await supabase.from("gram_posts").select("id").eq("author_id", uid).order("created_at", { ascending: false }).limit(80);
  const postIds = ((mine ?? []) as { id: string }[]).map((p) => p.id);
  const [likes, comments, follows] = await Promise.all([
    postIds.length
      ? supabase.from("gram_likes").select("post_id,user_id,created_at").in("post_id", postIds).neq("user_id", uid).order("created_at", { ascending: false }).limit(30)
      : Promise.resolve({ data: [] as { post_id: string; user_id: string; created_at: string }[] }),
    postIds.length
      ? supabase.from("gram_comments").select("id,post_id,author_id,body,created_at").in("post_id", postIds).neq("author_id", uid).order("created_at", { ascending: false }).limit(30)
      : Promise.resolve({ data: [] as { id: number; post_id: string; author_id: string; body: string; created_at: string }[] }),
    supabase.from("gram_follows").select("follower_id,created_at").eq("followee_id", uid).order("created_at", { ascending: false }).limit(30),
  ]);
  const items: GramActivityItem[] = [];
  for (const row of (likes.data ?? []) as { post_id: string; user_id: string; created_at: string }[]) {
    items.push({ id: `like:${row.post_id}:${row.user_id}`, kind: "like", actorId: row.user_id, postId: row.post_id, text: "liked your post", createdAt: row.created_at });
  }
  for (const row of (comments.data ?? []) as { id: number; post_id: string; author_id: string; body: string; created_at: string }[]) {
    items.push({ id: `comment:${row.id}`, kind: "comment", actorId: row.author_id, postId: row.post_id, text: row.body, createdAt: row.created_at });
  }
  for (const row of (follows.data ?? []) as { follower_id: string; created_at: string }[]) {
    items.push({ id: `follow:${row.follower_id}`, kind: "follow", actorId: row.follower_id, postId: null, text: "started following you", createdAt: row.created_at });
  }
  const merged = mergeGramActivity(items);
  void loadProfiles(merged.map((i) => i.actorId));
  return merged;
}

export async function editGramCaption(postId: string, caption: string) {
  const next = caption.trim().slice(0, 2200);
  const { error } = await supabase.from("gram_posts").update({ caption: next }).eq("id", postId);
  if (error) {
    toast(errorText(error), "error");
    return null;
  }
  return next;
}

let hiddenCache: { at: number; ids: Set<string> } | null = null;

export async function hiddenGramPostIds(): Promise<Set<string>> {
  const uid = me();
  if (!uid) return new Set();
  if (hiddenCache && Date.now() - hiddenCache.at < 15_000) return hiddenCache.ids;
  const { data, error } = await supabase.from("gram_hidden").select("post_id").eq("user_id", uid);
  if (error) return new Set();
  const ids = new Set(((data ?? []) as { post_id: string }[]).map((r) => r.post_id));
  hiddenCache = { at: Date.now(), ids };
  return ids;
}

export async function hideGramPost(postId: string) {
  const uid = me();
  if (!uid) return false;
  const { error } = await supabase.from("gram_hidden").insert({ user_id: uid, post_id: postId });
  if (error && !/duplicate|unique/i.test(error.message)) {
    toast(errorText(error), "error");
    return false;
  }
  hiddenCache = null;
  return true;
}

export async function withoutHiddenPosts<T extends { id: string }>(rows: T[]): Promise<T[]> {
  const hidden = await hiddenGramPostIds();
  if (!hidden.size) return rows;
  return rows.filter((r) => !hidden.has(r.id));
}
