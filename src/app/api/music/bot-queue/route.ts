import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { parseDownloadLink, withId3Tags } from "@/lib/mp3Downloader";
import { cobaltReady, extractMp3, youtubeMeta } from "@/lib/musicExtract";
import {
  authenticatedRequest,
  cookieOptions,
  flagEnabled,
  liveSession,
  readDownload,
  resolveTrack,
  SC_COOKIE,
  sniffAudioExt,
  soundCloudConfigured,
  soundCloudMe,
} from "@/lib/soundcloudServer";

/**
 * Music Bot queue endpoint: resolve a pasted YouTube or SoundCloud link to
 * real audio and add it to a space's Listen Together queue (space_tracks).
 *
 * YouTube goes through the app's existing extractor path (@/lib/musicExtract —
 * the same cobalt setup as the MP3 Downloader; without COBALT_API_URL this
 * answers 503 honestly). SoundCloud goes through the app's official OAuth
 * path only (@/lib/soundcloudServer): the requester must have SoundCloud
 * connected and the track must have downloads enabled — streams are never
 * used, exactly like Acetate.
 *
 * The audio lands in the space-music bucket under a source-coded name
 * (bot-yt-… / bot-sc-…) because space_tracks.kind only allows
 * 'upload' | 'spotify'; the track row stores the usual sb:// url and the
 * Listen Together panel derives its YouTube / SoundCloud badge from the
 * file-name prefix (see src/lib/musicBot.ts). If nothing is playing, the
 * new track starts immediately. All reads/writes run through the caller's
 * RLS-scoped client, so space membership is enforced by the database, not
 * by trust.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

function cookieValue(req: Request) {
  const cookie = req.headers.get("cookie") || "";
  const raw = cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${SC_COOKIE}=`));
  return raw ? decodeURIComponent(raw.slice(SC_COOKIE.length + 1)) : undefined;
}

type Resolved = {
  title: string;
  artist: string | null;
  bytes: Uint8Array;
  ext: string;
  contentType: string;
  source: "youtube" | "soundcloud";
  prefix: "bot-yt-" | "bot-sc-";
};

export async function POST(req: Request) {
  const limited = rateLimit(req, "music-bot-queue", 15, 10 * 60_000);
  if (limited) return limited;
  const auth = await authenticatedRequest(req);
  if (!auth) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const { user, client } = auth;
  const body = (await req.json().catch(() => null)) as { spaceId?: string; url?: string } | null;
  const spaceId = String(body?.spaceId || "");
  const link = parseDownloadLink(String(body?.url || ""));
  if (!spaceId) return NextResponse.json({ error: "Missing space" }, { status: 400 });
  if (!link) {
    return NextResponse.json(
      { error: "Paste a YouTube or SoundCloud track link — Music Bot can't queue that one." },
      { status: 400 },
    );
  }

  // The space must exist, have Listen Together on, and the caller must be a
  // member (the membership row is also what the storage/RLS policies check).
  const { data: space } = await client.from("spaces").select("id, music_enabled").eq("id", spaceId).maybeSingle();
  if (!space) return NextResponse.json({ error: "That server doesn't exist (or you're not a member)." }, { status: 404 });
  if ((space as { music_enabled?: boolean }).music_enabled === false) {
    return NextResponse.json({ error: "Listen Together is turned off in this server." }, { status: 403 });
  }
  const { data: member } = await client
    .from("space_members")
    .select("user_id")
    .eq("space_id", spaceId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!member) return NextResponse.json({ error: "You're not a member of that server." }, { status: 403 });

  let sealed: string | null = null;
  try {
    let resolved: Resolved;
    if (link.source === "youtube") {
      if (!cobaltReady()) {
        return NextResponse.json(
          {
            error:
              "YouTube playback isn't switched on yet — the extractor (COBALT_API_URL) isn't configured on the server. SoundCloud links work without it.",
          },
          { status: 503 },
        );
      }
      const meta = await youtubeMeta(link.id, link.url);
      const raw = await extractMp3(link.url, 320);
      resolved = {
        title: meta.title,
        artist: meta.artist,
        bytes: withId3Tags(raw, meta.title, meta.artist),
        ext: "mp3",
        contentType: "audio/mpeg",
        source: "youtube",
        prefix: "bot-yt-",
      };
    } else {
      if (!soundCloudConfigured()) {
        return NextResponse.json({ error: "SoundCloud isn't configured on this server." }, { status: 503 });
      }
      if (!(await flagEnabled("soundcloud_import"))) {
        return NextResponse.json({ error: "SoundCloud import is turned off." }, { status: 403 });
      }
      const sess = await liveSession(cookieValue(req));
      sealed = sess.sealed;
      if (!sess.session || sess.session.userId !== user.id) {
        return NextResponse.json(
          { error: "Connect SoundCloud first (Apps → MP3 Downloader), then paste the link again." },
          { status: 401 },
        );
      }
      const me = await soundCloudMe(sess.session.access);
      const card = await resolveTrack(sess.session.access, me?.id || sess.session.scId, link.url);
      const file = await readDownload(sess.session.access, me?.id || sess.session.scId, card.id);
      const ext = sniffAudioExt(file.bytes, file.type);
      resolved = {
        title: file.card.title,
        artist: file.card.artist,
        bytes: file.bytes,
        ext,
        contentType: file.type.startsWith("audio/") ? file.type : "audio/mpeg",
        source: "soundcloud",
        prefix: "bot-sc-",
      };
    }

    const path = `${spaceId}/bot/${resolved.prefix}${crypto.randomUUID()}.${resolved.ext}`;
    const up = await client.storage
      .from("space-music")
      .upload(path, new Blob([Buffer.from(resolved.bytes)], { type: resolved.contentType }), { contentType: resolved.contentType });
    if (up.error) throw new Error(`Couldn't save the audio: ${up.error.message}`);
    const { data: track, error: insErr } = await client
      .from("space_tracks")
      .insert({ space_id: spaceId, title: resolved.title.slice(0, 200), artist: resolved.artist, url: `sb://space-music/${path}`, kind: "upload", added_by: user.id })
      .select("id, title, artist")
      .single();
    if (insErr || !track) throw new Error(insErr?.message || "Couldn't add the track to the queue.");

    // Start playback when the player is idle (nothing current) — mirrors the
    // client's writePlayer row shape; listeners pick the change up over
    // realtime.
    const { data: player } = await client.from("space_player").select("track_id").eq("space_id", spaceId).maybeSingle();
    let started = false;
    if (!player?.track_id) {
      const { error: playErr } = await client.from("space_player").upsert(
        {
          space_id: spaceId,
          track_id: track.id,
          is_playing: true,
          position: 0,
          updated_at: new Date().toISOString(),
          updated_by: user.id,
        },
        { onConflict: "space_id" },
      );
      if (!playErr) started = true;
    }

    const res = NextResponse.json({
      track: { id: track.id, title: track.title, artist: track.artist, source: resolved.source },
      started,
    });
    if (sealed) res.cookies.set(SC_COOKIE, sealed, cookieOptions(60 * 60 * 24 * 30));
    return res;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Music Bot couldn't queue that link.";
    const res = NextResponse.json({ error: message }, { status: 400 });
    if (sealed) res.cookies.set(SC_COOKIE, sealed, cookieOptions(60 * 60 * 24 * 30));
    return res;
  }
}
