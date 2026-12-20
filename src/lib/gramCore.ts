// Pure NexusGram helpers — no network, no browser globals required.

export type GramMediaLike = {
  path?: string | null;
  type?: "image" | "video" | string | null;
  poster?: string | null;
};

const VIDEO_EXT = /^(mp4|m4v|mov|webm|mkv|avi|3gp|3g2)$/i;
const IMAGE_EXT = /^(jpe?g|png|gif|webp|heic|heif|bmp|avif)$/i;

export function extractHashtags(text: string): string[] {
  const found = text.match(/#[\p{L}\p{N}_]+/gu) ?? [];
  return [...new Set(found.map((t) => t.slice(1).toLowerCase()))].slice(0, 20);
}

export function captionHasHashtag(caption: string, tag: string): boolean {
  const clean = tag.replace(/[^a-zA-Z0-9_]/g, "").toLowerCase();
  if (!clean) return false;
  return extractHashtags(caption).includes(clean);
}

/** browsers (esp. iOS) often leave File.type empty — infer from the name */
export function mediaKind(file: { type?: string; name?: string }): "video" | "image" | null {
  const t = (file.type || "").toLowerCase();
  if (t.startsWith("video/")) return "video";
  if (t.startsWith("image/")) return "image";
  const ext = ((file.name || "").split(".").pop() || "").toLowerCase();
  if (VIDEO_EXT.test(ext)) return "video";
  if (IMAGE_EXT.test(ext)) return "image";
  return null;
}

export const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}K` : String(n));

export const ago = (d: string, now = Date.now()) => {
  const s = (now - new Date(d).getTime()) / 1000;
  return s < 60 ? "now" : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : s < 604800 ? `${Math.floor(s / 86400)}d` : new Date(d).toLocaleDateString([], { month: "short", day: "numeric" });
};

/** Cover path for grids: videos prefer a poster, then the file itself. */
export function coverPath(media?: GramMediaLike | null): string {
  if (!media) return "";
  if (media.type === "video") return media.poster || media.path || "";
  return media.path || media.poster || "";
}

export function firstMedia<T>(media?: T[] | null): T | undefined {
  return media?.[0];
}

/**
 * Discover's first RPC page is score-ordered when p_before is null, so a
 * created_at cursor skips posts. A future timestamp forces newest-first pages.
 */
export function feedRequestBefore(scope: "following" | "discover", before?: string | null, now = Date.now()): string | null {
  if (before) return before;
  if (scope === "discover") return new Date(now + 24 * 60 * 60_000).toISOString();
  return null;
}

export function oldestCreatedAt(rows: { created_at: string }[]): string | null {
  if (!rows.length) return null;
  return rows.reduce((min, row) => (row.created_at < min ? row.created_at : min), rows[0].created_at);
}

export function mergeUniqueById<T extends { id: string }>(prev: T[], next: T[]): T[] {
  const seen = new Set(prev.map((row) => row.id));
  const out = [...prev];
  for (const row of next) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    out.push(row);
  }
  return out;
}

export function feedPageDone(fetched: number, limit: number): boolean {
  return fetched < limit;
}

/** Local calendar "on this day" — not UTC, so evening posts stay on the right day. */
export function isMemoryOnLocalDay(createdAt: string, now = new Date()): boolean {
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return false;
  return d.getFullYear() < now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
}

export function insertGrantBlocked(message: string): boolean {
  return /mood|remix_of|genre|schema|column|permission denied|42501/i.test(message);
}

export async function shareLink(url: string, title = "NexusGram"): Promise<"shared" | "copied" | "failed"> {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      await navigator.share({ title, url });
      return "shared";
    }
  } catch (e) {
    if ((e as { name?: string }).name === "AbortError") return "failed";
  }
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      return "copied";
    }
  } catch {
    /* */
  }
  return "failed";
}
