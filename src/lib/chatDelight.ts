"use client";

import { supabase, errorText } from "./supabase";
import { toast } from "@/store/app";
import { loadProfiles } from "./data";
import type { Message } from "./types";

export type SavedRow = {
  saved_at: string;
  message_id: string;
  conversation_id: string;
  author_id: string;
  content: string;
  attachment_name: string | null;
  attachment_type: string | null;
  created_at: string;
};

export type PinRow = {
  conversation_id: string;
  message_id: string;
  pinned_by: string | null;
  pinned_at: string;
  messages?: Message | Message[] | null;
};

export async function toggleSaveMessage(messageId: string): Promise<boolean | null> {
  const { data, error } = await supabase.rpc("toggle_save_message", { p_message: messageId });
  if (error) {
    toast(errorText(error), "error");
    return null;
  }
  const on = !!data;
  toast(on ? "Saved" : "Removed from saved", "success");
  return on;
}

export async function isMessageSaved(messageId: string) {
  const { data } = await supabase.from("message_saves").select("message_id").eq("message_id", messageId).maybeSingle();
  return !!data;
}

export async function listSavedMessages(limit = 50) {
  const { data, error } = await supabase.rpc("list_saved_messages", { p_limit: limit });
  if (error) {
    throw error;
  }
  const rows = (data ?? []) as SavedRow[];
  const { decryptMessage, isEncryptedText } = await import("./e2ee");
  const decoded = await Promise.all(
    rows.map(async (row) => {
      if (!isEncryptedText(row.content)) return row;
      const message = await decryptMessage({ content: row.content, conversation_id: row.conversation_id, author_id: row.author_id });
      return { ...row, content: message.content };
    }),
  );
  await loadProfiles(decoded.map((r) => r.author_id));
  return decoded;
}

export async function pinMessage(messageId: string) {
  const { error } = await supabase.rpc("pin_message", { p_message: messageId });
  if (error) toast(errorText(error), "error");
  else toast("Pinned", "success");
  return !error;
}

export async function unpinMessage(messageId: string) {
  const { error } = await supabase.rpc("unpin_message", { p_message: messageId });
  if (error) toast(errorText(error), "error");
  else toast("Unpinned", "success");
  return !error;
}

type PinListRow = {
  message_id: string;
  pinned_by: string | null;
  pinned_at: string;
  author_id: string;
  content: string;
  attachment_name: string | null;
  attachment_type: string | null;
  created_at: string;
  deleted_at: string | null;
};

async function decodePinRows(rows: PinRow[]): Promise<PinRow[]> {
  const { decryptMessage, isEncryptedText } = await import("./e2ee");
  return Promise.all(
    rows.map(async (row) => {
      const message = Array.isArray(row.messages) ? row.messages[0] : row.messages;
      if (!message || !isEncryptedText(message.content)) return row;
      const decoded = await decryptMessage(message);
      return { ...row, messages: decoded };
    }),
  );
}

function pinsFromList(rows: PinListRow[], conversationId: string): PinRow[] {
  return rows.map((row) => ({
    conversation_id: conversationId,
    message_id: row.message_id,
    pinned_by: row.pinned_by,
    pinned_at: row.pinned_at,
    messages: {
      id: row.message_id,
      conversation_id: conversationId,
      author_id: row.author_id,
      content: row.content,
      attachment_name: row.attachment_name,
      attachment_type: row.attachment_type,
      created_at: row.created_at,
      deleted_at: row.deleted_at,
    } as Message,
  }));
}

export async function listPins(conversationId: string) {
  const listed = await supabase.rpc("list_pinned_messages", { p_conv: conversationId });
  if (!listed.error) {
    const rows = await decodePinRows(pinsFromList((listed.data ?? []) as PinListRow[], conversationId));
    await loadProfiles(rows.flatMap((r) => {
      const m = Array.isArray(r.messages) ? r.messages[0] : r.messages;
      return m?.author_id ? [m.author_id] : [];
    }));
    return rows;
  }
  const pins = await supabase
    .from("message_pins")
    .select("conversation_id, message_id, pinned_by, pinned_at")
    .eq("conversation_id", conversationId)
    .order("pinned_at", { ascending: false })
    .limit(50);
  if (pins.error) {
    toast(errorText(pins.error), "error");
    return [] as PinRow[];
  }
  const ids = (pins.data ?? []).map((row) => row.message_id as string);
  if (!ids.length) return [] as PinRow[];
  const msgs = await supabase
    .from("messages")
    .select("id, content, author_id, attachment_name, attachment_type, created_at, deleted_at, conversation_id")
    .in("id", ids);
  const byId = new Map(((msgs.data ?? []) as Message[]).map((m) => [m.id, m]));
  const rows = (pins.data ?? []).map((row) => ({
    conversation_id: row.conversation_id as string,
    message_id: row.message_id as string,
    pinned_by: row.pinned_by as string | null,
    pinned_at: row.pinned_at as string,
    messages: byId.get(row.message_id as string) ?? null,
  })) as PinRow[];
  const decodedRows = await decodePinRows(rows);
  await loadProfiles(decodedRows.flatMap((r) => {
    const m = Array.isArray(r.messages) ? r.messages[0] : r.messages;
    return m?.author_id ? [m.author_id] : [];
  }));
  return decodedRows;
}

export async function searchMessages(conversationId: string, q: string) {
  const needle = q.trim().toLowerCase();
  if (needle.length < 2) return [] as Message[];
  const { data, error } = await supabase.rpc("search_messages", { p_conv: conversationId, p_q: q, p_limit: 40 });
  if (error) {
    toast(errorText(error), "error");
    return [] as Message[];
  }
  const { decryptMessages, isEncryptedText } = await import("./e2ee");
  const server = await decryptMessages((data ?? []) as Message[]);
  const recent = await supabase
    .from("messages")
    .select("id,content,author_id,conversation_id,created_at,attachment_name,attachment_type,deleted_at")
    .eq("conversation_id", conversationId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(200);
  const local = await decryptMessages((recent.data ?? []) as Message[]);
  // Voice-note transcripts are searchable too (slate 2026-12-23): check the
  // device cache first, then the server column for the voice notes in scope.
  const { fetchTranscripts, localTranscriptMap } = await import("./voiceTranscript");
  const txMap = new Map(Object.entries(localTranscriptMap()));
  const voiceIds = local.filter((m) => (m.attachment_type ?? "").startsWith("audio/") && !txMap.has(m.id)).map((m) => m.id);
  if (voiceIds.length) {
    const serverTx = await fetchTranscripts(voiceIds);
    for (const [id, text] of serverTx) txMap.set(id, text);
  }
  const hit = (m: Message) => {
    const text = m.content ?? "";
    if (!isEncryptedText(text) && text.toLowerCase().includes(needle)) return true;
    const tx = txMap.get(m.id);
    return !!tx && tx.toLowerCase().includes(needle);
  };
  const seen = new Set<string>();
  const msgs: Message[] = [];
  for (const message of [...local.filter(hit), ...server.filter(hit)]) {
    if (seen.has(message.id)) continue;
    seen.add(message.id);
    msgs.push(message);
    if (msgs.length >= 40) break;
  }
  await loadProfiles(msgs.map((m) => m.author_id));
  return msgs;
}

export type MediaRow = {
  id: string;
  author_id: string;
  created_at: string;
  content: string | null;
  attachment_url: string | null;
  attachment_name: string | null;
  attachment_type: string | null;
  link: string | null;
};

/**
 * Media gallery data (v1.66.0): the conversation's photos, files and links,
 * newest first, from the messages table the client already reads. Links are
 * extracted from message text client-side; encrypted content is decrypted
 * first (same helper as in-chat search), so sealed chats still work.
 */
export async function listConversationMedia(conversationId: string): Promise<{ photos: MediaRow[]; files: MediaRow[]; links: MediaRow[] }> {
  const { data, error } = await supabase
    .from("messages")
    .select("id,author_id,created_at,content,attachment_url,attachment_name,attachment_type")
    .eq("conversation_id", conversationId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(400);
  if (error) {
    toast(errorText(error), "error");
    return { photos: [], files: [], links: [] };
  }
  const { decryptMessages } = await import("./e2ee");
  const rows = (await decryptMessages((data ?? []) as Message[])) as unknown as MediaRow[];
  const photos: MediaRow[] = [];
  const files: MediaRow[] = [];
  const links: MediaRow[] = [];
  const urlRe = /https?:\/\/[^\s<>"')]+/i;
  for (const r of rows) {
    if (r.attachment_url) {
      if ((r.attachment_type ?? "").startsWith("image/")) photos.push(r);
      else files.push(r);
    }
    const m = r.content?.match(urlRe);
    if (m) links.push({ ...r, link: m[0] });
  }
  return { photos, files, links };
}

export type GlobalSearchKind = "all" | "links" | "files";

/**
 * Server-side global search: Postgres does the matching (ilike, backed by the
 * pg_trgm indexes in 20261221233000_message_search_trgm.sql) instead of the
 * old approach of downloading the newest 400 messages and filtering in the
 * browser — that missed older hits and cost a big payload on every keystroke
 * pause. RLS still scopes rows to what the signed-in user can read. Encrypted
 * rows cannot be matched server-side, so ciphertext hits are dropped after
 * decryption, exactly as before.
 */
export async function searchAllMessages(
  q: string,
  opts?: { kind?: GlobalSearchKind; authorId?: string; has?: import("./searchFilters").HasKind[]; before?: string; after?: string },
) {
  const { messageSearchOrFilter } = await import("./searchNeedle");
  const orFilter = messageSearchOrFilter(q);
  const hasFilters = !!(opts?.has?.length || opts?.before || opts?.after || opts?.authorId || opts?.kind === "links" || opts?.kind === "files");
  if (!orFilter && !hasFilters) return [] as Message[];
  let query = supabase
    .from("messages")
    .select("id,content,author_id,conversation_id,created_at,attachment_name,attachment_type,attachment_url,deleted_at")
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(40);
  if (orFilter) query = query.or(orFilter);
  if (opts?.kind === "links") query = query.ilike("content", "%http%");
  if (opts?.kind === "files") query = query.not("attachment_url", "is", null);
  if (opts?.authorId) query = query.eq("author_id", opts.authorId);
  for (const kind of opts?.has ?? []) {
    if (kind === "image") query = query.like("attachment_type", "image/%");
    else if (kind === "video") query = query.like("attachment_type", "video/%");
    else if (kind === "audio") query = query.like("attachment_type", "audio/%");
    else if (kind === "file") query = query.not("attachment_url", "is", null);
    else if (kind === "link") query = query.ilike("content", "%http%");
    else if (kind === "gif") query = query.or("content.ilike.%[gif:%,attachment_type.eq.image/gif");
  }
  if (opts?.after) query = query.gte("created_at", opts.after);
  if (opts?.before) query = query.lt("created_at", opts.before);
  const { data, error } = await query;
  if (error) {
    toast(errorText(error), "error");
    return [] as Message[];
  }
  const { decryptMessages, isEncryptedText } = await import("./e2ee");
  const rows = await decryptMessages((data ?? []) as Message[]);
  const msgs = rows.filter((m) => !isEncryptedText(m.content ?? ""));
  await loadProfiles(msgs.map((m) => m.author_id));
  return msgs;
}
