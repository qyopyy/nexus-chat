/**
 * Group conversation photos (v1.70.0) — a group DM's custom photo.
 * Backed by conversations.photo_url + the set_group_photo RPC, both added
 * by migration 20261227000000_mega_chat20.sql. Until that migration is
 * applied, reads find no column (handled quietly) and writes report
 * "pending" so the UI can say the update is needed instead of erroring.
 * Photos upload to the existing public "avatars" bucket, like wallpapers.
 */

import { supabase, errorText } from "./supabase";
import { useApp, toast } from "@/store/app";

const cache = new Map<string, string | null>();
const listeners = new Set<() => void>();

export function subscribeGroupPhotos(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function emit() {
  for (const cb of listeners) cb();
}

export function cachedGroupPhoto(conversationId: string): string | null {
  return cache.get(conversationId) ?? null;
}

export async function loadGroupPhoto(conversationId: string): Promise<string | null> {
  if (cache.has(conversationId)) return cache.get(conversationId) ?? null;
  const { data, error } = await supabase.from("conversations").select("photo_url").eq("id", conversationId).maybeSingle();
  const url = !error && data && typeof (data as { photo_url?: unknown }).photo_url === "string" ? ((data as { photo_url: string }).photo_url || null) : null;
  cache.set(conversationId, url);
  emit();
  return url;
}

export type GroupPhotoResult = "saved" | "pending" | "error";

export async function setGroupPhoto(conversationId: string, file: File): Promise<GroupPhotoResult> {
  const uid = useApp.getState().userId;
  if (!uid) {
    toast("Sign in first", "error");
    return "error";
  }
  try {
    const { compressImage } = await import("./compressMedia");
    const blob = (await compressImage(file, 512, 0.85)).blob;
    const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
    const path = `${uid}/group-${conversationId.slice(0, 8)}-${Date.now()}.${ext}`;
    const uploaded = await supabase.storage.from("avatars").upload(path, blob, { contentType: blob.type || "image/jpeg", upsert: false });
    if (uploaded.error) {
      toast(errorText(uploaded.error), "error");
      return "error";
    }
    const url = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
    return applyGroupPhotoUrl(conversationId, url);
  } catch {
    return "error";
  }
}

export async function applyGroupPhotoUrl(conversationId: string, url: string): Promise<GroupPhotoResult> {
  const { error } = await supabase.rpc("set_group_photo", { p_conv: conversationId, p_url: url });
  if (!error) {
    cache.set(conversationId, url || null);
    emit();
    return "saved";
  }
  const msg = errorText(error).toLowerCase();
  if (msg.includes("set_group_photo") || msg.includes("photo_url") || msg.includes("function") || msg.includes("schema")) return "pending";
  toast(errorText(error), "error");
  return "error";
}

export async function clearGroupPhoto(conversationId: string): Promise<GroupPhotoResult> {
  return applyGroupPhotoUrl(conversationId, "");
}
