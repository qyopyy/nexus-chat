// Drive round 2 (1.69.0) — pure helpers for the new Drive surfaces:
// global search filters, duplicate finder, sorting, the activity feed,
// playlist order, trash maths and the small security checks (executable
// downloads, mime/extension mismatch). Everything here is pure and tested;
// the components own the I/O.

import { cleanFolder, playableKind, type Playable } from "./driveFolders.ts";

// ------------------------------------------------------------------ search
export type SizeBucket = "any" | "small" | "medium" | "large" | "huge";
export type DateBucket = "any" | "today" | "week" | "month" | "year";
export type KindFilter = "any" | Playable;

export const SIZE_BUCKETS: { id: SizeBucket; label: string }[] = [
  { id: "any", label: "Any size" },
  { id: "small", label: "Under 1 MB" },
  { id: "medium", label: "1–25 MB" },
  { id: "large", label: "25–200 MB" },
  { id: "huge", label: "Over 200 MB" },
];
export const DATE_BUCKETS: { id: DateBucket; label: string }[] = [
  { id: "any", label: "Any time" },
  { id: "today", label: "Today" },
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
  { id: "year", label: "This year" },
];

export function sizeBucketOf(bytes: number): Exclude<SizeBucket, "any"> {
  if (bytes < 1_048_576) return "small";
  if (bytes < 26_214_400) return "medium";
  if (bytes < 209_715_200) return "large";
  return "huge";
}

const DAY = 86_400_000;
export function dateBucketMatches(at: number, bucket: DateBucket, now: number): boolean {
  if (bucket === "any") return true;
  const age = now - at;
  if (bucket === "today") return age < DAY && new Date(at).toDateString() === new Date(now).toDateString();
  if (bucket === "week") return age < 7 * DAY;
  if (bucket === "month") return age < 30 * DAY;
  return age < 365 * DAY;
}

export type SearchFilters = { kind: KindFilter; size: SizeBucket; date: DateBucket };
export const NO_FILTERS: SearchFilters = { kind: "any", size: "any", date: "any" };
export const filtersActive = (f: SearchFilters) => f.kind !== "any" || f.size !== "any" || f.date !== "any";

type Searchable = { name: string; title?: string | null; folder: string; mime?: string | null; bytes: number; created_at: string };

/** Global Drive search: text match over name/title/folder, then the facet filters. */
export function searchDriveFiles<T extends Searchable>(files: readonly T[], q: string, filters: SearchFilters, now = Date.now()): T[] {
  const s = q.trim().toLowerCase();
  return files.filter((f) => {
    if (s && !`${f.name} ${f.title ?? ""} ${f.folder}`.toLowerCase().includes(s)) return false;
    if (filters.kind !== "any" && playableKind(f.name, f.mime) !== filters.kind) return false;
    if (filters.size !== "any" && sizeBucketOf(f.bytes) !== filters.size) return false;
    if (filters.date !== "any" && !dateBucketMatches(+new Date(f.created_at), filters.date, now)) return false;
    return true;
  });
}

/** Group search results by their folder, folders ordered by best (first) hit. */
export function groupByFolder<T extends { folder: string }>(files: readonly T[]): { folder: string; files: T[] }[] {
  const map = new Map<string, T[]>();
  for (const f of files) {
    const key = cleanFolder(f.folder || "");
    const arr = map.get(key);
    if (arr) arr.push(f);
    else map.set(key, [f]);
  }
  return [...map.entries()].map(([folder, fs]) => ({ folder, files: fs }));
}

// ------------------------------------------------------------------ recent searches
export const MAX_RECENT_SEARCHES = 8;

export function parseRecentSearches(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()).slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

export function pushRecentSearch(list: readonly string[], q: string): string[] {
  const t = q.trim();
  if (t.length < 2) return [...list];
  return [t, ...list.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, MAX_RECENT_SEARCHES);
}

// ------------------------------------------------------------------ sorting
export type DriveSortKey = "new" | "old" | "name" | "nameDesc" | "size" | "sizeAsc" | "type";
export const DRIVE_SORTS: { id: DriveSortKey; label: string }[] = [
  { id: "new", label: "Newest first" },
  { id: "old", label: "Oldest first" },
  { id: "name", label: "Name A–Z" },
  { id: "nameDesc", label: "Name Z–A" },
  { id: "size", label: "Largest first" },
  { id: "sizeAsc", label: "Smallest first" },
  { id: "type", label: "Type, then name" },
];

type Sortable = { name: string; title?: string | null; mime?: string | null; bytes: number; created_at: string };
const byName = (a: Sortable, b: Sortable) => (a.title || a.name).localeCompare(b.title || b.name, undefined, { numeric: true });

export function sortDriveFiles<T extends Sortable>(files: readonly T[], sort: DriveSortKey): T[] {
  const out = [...files];
  switch (sort) {
    case "new": return out.sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));
    case "old": return out.sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at));
    case "name": return out.sort(byName);
    case "nameDesc": return out.sort((a, b) => byName(b, a));
    case "size": return out.sort((a, b) => b.bytes - a.bytes || byName(a, b));
    case "sizeAsc": return out.sort((a, b) => a.bytes - b.bytes || byName(a, b));
    case "type": return out.sort((a, b) => playableKind(a.name, a.mime).localeCompare(playableKind(b.name, b.mime)) || byName(a, b));
  }
}

// ------------------------------------------------------------------ duplicates
export type DupGroup<T> = { key: string; name: string; bytes: number; files: T[]; wasted: number };

/** Same name + same size = very likely the same file twice. Grouped across folders too (folder shown per file). */
export function duplicateGroups<T extends { id: string; name: string; bytes: number; created_at: string }>(files: readonly T[]): DupGroup<T>[] {
  const map = new Map<string, T[]>();
  for (const f of files) {
    const key = `${f.name.trim().toLowerCase()}::${f.bytes}`;
    const arr = map.get(key);
    if (arr) arr.push(f);
    else map.set(key, [f]);
  }
  const groups: DupGroup<T>[] = [];
  for (const [key, fs] of map) {
    if (fs.length < 2 || fs[0]!.bytes === 0) continue;
    const sorted = [...fs].sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at));
    groups.push({ key, name: sorted[0]!.name, bytes: sorted[0]!.bytes, files: sorted, wasted: sorted[0]!.bytes * (sorted.length - 1) });
  }
  return groups.sort((a, b) => b.wasted - a.wasted);
}

// ------------------------------------------------------------------ trash
export const TRASH_RETENTION_DAYS = 30;

/** Whole days left before a trashed file is permanently purged. Negative = overdue. */
export function trashDaysLeft(deletedAt: string | number, now = Date.now(), retentionDays = TRASH_RETENTION_DAYS): number {
  const gone = +new Date(deletedAt);
  if (!Number.isFinite(gone)) return retentionDays;
  return Math.ceil((gone + retentionDays * DAY - now) / DAY);
}

// ------------------------------------------------------------------ security checks
const EXECUTABLE_EXT = new Set([
  "exe", "msi", "bat", "cmd", "com", "scr", "ps1", "vbs", "js", "jse", "wsf", "wsh", "jar", "apk", "dmg", "pkg", "deb", "rpm", "run", "sh", "bash", "zsh", "app", "gadget", "hta", "lnk", "reg", "dll", "so", "dylib",
]);

export const fileExtension = (name: string): string => {
  const m = /\.([a-z0-9]{1,10})$/i.exec(name.trim());
  return m ? m[1]!.toLowerCase() : "";
};

/** Files that can run code when opened — worth one caution before downloading. */
export const isExecutableName = (name: string) => EXECUTABLE_EXT.has(fileExtension(name));

const EXT_FAMILY: Record<string, Playable | "archive" | "text"> = {};
for (const e of ["mp3", "wav", "flac", "aiff", "aif", "m4a", "ogg", "oga", "opus", "aac", "alac", "wma"]) EXT_FAMILY[e] = "audio";
for (const e of ["mp4", "m4v", "mov", "webm", "mkv", "avi", "ogv"]) EXT_FAMILY[e] = "video";
for (const e of ["png", "jpg", "jpeg", "gif", "webp", "avif", "svg", "heic", "bmp", "tif", "tiff"]) EXT_FAMILY[e] = "image";
EXT_FAMILY["pdf"] = "pdf";
for (const e of ["zip", "rar", "7z", "tar", "gz", "bz2", "xz"]) EXT_FAMILY[e] = "archive";
for (const e of ["txt", "md", "csv", "json", "log"]) EXT_FAMILY[e] = "text";

function mimeFamily(mime?: string | null): string | null {
  const m = (mime ?? "").toLowerCase();
  if (!m) return null;
  if (m.startsWith("audio/")) return "audio";
  if (m.startsWith("video/")) return "video";
  if (m.startsWith("image/")) return "image";
  if (m === "application/pdf") return "pdf";
  if (m.includes("zip") || m.includes("archive") || m.includes("compressed")) return "archive";
  if (m.startsWith("text/") || m === "application/json") return "text";
  return "other";
}

/**
 * A plain-language note when the stored mime type materially disagrees with
 * the file extension — the classic shape of a renamed or mislabelled file.
 * Returns null when they agree, when either side is unknown, or when the
 * mime is a generic binary type that makes no claim.
 */
export function mimeMismatchNote(name: string, mime?: string | null): string | null {
  const fam = EXT_FAMILY[fileExtension(name)];
  if (!fam) return null;
  const mf = mimeFamily(mime);
  if (!mf || mf === "other" || mf === fam) return null;
  return `Type mismatch: the name ends in .${fileExtension(name)} (${fam}) but the stored type is ${mime} (${mf}). Be careful opening files whose type doesn't match their name.`;
}

// ------------------------------------------------------------------ offline cap
/** Per-file cap for "Available offline" copies — browser storage is shared and evictable. */
export const OFFLINE_MAX_BYTES = 100 * 1024 * 1024;
export const offlineCapNote = (bytes: number) =>
  bytes > OFFLINE_MAX_BYTES ? `This file is over the 100 MB offline limit — very large offline copies get evicted by the browser, so Drive doesn't keep them.` : null;

// ------------------------------------------------------------------ playlists
export type RepeatMode = "off" | "all" | "one";

/**
 * Index of the next track, or -1 to stop. `order` is the play order (a
 * permutation of list indexes when shuffle is on, identity otherwise);
 * `pos` is the current position inside `order`.
 */
export function nextTrackPos(order: readonly number[], pos: number, repeat: RepeatMode, ended: boolean): number {
  if (!order.length) return -1;
  if (ended && repeat === "one") return pos;
  const next = pos + 1;
  if (next < order.length) return next;
  return repeat === "all" ? 0 : -1;
}

export function prevTrackPos(order: readonly number[], pos: number): number {
  if (!order.length) return -1;
  return pos > 0 ? pos - 1 : 0;
}

/** Fisher–Yates with an injected RNG so tests can pin the order. */
export function shuffledOrder(n: number, rand: () => number = Math.random): number[] {
  const out = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

// ------------------------------------------------------------------ activity
export type ActivityKind = "upload" | "download" | "share" | "restore" | "trash" | "offline" | "email";
export type ActivityEvent = { id: string; kind: ActivityKind; name: string; at: number; detail?: string; deviceLocal: boolean };

/** Merge the account-side events (uploads, share links) with this device's records (downloads, restores…). */
export function buildActivity(events: readonly ActivityEvent[], limit = 200): ActivityEvent[] {
  const seen = new Set<string>();
  const out: ActivityEvent[] = [];
  for (const e of [...events].sort((a, b) => b.at - a.at)) {
    if (seen.has(e.id) || !Number.isFinite(e.at)) continue;
    seen.add(e.id);
    out.push(e);
    if (out.length >= limit) break;
  }
  return out;
}

export const ACTIVITY_LABEL: Record<ActivityKind, string> = {
  upload: "Uploaded",
  download: "Downloaded",
  share: "Share link created",
  restore: "Restored from trash",
  trash: "Moved to trash",
  offline: "Kept offline",
  email: "Emailed a copy",
};
