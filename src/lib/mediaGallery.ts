// Global media gallery: every photo / video / file / link shared in the
// signed-in user's conversations (RLS scopes the query). The pure helpers
// are testable; the fetch lazy-imports supabase so tests stay light.

export type MediaKind = "photos" | "videos" | "files" | "links";

export type GalleryMessage = {
  id: string;
  conversation_id: string;
  author_id: string;
  content: string | null;
  created_at: string;
  attachment_url?: string | null;
  attachment_name?: string | null;
  attachment_type?: string | null;
  deleted_at?: string | null;
};

export type GalleryItem = { kind: MediaKind; message: GalleryMessage };

export function classifyMessage(m: GalleryMessage): MediaKind | null {
  if (m.deleted_at) return null;
  const type = (m.attachment_type ?? "").toLowerCase();
  if (m.attachment_url) {
    if (type.startsWith("image/")) return "photos";
    if (type.startsWith("video/")) return "videos";
    return "files";
  }
  if (/https?:\/\/\S+/i.test(m.content ?? "")) return "links";
  return null;
}

export function galleryItems(messages: GalleryMessage[]): GalleryItem[] {
  const seen = new Set<string>();
  const items: GalleryItem[] = [];
  const sorted = [...messages].sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
  for (const m of sorted) {
    if (seen.has(m.id)) continue;
    const kind = classifyMessage(m);
    if (!kind) continue;
    seen.add(m.id);
    items.push({ kind, message: m });
  }
  return items;
}

const GALLERY_COLUMNS = "id,content,author_id,conversation_id,created_at,attachment_name,attachment_type,attachment_url,deleted_at";

export async function fetchMediaGallery(kind: MediaKind, limit = 120): Promise<GalleryMessage[]> {
  const { supabase } = await import("./supabase");
  let query = supabase.from("messages").select(GALLERY_COLUMNS).is("deleted_at", null).order("created_at", { ascending: false }).limit(limit);
  if (kind === "photos") query = query.not("attachment_url", "is", null).like("attachment_type", "image/%");
  else if (kind === "videos") query = query.not("attachment_url", "is", null).like("attachment_type", "video/%");
  else if (kind === "files") query = query.not("attachment_url", "is", null);
  else query = query.ilike("content", "%http%").is("attachment_url", null);
  const { data, error } = await query;
  if (error) throw error;
  const rows = (data ?? []) as GalleryMessage[];
  const { decryptMessages } = await import("./e2ee");
  const decoded = await decryptMessages(rows as never[]);
  const { loadProfiles } = await import("./data");
  await loadProfiles((decoded as GalleryMessage[]).map((m) => m.author_id));
  // Files tab includes photos/videos rows too; keep only this kind's items.
  return galleryItems(decoded as GalleryMessage[])
    .filter((i) => i.kind === kind)
    .map((i) => i.message);
}
