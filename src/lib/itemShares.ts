"use client";

import { errorText, supabase } from "./supabase";
import { useApp } from "@/store/app";
import { clampShareHours, shareExpires } from "./pack35";

export type ItemShare = {
  id: string;
  item_id: string;
  owner_id: string;
  viewer_id: string;
  expires_at: string;
  revoked: boolean;
  created_at: string;
};

export type SharedPlace = {
  share_id: string;
  name: string;
  kind: string;
  lat: number | null;
  lng: number | null;
  place: string | null;
  seen_at: string | null;
  expires_at: string;
};

function uid() {
  const id = useApp.getState().userId;
  if (!id) throw new Error("Sign in required");
  return id;
}

export async function shareItemPlace(itemId: string, viewerId: string, hours: number) {
  const me = uid();
  if (viewerId === me) throw new Error("Pick someone else");
  const expires = new Date(shareExpires(Date.now(), clampShareHours(hours))).toISOString();
  const { error } = await supabase.from("nexus_item_shares").insert({
    item_id: itemId,
    owner_id: me,
    viewer_id: viewerId,
    expires_at: expires,
  });
  if (error) throw new Error(errorText(error));
}

export async function myItemShares(itemId: string): Promise<ItemShare[]> {
  const me = uid();
  const { data, error } = await supabase
    .from("nexus_item_shares")
    .select("id, item_id, owner_id, viewer_id, expires_at, revoked, created_at")
    .eq("owner_id", me)
    .eq("item_id", itemId)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error(errorText(error));
  return (data ?? []) as ItemShare[];
}

export async function revokeItemShare(id: string) {
  const { error } = await supabase.from("nexus_item_shares").update({ revoked: true }).eq("id", id).eq("owner_id", uid());
  if (error) throw new Error(errorText(error));
}

export async function placesSharedWithMe(): Promise<SharedPlace[]> {
  const { data, error } = await supabase.rpc("nexus_shared_item_places");
  if (error) throw new Error(errorText(error));
  return (Array.isArray(data) ? data : []) as SharedPlace[];
}
