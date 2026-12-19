/** Per-conversation chat wallpaper. The picture is stored for the chat so both people see it. */

import { supabase, errorText } from "./supabase";
import { useApp, toast } from "@/store/app";

const KEY = "nexus.chat.wallpapers";

type WallpaperMap = Record<string, string>;

const listeners = new Set<() => void>();

function load(): WallpaperMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: WallpaperMap = {};
    for (const [id, url] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof url === "string" && url.trim()) out[id] = url.trim();
    }
    return out;
  } catch {
    return {};
  }
}

function save(map: WallpaperMap) {
  try {
    localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    /* quota / private mode */
  }
  for (const cb of listeners) cb();
}

export function getChatWallpaper(conversationId: string): string | null {
  const url = load()[conversationId];
  return url || null;
}

export function setChatWallpaper(conversationId: string, url: string) {
  const trimmed = url.trim();
  if (!trimmed) {
    clearChatWallpaper(conversationId);
    return;
  }
  const map = load();
  map[conversationId] = trimmed;
  save(map);
}

export function clearChatWallpaper(conversationId: string) {
  const map = load();
  if (!(conversationId in map)) return;
  delete map[conversationId];
  save(map);
}

export function subscribeChatWallpapers(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export async function loadSharedWallpaper(conversationId: string) {
  const { data, error } = await supabase.from("conversations").select("wallpaper_url").eq("id", conversationId).maybeSingle();
  if (error || !data || !("wallpaper_url" in data)) return;
  const url = (data as { wallpaper_url?: string | null }).wallpaper_url;
  if (url) setChatWallpaper(conversationId, url);
  else clearChatWallpaper(conversationId);
}

export async function saveSharedWallpaper(conversationId: string, file: File) {
  const uid = useApp.getState().userId;
  if (!uid) {
    toast("Sign in first", "error");
    return false;
  }
  try {
    const keepGif = file.type === "image/gif" || file.type === "image/webp";
    const blob = keepGif ? file : (await (await import("./compressMedia")).compressImage(file, 1600, 0.82)).blob;
    const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : blob.type === "image/gif" ? "gif" : "jpg";
    const path = `${uid}/chat-wall-${conversationId.slice(0, 8)}-${Date.now()}.${ext}`;
    const uploaded = await supabase.storage.from("avatars").upload(path, blob, { contentType: blob.type || "image/jpeg", upsert: false });
    if (uploaded.error) {
      toast(errorText(uploaded.error), "error");
      return false;
    }
    const url = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
    const { error } = await supabase.rpc("set_conversation_wallpaper", { p_conv: conversationId, p_url: url });
    if (error) {
      toast(errorText(error), "error");
      return false;
    }
    setChatWallpaper(conversationId, url);
    toast("Wallpaper set for everyone in this chat", "success");
    return true;
  } catch (error) {
    toast(errorText(error), "error");
    return false;
  }
}

export async function clearSharedWallpaper(conversationId: string) {
  const { error } = await supabase.rpc("set_conversation_wallpaper", { p_conv: conversationId, p_url: "" });
  if (error) {
    toast(errorText(error), "error");
    return false;
  }
  clearChatWallpaper(conversationId);
  toast("Wallpaper cleared", "info");
  return true;
}

export async function saveSharedWallpaperUrl(conversationId: string, url: string) {
  const trimmed = url.trim();
  if (!trimmed) return clearSharedWallpaper(conversationId);
  if (!/^https:\/\//i.test(trimmed)) {
    toast("Use an https image link", "error");
    return false;
  }
  const { error } = await supabase.rpc("set_conversation_wallpaper", { p_conv: conversationId, p_url: trimmed });
  if (error) {
    toast(errorText(error), "error");
    return false;
  }
  setChatWallpaper(conversationId, trimmed);
  toast("Wallpaper set for everyone in this chat", "success");
  return true;
}

/** Read a local image file as a data URL (for wallpaper upload). */
export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result === "string") resolve(result);
      else reject(new Error("Could not read file"));
    };
    reader.onerror = () => reject(reader.error ?? new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}
