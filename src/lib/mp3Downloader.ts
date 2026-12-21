/** Pure helpers for the MP3 Downloader tool (YouTube + SoundCloud). No network. */

export type DownloadSource = "youtube" | "soundcloud";
export type Mp3Quality = "original" | 128 | 192 | 320;

export const MP3_QUALITIES: { value: Mp3Quality; label: string }[] = [
  { value: "original", label: "Original file" },
  { value: 320, label: "MP3 320 kbps" },
  { value: 192, label: "MP3 192 kbps" },
  { value: 128, label: "MP3 128 kbps" },
];

export function isMp3Quality(value: unknown): value is Mp3Quality {
  return value === "original" || value === 128 || value === 192 || value === 320;
}

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const YT_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
  "www.youtube-nocookie.com",
]);

export type ParsedDownloadLink =
  | { source: "youtube"; id: string; url: string }
  | { source: "soundcloud"; url: string };

function toUrl(value: string): URL | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

/** Parse + normalize a YouTube video link (watch, shorts, live, embed, youtu.be, music). */
export function parseYouTubeLink(value: string): { id: string; url: string } | null {
  const url = toUrl(value);
  if (!url) return null;
  const host = url.hostname.toLowerCase();
  if (!YT_HOSTS.has(host)) return null;
  let id = "";
  if (host === "youtu.be") {
    id = url.pathname.split("/").filter(Boolean)[0] ?? "";
  } else if (url.pathname === "/watch") {
    id = url.searchParams.get("v") ?? "";
  } else {
    const m = url.pathname.match(/^\/(shorts|live|embed|v|clip)\/([^/?#]+)/);
    if (m) id = m[2];
  }
  if (!YT_ID.test(id)) return null;
  return { id, url: `https://www.youtube.com/watch?v=${id}` };
}

/** Parse + normalize a SoundCloud track page link. Rejects profiles, sets and stream URLs. */
export function parseSoundCloudLink(value: string): { url: string } | null {
  const url = toUrl(value);
  if (!url) return null;
  const host = url.hostname.toLowerCase();
  if (host !== "soundcloud.com" && host !== "m.soundcloud.com" && host !== "on.soundcloud.com") return null;
  if (host === "on.soundcloud.com") return { url: `https://on.soundcloud.com${url.pathname}` };
  const parts = url.pathname.split("/").filter(Boolean);
  // Track pages are /artist/track (optionally /artist/track/s-secret for private links).
  if (parts.length < 2 || parts.length > 3) return null;
  if (parts[1] === "sets" || parts[0] === "you" || parts[0] === "discover" || parts[0] === "search") return null;
  const path = parts.map((p) => encodeURIComponent(decodeURIComponent(p))).join("/");
  return { url: `https://soundcloud.com/${path}` };
}

export function parseDownloadLink(value: string): ParsedDownloadLink | null {
  const yt = parseYouTubeLink(value);
  if (yt) return { source: "youtube", ...yt };
  const sc = parseSoundCloudLink(value);
  if (sc) return { source: "soundcloud", ...sc };
  return null;
}

export function downloadLinkError(value: string, source: DownloadSource): string {
  const raw = String(value ?? "").trim();
  if (!raw) return source === "youtube" ? "Paste a YouTube link first." : "Paste a SoundCloud track link first.";
  const other = parseDownloadLink(raw);
  if (other && other.source !== source) {
    return source === "youtube"
      ? "That is a SoundCloud link — switch to the SoundCloud tab."
      : "That is a YouTube link — switch to the YouTube tab.";
  }
  return source === "youtube"
    ? "That doesn't look like a YouTube video link (youtube.com/watch, youtu.be, Shorts or music.youtube.com)."
    : "That doesn't look like a SoundCloud track link (soundcloud.com/artist/track).";
}

/** Safe file base name from a track title (+ artist), max 80 chars. */
export function downloadFileBase(title: string, artist?: string | null): string {
  const clean = (s: string) =>
    s
      .replace(/\.[a-z0-9]{2,5}$/i, "")
      .replace(/[\\/:*?"<>|]+/g, " ")
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  const t = clean(String(title ?? ""));
  const a = clean(String(artist ?? ""));
  const base = a && t && !t.toLowerCase().includes(a.toLowerCase()) ? `${a} - ${t}` : t || a;
  return (base || "Nexus download").slice(0, 80).trim() || "Nexus download";
}

export function formatDuration(ms: number | null | undefined): string | null {
  if (ms == null || !Number.isFinite(ms) || ms <= 0) return null;
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(s).padStart(2, "0")}`;
}

export type DownloadHistoryItem = {
  source: DownloadSource;
  title: string;
  artist: string | null;
  url: string;
  quality: string;
  at: number;
};

export const DOWNLOAD_HISTORY_KEY = "nexus-mp3-downloads";
export const DOWNLOAD_HISTORY_MAX = 20;

export function pushHistory(list: DownloadHistoryItem[], item: DownloadHistoryItem): DownloadHistoryItem[] {
  return [item, ...list.filter((x) => !(x.url === item.url && x.quality === item.quality))].slice(0, DOWNLOAD_HISTORY_MAX);
}

/**
 * Prepend a minimal ID3v2.3 tag (title/artist) to MP3 bytes.
 * Returns the original bytes untouched if they already carry an ID3 tag.
 */
export function withId3Tags(bytes: Uint8Array, title: string, artist?: string | null): Uint8Array {
  if (bytes.length >= 3 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) return bytes;
  const frame = (id: string, text: string) => {
    const body = new TextEncoder().encode(text.slice(0, 200));
    const out = new Uint8Array(10 + 1 + body.length);
    out.set(new TextEncoder().encode(id), 0);
    const size = 1 + body.length;
    out[4] = (size >>> 24) & 0xff;
    out[5] = (size >>> 16) & 0xff;
    out[6] = (size >>> 8) & 0xff;
    out[7] = size & 0xff;
    out[10] = 0x03; // UTF-8
    out.set(body, 11);
    return out;
  };
  const frames = [frame("TIT2", title || "Untitled")];
  if (artist) frames.push(frame("TPE1", artist));
  const tagSize = frames.reduce((n, f) => n + f.length, 0);
  const header = new Uint8Array(10);
  header.set([0x49, 0x44, 0x33, 0x03, 0x00, 0x00], 0); // "ID3" v2.3
  header[6] = (tagSize >>> 21) & 0x7f;
  header[7] = (tagSize >>> 14) & 0x7f;
  header[8] = (tagSize >>> 7) & 0x7f;
  header[9] = tagSize & 0x7f;
  const out = new Uint8Array(10 + tagSize + bytes.length);
  out.set(header, 0);
  let at = 10;
  for (const f of frames) {
    out.set(f, at);
    at += f.length;
  }
  out.set(bytes, at);
  return out;
}
