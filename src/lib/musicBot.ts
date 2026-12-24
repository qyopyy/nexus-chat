import { parseDownloadLink, type ParsedDownloadLink } from "./mp3Downloader.ts";

/**
 * Music Bot — client half.
 *
 * Paste a YouTube or SoundCloud link in a server channel (or use it with
 * /play) and the bot resolves the audio on the server (/api/music/bot-queue,
 * via the app's existing YouTube-extractor and SoundCloud-official paths)
 * and adds it to that space's Listen Together queue. Playback itself is the
 * shared Listen Together player (src/lib/spaceMusic.ts) — synced local
 * playback for everyone tuned in. Voice channels are a WebRTC peer mesh with
 * no server-side audio injection point, so the bot deliberately plays
 * through Listen Together instead of pretending to sit in voice.
 *
 * Bot-queued tracks are stored in the space-music bucket under
 * `${spaceId}/bot/bot-yt-…` / `bot-sc-…` names (space_tracks.kind only allows
 * 'upload' | 'spotify'), and trackSource() derives the badge from the file
 * name inside the track's sb:// url.
 */

export type MusicLink = ParsedDownloadLink;

/** First YouTube/SoundCloud track link anywhere in a chat message, if any. */
export function parseMusicLink(text: string): MusicLink | null {
  for (const token of (text || "").split(/\s+/)) {
    const link = parseDownloadLink(token.replace(/^[<([{"']+/, "").replace(/[>)\]},."']+$/, ""));
    if (link) return link;
  }
  return null;
}

export type MusicCommand =
  | { name: "play"; url: string }
  | { name: "np" | "queue" | "skip" | "stop" };

const MUSIC_COMMANDS: Record<string, MusicCommand["name"]> = {
  play: "play",
  np: "np",
  nowplaying: "np",
  queue: "queue",
  q: "queue",
  skip: "skip",
  next: "skip",
  stop: "stop",
};

/**
 * Parse a Music Bot slash command. Returns null for anything that isn't one
 * (other bots' commands fall through to the bots edge function untouched).
 * `/play` without a link is NOT a music command — the edge function's
 * friendly usage reply handles it.
 */
export function parseMusicCommand(text: string): MusicCommand | null {
  const m = /^\s*\/([a-z]+)\s*([\s\S]*)$/i.exec(text || "");
  if (!m) return null;
  const name = MUSIC_COMMANDS[m[1].toLowerCase()];
  if (!name) return null;
  if (name === "play") {
    const link = parseMusicLink(m[2] || "");
    return link ? { name: "play", url: link.url } : null;
  }
  return { name };
}

/** Where a queued track came from, derived from the file name in its url. */
export function trackSource(trackUrl: string | null | undefined): "youtube" | "soundcloud" | null {
  if (!trackUrl) return null;
  const name = trackUrl.split("/").pop() || "";
  if (name.startsWith("bot-yt-")) return "youtube";
  if (name.startsWith("bot-sc-")) return "soundcloud";
  return null;
}

/** True when the track was queued by Music Bot (either source). */
export function isBotTrack(trackUrl: string | null | undefined): boolean {
  return trackSource(trackUrl) !== null;
}

export type QueuedTrack = { id: string; title: string; artist: string | null; source: "youtube" | "soundcloud" };
