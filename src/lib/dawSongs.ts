// 999 Studio — the list of songs (1.109.0): the order they are shown in, and what a song's
// menu says about its project file. No storage and no DOM here; tested in dawSongs.test.mts.

export interface SongLike {
  id: string;
  name: string;
  bpm: number;
  createdAt: number;
  updatedAt: number;
}

export type SongSort = "recent" | "name" | "oldest" | "tempo";

export const SONG_SORTS: { id: SongSort; label: string }[] = [
  { id: "recent", label: "Last changed" },
  { id: "name", label: "Name A–Z" },
  { id: "oldest", label: "Oldest first" },
  { id: "tempo", label: "Tempo, slow to fast" },
];

export const parseSongSort = (raw: unknown): SongSort => (SONG_SORTS.some((s) => s.id === raw) ? (raw as SongSort) : "recent");

const byName = (a: SongLike, b: SongLike) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });

/** The songs in the chosen order. Ties fall back to the name, so the list never shuffles by itself. */
export function sortSongs<T extends SongLike>(songs: readonly T[], sort: SongSort): T[] {
  return [...songs].sort((a, b) => {
    let d = 0;
    if (sort === "recent") d = b.updatedAt - a.updatedAt;
    else if (sort === "oldest") d = a.createdAt - b.createdAt;
    else if (sort === "tempo") d = a.bpm - b.bpm;
    return d || byName(a, b);
  });
}

/** Search by name, or by tempo: "140" finds songs at 140 BPM. */
export function filterSongs<T extends SongLike>(songs: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...songs];
  const bpm = /^\d{2,3}$/.test(q) ? Number(q) : null;
  return songs.filter((p) => p.name.toLowerCase().includes(q) || (bpm != null && Math.round(p.bpm) === bpm));
}

/** When a song was last saved as a project file, and how the song stood then. */
export interface FileSaved {
  /** when the file was saved (ms) */
  at: number;
  /** the song's own "last changed" at that moment */
  updatedAt: number;
}

export type FileSavedMap = Record<string, FileSaved>;

/** Stored value → a map this build can trust. */
export function parseFileSaved(raw: unknown): FileSavedMap {
  const out: FileSavedMap = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    const r = v as Partial<FileSaved> | null;
    if (r && typeof r.at === "number" && typeof r.updatedAt === "number" && Number.isFinite(r.at) && Number.isFinite(r.updatedAt)) out[id] = { at: r.at, updatedAt: r.updatedAt };
  }
  return out;
}

/** Note that these songs were just saved to a file. Entries for songs that no longer exist are dropped. */
export function markFileSaved(map: FileSavedMap, songs: readonly SongLike[], at: number, existing?: readonly string[]): FileSavedMap {
  const keep = existing ? new Set(existing) : null;
  const out: FileSavedMap = {};
  for (const [id, v] of Object.entries(map)) if (!keep || keep.has(id)) out[id] = v;
  for (const p of songs) out[p.id] = { at, updatedAt: p.updatedAt };
  return out;
}

function ago(ms: number): string {
  const s = Math.max(0, ms / 1000);
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 172800) return "yesterday";
  return `${Math.floor(s / 86400)} days ago`;
}

export type FileState = "never" | "current" | "changed";

/** Whether a song's last project file still holds the song as it is now. */
export function fileState(song: SongLike, saved: FileSaved | undefined): FileState {
  if (!saved) return "never";
  return song.updatedAt > saved.updatedAt ? "changed" : "current";
}

/** The line a song's menu shows about its project file. */
export function fileSavedLine(song: SongLike, saved: FileSaved | undefined, now: number): string {
  const state = fileState(song, saved);
  if (state === "never" || !saved) return "Not saved as a project file yet.";
  const when = ago(now - saved.at);
  return state === "changed" ? `Saved as a file ${when}. The song has changed since.` : `Saved as a file ${when}. Nothing has changed since.`;
}

/** How big a song's project file will be: its recordings plus a little for the song itself. */
export function fileSizeLine(recordings: number, bytes: number, missing: number, fmt: (n: number) => string, account = false): string {
  const parts = [recordings === 0 ? "No recordings" : `${recordings} recording${recordings === 1 ? "" : "s"}, about ${fmt(bytes)}`];
  if (missing) parts.push(account ? `${missing} more from your account` : `${missing} not on this device`);
  return parts.join(". ") + ".";
}
