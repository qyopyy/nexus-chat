"use client";

import { useEffect } from "react";
import { errorText, supabase } from "./supabase";
import { useApp } from "@/store/app";
import { getDeviceLocation } from "./location";
import { wumpGeocode } from "./wumpGeocode";
import { placeLine, clampPct } from "./deviceBar";

export type NexusItem = {
  id: string;
  user_id: string;
  name: string;
  kind: string;
  note: string | null;
  linked_device_id: string | null;
  lat: number | null;
  lng: number | null;
  accuracy_m: number | null;
  place: string | null;
  seen_at: string | null;
  seen_by: string | null;
  battery_l: number | null;
  battery_r: number | null;
  battery_c: number | null;
  battery_at: string | null;
  created_at: string;
};

export type NewItem = { name: string; kind: string; note?: string | null; linked_device_id?: string | null };

/** The table is created by a one-time SQL file; until then the bar still works without items. */
export function needsSetup(message: string) {
  return /nexus_items|relation .* does not exist|schema cache/i.test(message);
}

function uid() {
  const id = useApp.getState().userId;
  if (!id) throw new Error("Sign in required");
  return id;
}

export async function listItems(): Promise<NexusItem[]> {
  const { data, error } = await supabase.from("nexus_items").select("*").eq("user_id", uid()).order("created_at", { ascending: false }).limit(200);
  if (error) throw new Error(errorText(error));
  return (data ?? []) as NexusItem[];
}

export async function addItem(input: NewItem): Promise<NexusItem> {
  const name = input.name.trim().slice(0, 40);
  if (!name) throw new Error("Give it a name");
  const { data, error } = await supabase
    .from("nexus_items")
    .insert({ user_id: uid(), name, kind: input.kind, note: input.note?.trim().slice(0, 200) || null, linked_device_id: input.linked_device_id || null })
    .select("*")
    .single();
  if (error) throw new Error(errorText(error));
  return data as NexusItem;
}

export async function updateItem(id: string, patch: Partial<Pick<NexusItem, "name" | "kind" | "note" | "linked_device_id" | "battery_l" | "battery_r" | "battery_c" | "battery_at">>) {
  const { error } = await supabase.from("nexus_items").update(patch).eq("user_id", uid()).eq("id", id);
  if (error) throw new Error(errorText(error));
}

export async function deleteItem(id: string) {
  const { error } = await supabase.from("nexus_items").delete().eq("user_id", uid()).eq("id", id);
  if (error) throw new Error(errorText(error));
}

/** Save a place as the item's last-known spot. */
export async function setItemPlace(id: string, p: { lat: number; lng: number; accuracy?: number | null; seenBy?: string | null }) {
  const geo = await wumpGeocode(p.lat, p.lng).catch(() => null);
  const place = placeLine(geo?.city || geo?.locality || geo?.name, geo?.country) || geo?.display || null;
  const { error } = await supabase
    .from("nexus_items")
    .update({ lat: p.lat, lng: p.lng, accuracy_m: p.accuracy ?? null, place: place?.slice(0, 160) ?? null, seen_at: new Date().toISOString(), seen_by: p.seenBy?.slice(0, 40) ?? null })
    .eq("user_id", uid())
    .eq("id", id);
  if (error) throw new Error(errorText(error));
}

/** "Mark here": use this device's current position as where the item is now. */
export async function markItemHere(id: string, seenBy: string) {
  const loc = await getDeviceLocation({ highAccuracy: true, timeoutMs: 12000 });
  await setItemPlace(id, { lat: loc.lat, lng: loc.lng, accuracy: loc.accuracy, seenBy });
  return loc;
}

export async function setAirpodsBattery(id: string, v: { l: number | null; r: number | null; c: number | null }) {
  await updateItem(id, { battery_l: clampPct(v.l), battery_r: clampPct(v.r), battery_c: clampPct(v.c), battery_at: new Date().toISOString() });
}

export function subscribeItems(userId: string, onChange: () => void) {
  const channel = supabase
    .channel(`items:${userId}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "nexus_items", filter: `user_id=eq.${userId}` }, onChange)
    .subscribe();
  return () => void supabase.removeChannel(channel);
}

/** Re-run `load` whenever the account's items change, and every 30 s as a fallback. */
export function useItemsFeed(userId: string | null, load: () => void) {
  useEffect(() => {
    if (!userId) return;
    load();
    const off = subscribeItems(userId, load);
    const t = window.setInterval(load, 30_000);
    return () => {
      off();
      window.clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
}

const WATCH_KEY = "nexus.leftbehind";
/** Items you asked to be warned about when you walk away from them (this device, while Nexus is open). */
export function watchedItems(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(WATCH_KEY) || "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
export function setWatched(id: string, on: boolean) {
  const set = new Set(watchedItems());
  if (on) set.add(id);
  else set.delete(id);
  try {
    localStorage.setItem(WATCH_KEY, JSON.stringify([...set]));
  } catch {
    /* private mode */
  }
}
