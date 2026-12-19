"use client";

// Nexus Call app: starting calls to Nexus people, a short call history kept on this device, and finding people.

import { supabase, errorText } from "./supabase";
import { refreshChatList, loadProfiles } from "./data";
import { prepareCallCapture, releaseCallCapture, startCall } from "./call";
import { toast } from "@/store/app";
import { logRecent } from "./callRecents";
export { clearRecents, loadRecents, logRecent, type Recent } from "./callRecents";

/** Ring a Nexus person (their direct chat is the call room). */
export async function callUser(userId: string, name: string, video: boolean): Promise<boolean> {
  prepareCallCapture(video);
  const { data, error } = await supabase.rpc("get_or_create_dm", { p_user: userId });
  if (error || !data) {
    await releaseCallCapture();
    toast(error ? errorText(error) : "Couldn't reach them", "error");
    return false;
  }
  await refreshChatList();
  logRecent({ kind: "nexus", who: userId, name, at: Date.now(), dir: "out", video });
  return startCall(data as string, { video });
}

export type Person = { id: string; username: string; display_name: string | null };
/** People whose @username starts with what was typed. */
export async function findPeople(q: string): Promise<Person[]> {
  const s = q.trim().replace(/^@/, "").replace(/[%_\\,()]/g, "");
  if (s.length < 2) return [];
  const { data } = await supabase.from("profiles").select("id,username,display_name").ilike("username", `${s}%`).order("username").limit(12);
  const list = (data ?? []) as Person[];
  await loadProfiles(list.map((p) => p.id));
  return list;
}
