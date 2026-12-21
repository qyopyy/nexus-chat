import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { userFromRequest } from "@/lib/soundcloudServer";
import { downloadFileBase, isMp3Quality, parseYouTubeLink, withId3Tags } from "@/lib/mp3Downloader";

/**
 * MP3 Downloader (YouTube side). SoundCloud downloads run through the existing
 * official OAuth flow in /api/acetate/soundcloud/*.
 *
 * Metadata comes from YouTube oEmbed (no key needed). Audio extraction needs a
 * cobalt-compatible extractor Martin controls: set COBALT_API_URL to a
 * self-hosted cobalt instance (https://github.com/imputnet/cobalt) and,
 * if it requires auth, COBALT_API_KEY. Without it the route answers 503 with
 * setup instructions instead of scraping YouTube directly.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_BYTES = 80 * 1024 * 1024;

type Meta = { title: string; artist: string | null; thumbnail: string | null; url: string };

async function youtubeMeta(id: string, url: string): Promise<Meta> {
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

function cobaltBase(): string | null {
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

async function extractMp3(url: string, kbps: number): Promise<Uint8Array> {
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
  // The tunnel/redirect URL comes from Martin's own extractor; still require https.
  const fileUrl = new URL(j.url);
  if (fileUrl.protocol !== "https:" && fileUrl.hostname !== "localhost" && fileUrl.hostname !== "127.0.0.1") {
    throw new Error("The extractor returned an unsafe download URL.");
  }
  const file = await fetch(fileUrl, { redirect: "follow" });
  if (!file.ok || !file.body) throw new Error(`Audio download failed (${file.status}).`);
  const length = Number(file.headers.get("content-length") || 0);
  if (length > MAX_BYTES) throw new Error("That audio is over 80 MB — pick a lower quality or a shorter video.");
  const reader = file.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) {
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

export async function POST(req: Request) {
  const limited = rateLimit(req, "mp3-downloader", 30, 10 * 60_000);
  if (limited) return limited;
  const user = await userFromRequest(req);
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { url?: string; action?: string; quality?: unknown } | null;
  const parsed = parseYouTubeLink(String(body?.url || ""));
  if (!parsed) {
    return NextResponse.json(
      { error: "Paste a YouTube video link (youtube.com/watch, youtu.be, Shorts or music.youtube.com)." },
      { status: 400 },
    );
  }
  try {
    const meta = await youtubeMeta(parsed.id, parsed.url);
    if (body?.action !== "download") {
      return NextResponse.json({ meta, extractorReady: !!cobaltBase() });
    }
    const quality = isMp3Quality(body?.quality) && body.quality !== "original" ? body.quality : 320;
    const raw = await extractMp3(parsed.url, quality);
    const bytes = withId3Tags(raw, meta.title, meta.artist);
    const filename = `${downloadFileBase(meta.title, meta.artist)}.mp3`;
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
        "X-Nexus-Title": encodeURIComponent(meta.title),
        "X-Nexus-Artist": encodeURIComponent(meta.artist || ""),
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Download failed";
    const status = message.includes("isn't switched on") ? 503 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
