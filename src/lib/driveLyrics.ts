/**
 * Drive lyrics (1.68.0) — a Genius-powered Lyrics section for Drive audio.
 *
 * There is no external lyrics API in Nexus (no Genius.com key exists in the
 * repo, and none is added here): the "Genius integration" is the synced-
 * lyrics engine in lib/genius.ts (LRC parsing + karaoke line highlighting),
 * and Drive feeds it from sources that already exist on the device / in the
 * user's own Drive, in this order:
 *   1. a `.lrc` sidecar next to the track in Drive (same pattern as the
 *      `.covers` sidecars) — usually fully synced;
 *   2. lyrics embedded in the MP3 itself (ID3 USLT frame, via the existing
 *      parseId3v2 reader in lib/mp3Cover.ts);
 *   3. the signed-in user's own Genius profile song, when artist/title match
 *      (their published synced lyrics);
 *   4. lyrics the user pasted for this file, kept on this device only.
 * Everything here is pure or device-local; the component does the fetching.
 */

import { parseLrc, plainLyricsToLines, type LyricLine } from "./genius.ts";
import type { Id3Tag } from "./mp3Cover.ts";
import { cleanFolder } from "./driveFolders.ts";

export type TrackIdentity = { title: string; artist: string };

const stripExt = (name: string) => name.replace(/\.[a-z0-9]{2,5}$/i, "");

/** "01 - Artist - Title (Official Audio).mp3" → clean "Artist - Title" base. */
function cleanBase(name: string): string {
  return stripExt(name)
    .replace(/^\s*\d{1,3}\s*[.)_-]\s*/, "") // leading track number
    .replace(/_/g, " ")
    .replace(/\s*\((?:official[^)]*|lyrics?[^)]*|video|audio|hd|hq)\)\s*/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Who is this track? Stored upload metadata (vault_files.title/artist) wins;
 * otherwise the filename is parsed as "Artist - Title" (the convention every
 * downloader uses), falling back to the whole name as the title.
 */
export function parseTrackIdentity(f: { title?: string | null; artist?: string | null; name: string }): TrackIdentity {
  const metaTitle = (f.title ?? "").trim();
  const metaArtist = (f.artist ?? "").trim();
  if (metaTitle || metaArtist) return { title: metaTitle || cleanBase(f.name), artist: metaArtist };
  const base = cleanBase(f.name);
  const m = base.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (m) return { artist: m[1]!.trim(), title: m[2]!.trim() };
  return { title: base, artist: "" };
}

/** Loose comparison key for matching songs across sources. */
export function matchKey(s: string): string {
  return (s ?? "")
    .toLowerCase()
    .replace(/\((?:feat\.?|ft\.?)[^)]*\)/gi, " ")
    .replace(/\[(?:feat\.?|ft\.?)[^\]]*\]/gi, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export const identityKey = (id: TrackIdentity) => `${matchKey(id.artist)}::${matchKey(id.title)}`;

type FileLike = { name: string; folder?: string | null };

/** The `.lrc` sidecar for a track: same folder, same base name (or "Artist - Title.lrc"). */
export function lrcSidecarFor<T extends FileLike>(files: readonly T[], audio: T, id: TrackIdentity): T | null {
  const folder = cleanFolder(audio.folder ?? "");
  const audioBase = matchKey(stripExt(audio.name));
  const namedBase = matchKey(`${id.artist} - ${id.title}`);
  for (const f of files) {
    if (!/\.lrc$/i.test(f.name)) continue;
    if (cleanFolder(f.folder ?? "") !== folder) continue;
    const base = matchKey(stripExt(f.name));
    if (base === audioBase || (id.artist && base === namedBase)) return f;
  }
  return null;
}

/* ── ID3 text frames (title / artist / embedded lyrics) ─────────────── */

function decodeTextBytes(bytes: Uint8Array, encoding: number): string {
  try {
    if (encoding === 3) return new TextDecoder("utf-8").decode(bytes).replace(/\0+$/g, "").trim();
    if (encoding === 1) {
      if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2)).replace(/\0+$/g, "").trim();
      if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2)).replace(/\0+$/g, "").trim();
      return new TextDecoder("utf-16le").decode(bytes).replace(/\0+$/g, "").trim();
    }
    if (encoding === 2) return new TextDecoder("utf-16be").decode(bytes).replace(/\0+$/g, "").trim();
    return new TextDecoder("latin1").decode(bytes).replace(/\0+$/g, "").trim();
  } catch {
    return "";
  }
}

const frameBody = (tag: Id3Tag, id: string) => tag.frames.find((f) => f.id === id)?.body ?? null;

/** TIT2 / TPE1 out of a parsed ID3v2 tag (multi-value frames: first value). */
export function id3TextFrames(tag: Id3Tag | null): { title: string; artist: string } {
  if (!tag) return { title: "", artist: "" };
  const read = (id: string) => {
    const body = frameBody(tag, id);
    if (!body || body.length < 2) return "";
    return decodeTextBytes(body.subarray(1), body[0]!).split("\0")[0]!.trim();
  };
  return { title: read("TIT2"), artist: read("TPE1") };
}

/** The USLT (unsynced lyrics) frame's text, or null when the file carries none. */
export function id3LyricsText(tag: Id3Tag | null): string | null {
  if (!tag) return null;
  const body = frameBody(tag, "USLT");
  if (!body || body.length < 5) return null;
  const enc = body[0]!;
  // body: [enc][lang ×3][descriptor, terminator][lyrics…]
  const rest = body.subarray(4);
  let textStart = -1;
  if (enc === 1 || enc === 2) {
    for (let i = 0; i + 1 < rest.length; i += 2) {
      if (rest[i] === 0 && rest[i + 1] === 0) {
        textStart = i + 2;
        break;
      }
    }
  } else {
    const idx = rest.indexOf(0);
    if (idx >= 0) textStart = idx + 1;
  }
  if (textStart < 0) return null;
  const text = decodeTextBytes(rest.subarray(textStart), enc);
  return text.length >= 4 ? text : null;
}

/* ── turning text into Genius lines ─────────────────────────────────── */

export type DriveLyricsResult = { lines: LyricLine[]; synced: boolean };

const HAS_LRC_TAG = /\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/;

/** LRC text (with [mm:ss] tags) parses synced; anything else becomes plain lines. */
export function lyricsFromText(text: string): DriveLyricsResult {
  const t = (text ?? "").trim();
  if (!t) return { lines: [], synced: false };
  if (HAS_LRC_TAG.test(t)) {
    const lines = parseLrc(t);
    return { lines, synced: lines.some((l) => l.t != null) };
  }
  return { lines: plainLyricsToLines(t), synced: false };
}

/* ── device-local cache + pasted lyrics ─────────────────────────────── */

export type DriveLyricsSource = "lrc" | "id3" | "genius" | "device";
export type DriveLyricsEntry = { lines: LyricLine[]; source: DriveLyricsSource; at: number };

export const DRIVE_LYRICS_KEY = "nexus.drive.lyrics.v1";
const MAX_ENTRIES = 60;

export function sanitizeLyricsCache(raw: unknown): Record<string, DriveLyricsEntry> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, DriveLyricsEntry> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue;
    const e = v as Record<string, unknown>;
    if (!Array.isArray(e.lines)) continue;
    const lines: LyricLine[] = [];
    for (const item of e.lines.slice(0, 200)) {
      if (!item || typeof item !== "object") continue;
      const l = item as Record<string, unknown>;
      const text = typeof l.text === "string" ? l.text.slice(0, 300) : "";
      if (!text) continue;
      const t = typeof l.t === "number" && Number.isFinite(l.t) && l.t >= 0 ? Math.round(l.t * 100) / 100 : null;
      lines.push({ t, text });
    }
    if (!lines.length) continue;
    const source = e.source === "lrc" || e.source === "id3" || e.source === "genius" || e.source === "device" ? e.source : "device";
    out[k] = { lines, source, at: typeof e.at === "number" && Number.isFinite(e.at) ? e.at : 0 };
  }
  return out;
}

export function loadLyricsCache(): Record<string, DriveLyricsEntry> {
  try {
    const raw = localStorage.getItem(DRIVE_LYRICS_KEY);
    return raw ? sanitizeLyricsCache(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

export function saveLyricsEntry(fileId: string, entry: DriveLyricsEntry | null): void {
  try {
    const map = loadLyricsCache();
    if (entry) map[fileId] = entry;
    else delete map[fileId];
    const keys = Object.keys(map).sort((a, b) => (map[b]!.at ?? 0) - (map[a]!.at ?? 0));
    const trimmed: Record<string, DriveLyricsEntry> = {};
    for (const k of keys.slice(0, MAX_ENTRIES)) trimmed[k] = map[k]!;
    localStorage.setItem(DRIVE_LYRICS_KEY, JSON.stringify(trimmed));
  } catch {
    /* private mode / quota: lyrics simply re-resolve next time */
  }
}
