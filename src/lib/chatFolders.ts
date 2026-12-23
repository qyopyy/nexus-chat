"use client";

/**
 * Chat folders / tags (slate 2026-12-23) — organise the conversation list
 * into named folders ("Family", "Collabs", "Teams"…). Backed by the
 * chat_folders table (migration 20261223235900_slate23); until it is applied,
 * folders live in localStorage on this device with the same shape, and the
 * store transparently upgrades to the server copy when it appears.
 */
import { supabase } from "./supabase.ts";

export type ChatFolder = {
  id: string;
  name: string;
  emoji: string;
  position: number;
  conversationIds: string[];
};

const LS_KEY = "nexus.chatFolders.v1";
const MAX_FOLDERS = 20;
const MAX_PER_FOLDER = 500;

function shape(raw: unknown): ChatFolder | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || typeof r.name !== "string") return null;
  const ids = Array.isArray(r.conversation_ids)
    ? (r.conversation_ids as unknown[]).filter((x): x is string => typeof x === "string")
    : Array.isArray(r.conversationIds)
      ? (r.conversationIds as string[])
      : [];
  return {
    id: r.id,
    name: r.name.slice(0, 40),
    emoji: typeof r.emoji === "string" && r.emoji ? r.emoji.slice(0, 16) : "📁",
    position: typeof r.position === "number" ? r.position : 0,
    conversationIds: ids.slice(0, MAX_PER_FOLDER),
  };
}

function loadLocal(): ChatFolder[] {
  try {
    const arr = JSON.parse(localStorage.getItem(LS_KEY) ?? "[]") as unknown[];
    return (Array.isArray(arr) ? arr : []).map(shape).filter((f): f is ChatFolder => !!f).sort(byPosition);
  } catch {
    return [];
  }
}

function saveLocal(folders: ChatFolder[]): void {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(folders.slice(0, MAX_FOLDERS)));
  } catch {
    /* device storage unavailable */
  }
}

const byPosition = (a: ChatFolder, b: ChatFolder) => a.position - b.position || a.name.localeCompare(b.name);

export function folderId(): string {
  return `cf${Date.now().toString(36)}${Math.floor(Math.random() * 1e9).toString(36)}`;
}

/** Load folders: server first, local fallback (also the pre-migration path). */
export async function loadChatFolders(userId: string | null): Promise<{ folders: ChatFolder[]; server: boolean }> {
  if (userId) {
    try {
      const { data, error } = await supabase
        .from("chat_folders")
        .select("id,name,emoji,position,conversation_ids")
        .eq("user_id", userId)
        .order("position", { ascending: true });
      if (!error && data) {
        const folders = data.map(shape).filter((f): f is ChatFolder => !!f).sort(byPosition);
        saveLocal(folders); // keep the offline copy fresh
        return { folders, server: true };
      }
    } catch {
      /* table missing pre-migration — local copy below */
    }
  }
  return { folders: loadLocal(), server: false };
}

const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

/** Save a folder (local always; server when available). Returns the folder
 *  with its canonical id — a first server save swaps the local id for the
 *  row's uuid so later saves update the same row. */
export async function upsertChatFolder(userId: string | null, folder: ChatFolder, server: boolean): Promise<ChatFolder> {
  let out = folder;
  if (server && userId) {
    try {
      const row = {
        user_id: userId,
        name: folder.name.slice(0, 40),
        emoji: folder.emoji.slice(0, 16),
        position: folder.position,
        conversation_ids: folder.conversationIds.slice(0, MAX_PER_FOLDER),
        updated_at: new Date().toISOString(),
      };
      if (isUuid(folder.id)) {
        await supabase.from("chat_folders").upsert({ id: folder.id, ...row });
      } else {
        const { data } = await supabase.from("chat_folders").insert(row).select("id").single();
        if (data?.id) out = { ...folder, id: data.id as string };
      }
    } catch {
      /* local copy below still saves */
    }
  }
  const local = loadLocal();
  const next = [...local.filter((f) => f.id !== folder.id && f.id !== out.id), out].sort(byPosition).slice(0, MAX_FOLDERS);
  saveLocal(next);
  return out;
}

export async function deleteChatFolder(userId: string | null, folder: ChatFolder, server: boolean): Promise<void> {
  saveLocal(loadLocal().filter((f) => f.id !== folder.id));
  if (server && userId) {
    try {
      await supabase.from("chat_folders").delete().eq("id", folder.id).eq("user_id", userId);
    } catch {
      /* local copy already updated */
    }
  }
}

/** Pure filter used by the sidebar: folder membership, "all" = everything. */
export function filterByFolder<T extends { id: string }>(chats: readonly T[], folder: ChatFolder | null): T[] {
  if (!folder) return [...chats];
  const set = new Set(folder.conversationIds);
  return chats.filter((c) => set.has(c.id));
}

export function toggleInFolder(folder: ChatFolder, conversationId: string): ChatFolder {
  const has = folder.conversationIds.includes(conversationId);
  return {
    ...folder,
    conversationIds: has
      ? folder.conversationIds.filter((id) => id !== conversationId)
      : [...folder.conversationIds, conversationId].slice(0, MAX_PER_FOLDER),
  };
}
