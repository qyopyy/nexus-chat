/**
 * Shared YouTube metadata + audio extraction (server-only).
 *
 * Used by the MP3 Downloader route (/api/music/mp3-downloader) and the Music
 * Bot queue route (/api/music/bot-queue) so both resolve a YouTube link the
 * exact same way. Metadata comes from YouTube oEmbed (no key needed). Audio
 * extraction needs a cobalt-compatible extractor the admin controls:
 * COBALT_API_URL (and COBALT_API_KEY if it requires auth). Without it,
 * extractMp3 throws an honest "isn't switched on" error — the app never
 * scrapes YouTube directly.
 */

export type TrackMeta = { title: string; artist: string | null; thumbnail: string | null; url: string };

export const MAX_AUDIO_BYTES = 80 * 1024 * 1024;

export async function youtubeMeta(id: string, url: string): Promise<TrackMeta> {
  const res = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`, {
    headers: { Accept: "application/json" },
  });
  if (res.status === 401 || res.status === 403) {
    throw new Error("That video is private or embedding is disabled, so YouTube won't share its details.");
  }
  if (!res.ok) throw new Error("YouTube didn't return that video — it may be removed, private or age-restricted.");
  const j = (await res.json().catch(() => null)) as { title?: string; author_name?: string; thumbnail_url?: string } | null;
  return {
    title: j?.title?.trim() || `YouTube ${id}`,
    artist: j?.author_name?.trim() || null,
    thumbnail: j?.thumbnail_url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    url,
  };
}

export function cobaltBase(): string | null {
  const raw = (process.env.COBALT_API_URL || "").trim().replace(/\/+$/, "");
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.hostname !== "localhost" && u.hostname !== "127.0.0.1") return null;
    return raw;
  } catch {
    return null;
  }
}

export function cobaltReady(): boolean {
  return cobaltBase() !== null;
}

export async function extractMp3(url: string, kbps: number): Promise<Uint8Array> {
  const base = cobaltBase();
  if (!base) {
    throw new Error(
      "YouTube extraction isn't switched on yet. Martin: run a cobalt instance and set COBALT_API_URL (and COBALT_API_KEY if it needs auth) in Vercel env — see .env.example. SoundCloud downloads work without it.",
    );
  }
  const headers: Record<string, string> = { Accept: "application/json", "Content-Type": "application/json" };
  const key = (process.env.COBALT_API_KEY || "").trim();
  if (key) headers.Authorization = `Api-Key ${key}`;
  const res = await fetch(base, {
    method: "POST",
    headers,
    body: JSON.stringify({ url, downloadMode: "audio", audioFormat: "mp3", audioBitrate: String(kbps) }),
  });
  const j = (await res.json().catch(() => null)) as { status?: string; url?: string; error?: { code?: string } } | null;
  if (!res.ok || !j?.url || (j.status !== "tunnel" && j.status !== "redirect" && j.status !== "stream")) {
    throw new Error(
      j?.error?.code
        ? `The extractor couldn't get that video (${j.error.code}). It may be private, age-restricted or removed.`
        : "The extractor couldn't get that video. It may be private, age-restricted or removed.",
    );
  }
  // The tunnel/redirect URL comes from the admin's own extractor; still require https.
  const fileUrl = new URL(j.url);
  if (fileUrl.protocol !== "https:" && fileUrl.hostname !== "localhost" && fileUrl.hostname !== "127.0.0.1") {
    throw new Error("The extractor returned an unsafe download URL.");
  }
  const file = await fetch(fileUrl, { redirect: "follow" });
  if (!file.ok || !file.body) throw new Error(`Audio download failed (${file.status}).`);
  const length = Number(file.headers.get("content-length") || 0);
  if (length > MAX_AUDIO_BYTES) throw new Error("That audio is over 80 MB — pick a lower quality or a shorter video.");
  const reader = file.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_AUDIO_BYTES) {
      await reader.cancel();
      throw new Error("That audio is over 80 MB — pick a lower quality or a shorter video.");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.byteLength;
  }
  if (!bytes.length) throw new Error("The extractor returned an empty file.");
  return bytes;
}
