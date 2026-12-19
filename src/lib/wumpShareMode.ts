"use client";

import { supabase } from "@/lib/supabase";
import { isWumpShareMode, type WumpShareMode } from "@/lib/wumpEdge";

const MODE_KEY = "wump.shareMode.v1";
const HIDE_KEY = "wump.friendHide.v1";

export type { WumpShareMode };

function missingRpc(error: { message?: string; code?: string } | null) {
  const msg = `${error?.message ?? ""} ${error?.code ?? ""}`;
  return /could not find|schema cache|does not exist|PGRST202|42883|wump_ghost|wump_pin_hide/i.test(msg);
}

export function loadShareMode(): WumpShareMode {
  try {
    const value = localStorage.getItem(MODE_KEY);
    if (isWumpShareMode(value)) return value;
  } catch {
    /* private mode */
  }
  return "precise";
}

export function saveShareMode(mode: WumpShareMode) {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    /* private mode */
  }
}

export function loadHiddenFriendsLocal(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(HIDE_KEY) || "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter((id): id is string => typeof id === "string" && id.length > 0);
  } catch {
    return [];
  }
}

function saveHiddenFriendsLocal(ids: string[]) {
  try {
    localStorage.setItem(HIDE_KEY, JSON.stringify(ids));
  } catch {
    /* private mode */
  }
}

/** Server ghost column. False when the migration is not applied yet. */
export async function setWumpGhost(on: boolean): Promise<boolean> {
  const { error } = await supabase.rpc("wump_set_ghost", { p_on: on });
  if (!error) return true;
  if (missingRpc(error)) return false;
  return false;
}

export async function loadFriendHides(): Promise<string[]> {
  const local = loadHiddenFriendsLocal();
  const { data, error } = await supabase.rpc("wump_friend_hides");
  if (error || !Array.isArray(data)) return local;
  const ids = data.filter((id): id is string => typeof id === "string");
  const merged = [...new Set([...local, ...ids])];
  saveHiddenFriendsLocal(merged);
  return merged;
}

/** Hide your pin from one friend. Local hide still applies when the migration is missing. */
export async function setFriendHide(friendId: string, hide: boolean): Promise<{ server: boolean }> {
  const local = new Set(loadHiddenFriendsLocal());
  if (hide) local.add(friendId);
  else local.delete(friendId);
  saveHiddenFriendsLocal([...local]);
  const { error } = await supabase.rpc("wump_set_friend_hide", { p_friend: friendId, p_hide: hide });
  return { server: !error && !missingRpc(error) };
}

/** Keep a frozen pin alive by republishing the coordinates the user froze, not a fresh GPS fix. */
export async function republishFrozen(lat: number, lng: number, visible: string, label?: string | null) {
  const { error } = await supabase.rpc("bump_publish", {
    p_lat: lat,
    p_lng: lng,
    p_accuracy: 40,
    p_visible: visible,
    p_label: label || null,
    p_precision: "exact",
    p_heading: null,
    p_speed: 0,
    p_battery: null,
    p_place_name: null,
    p_place_locality: null,
  });
  return !error;
}
