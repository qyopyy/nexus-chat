import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { userFromRequest } from "@/lib/soundcloudServer";
import { downloadFileBase, isMp3Quality, parseYouTubeLink, withId3Tags } from "@/lib/mp3Downloader";
import { cobaltBase, extractMp3, youtubeMeta } from "@/lib/musicExtract";

/**
 * MP3 Downloader (YouTube side). SoundCloud downloads run through the existing
 * official OAuth flow in /api/acetate/soundcloud/*.
 *
 * Metadata + extraction live in @/lib/musicExtract (shared with the Music Bot
 * queue route): oEmbed for metadata, a cobalt-compatible extractor the admin
 * controls for audio (COBALT_API_URL). Without the extractor the download
 * action answers 503 with setup instructions instead of scraping YouTube.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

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
