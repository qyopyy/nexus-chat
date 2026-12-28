// A song behind a Snap video (1.111.0): which files count as songs, where the clip starts, how it is said. Pure: no DOM, no
// network. What plays and records it is snapSongAudio.ts, the screen is SnapSong.tsx.

export interface SongFile {
  id: string;
  name: string;
  mime: string | null;
  folder: string;
  bytes: number;
  created_at: string;
  duration_ms?: number | null;
  title?: string | null;
  artist?: string | null;
}

const EXT = /\.(mp3|m4a|aac|wav|flac|ogg|oga|opus|aif|aiff)$/i;
/** Larger ones would fill a phone's memory once they are unpacked. */
export const SONG_MAX_BYTES = 120 * 1024 * 1024;
/** A clip can't start so late that less than this is left of the song, in seconds. */
export const SONG_LEAST = 3;

export const isSong = (f: Pick<SongFile, "mime" | "name">): boolean => (f.mime ?? "").startsWith("audio/") || EXT.test(f.name);

/** "Night drive (final).wav" is "Night drive (final)" on screen. */
export const songTitle = (f: Pick<SongFile, "name" | "title">): string => (f.title ?? "").trim() || f.name.replace(EXT, "").trim() || f.name;

/** Songs in Drive: the ones made in 999 Studio first, then the newest, and only what matches the search. */
export function songList<T extends SongFile>(files: readonly T[], query = "", max = 300): T[] {
  const q = query.trim().toLowerCase();
  const own = (f: T) => (/^999 studio\b/i.test(f.folder) ? 0 : 1);
  return files
    .filter((f) => isSong(f) && f.bytes > 0 && f.bytes <= SONG_MAX_BYTES && (!q || `${songTitle(f)} ${f.artist ?? ""} ${f.folder}`.toLowerCase().includes(q)))
    .sort((a, b) => own(a) - own(b) || b.created_at.localeCompare(a.created_at))
    .slice(0, max);
}

/** Where a clip may start in a song of this length. */
export function clampStart(start: number, length: number): number {
  const last = Math.max(0, length - SONG_LEAST);
  return Number.isFinite(start) ? Math.min(Math.max(0, start), last) : 0;
}

/** Most clips are about this long, whatever the longest one allowed is. */
const CLIP = 20;

/**
 * Where the loudest stretch of a song begins, from its waveform (pairs of low and high): most likely the hook, so the
 * clip starts there unless you move it. A song that is hardly longer than a clip starts at its beginning.
 */
export function hookStart(peaks: ArrayLike<number>, length: number, clip: number): number {
  const n = Math.floor(peaks.length / 2);
  if (n < 4 || length <= CLIP * 1.25) return 0;
  const energy = Array.from({ length: n }, (_, i) => (peaks[i * 2 + 1] - peaks[i * 2]) ** 2);
  const w = Math.max(1, Math.min(n, Math.round((Math.min(clip, CLIP) / length) * n)));
  let sum = 0;
  for (let i = 0; i < w; i++) sum += energy[i];
  let best = sum;
  let at = 0;
  for (let i = 1; i + w <= n; i++) {
    sum += energy[i + w - 1] - energy[i - 1];
    // clearly louder, not by a hair: otherwise the earlier one
    if (sum > best * 1.04) {
      best = sum;
      at = i;
    }
  }
  return clampStart((at / n) * length, length);
}

/** 65 → "1:05" */
export function clock(sec: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Seconds of the song that can be needed: the longest video, and a moment more for the recorder to stop. */
export const songSpan = (start: number, length: number, maxVideoSec: number): number => Math.max(0, Math.min(length - start, maxVideoSec + 2));
