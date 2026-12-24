"use client";

/**
 * Drive ×50 (v1.72.0) — the pure logic + device-local stores behind the
 * third Drive mega batch: folder styling, custom organize rules, project
 * templates, smart collections, pattern/ID3 rename, version history
 * bookkeeping, zip listing, storage timeline, Drive Wrapped, pins,
 * share analytics and small media parsers (PDF pages, image headers,
 * EXIF basics, CSV, WAV encode, waveform peaks).
 *
 * Everything here is client-side over data Drive already has. Folder
 * styles, rules and pins are device-local (labelled as such in the UI) —
 * the vault schema has no per-folder metadata row, and inventing one is
 * not on the table without a migration.
 */

import { cleanFolder, joinPath, playableKind } from "./driveFolders.ts";
import { parseId3v2, intToSyncsafe } from "./mp3Cover.ts";
import type { VaultFile, VaultShare } from "./protect.ts";

// ---------------------------------------------------------------- folder styles
export type FolderStyle = { coverFileId?: string; color?: string; icon?: string };

export const FOLDER_COLORS: { id: string; label: string; from: string; to: string }[] = [
  { id: "violet", label: "Violet", from: "#7c5cff", to: "#241447" },
  { id: "cyan", label: "Cyan", from: "#22d3ee", to: "#0b2b3a" },
  { id: "pink", label: "Pink", from: "#f472b6", to: "#3a0f2a" },
  { id: "amber", label: "Amber", from: "#fbbf24", to: "#3a2708" },
  { id: "green", label: "Green", from: "#34d399", to: "#0a2e22" },
  { id: "red", label: "Red", from: "#f87171", to: "#380f0f" },
  { id: "slate", label: "Slate", from: "#94a3b8", to: "#141a24" },
];

export const FOLDER_ICONS: { id: string; label: string }[] = [
  { id: "folder", label: "Folder" },
  { id: "music", label: "Music" },
  { id: "image", label: "Photos" },
  { id: "video", label: "Video" },
  { id: "doc", label: "Docs" },
  { id: "star", label: "Star" },
  { id: "briefcase", label: "Work" },
  { id: "archive", label: "Archive" },
];

export const FOLDER_STYLES_KEY = "nexus.drive.folderStyles.v1";

export function parseFolderStyles(raw: unknown): Record<string, FolderStyle> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, FolderStyle> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue;
    const s = v as Record<string, unknown>;
    const style: FolderStyle = {};
    if (typeof s.coverFileId === "string" && s.coverFileId) style.coverFileId = s.coverFileId;
    if (typeof s.color === "string" && FOLDER_COLORS.some((c) => c.id === s.color)) style.color = s.color;
    if (typeof s.icon === "string" && FOLDER_ICONS.some((i) => i.id === s.icon)) style.icon = s.icon;
    if (Object.keys(style).length) out[cleanFolder(k)] = style;
  }
  return out;
}

export function loadFolderStyles(): Record<string, FolderStyle> {
  try {
    return parseFolderStyles(JSON.parse(localStorage.getItem(FOLDER_STYLES_KEY) ?? "null"));
  } catch {
    return {};
  }
}

export function saveFolderStyle(path: string, style: FolderStyle | null) {
  const all = loadFolderStyles();
  const key = cleanFolder(path);
  if (style && Object.keys(style).length) all[key] = style;
  else delete all[key];
  try {
    localStorage.setItem(FOLDER_STYLES_KEY, JSON.stringify(all));
  } catch {
    /* ignore */
  }
}

export const folderGradient = (style?: FolderStyle | null): string => {
  const c = FOLDER_COLORS.find((x) => x.id === style?.color) ?? FOLDER_COLORS[0]!;
  return `linear-gradient(135deg, ${c.from}73, ${c.to}b3 55%, #000)`;
};

// ---------------------------------------------------------------- organize rules
export type OrganizeRule = { id: string; kind: "ext" | "keyword"; value: string; folder: string; enabled: boolean };

export const ORGANIZE_RULES_KEY = "nexus.drive.organizeRules.v1";

export function parseOrganizeRules(raw: unknown): OrganizeRule[] {
  if (!Array.isArray(raw)) return [];
  const out: OrganizeRule[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    if (typeof o.value !== "string" || typeof o.folder !== "string" || !o.folder) continue;
    out.push({
      id: typeof o.id === "string" && o.id ? o.id : `rule-${out.length}`,
      kind: o.kind === "keyword" ? "keyword" : "ext",
      value: o.value.trim().toLowerCase().replace(/^\./, ""),
      folder: cleanFolder(o.folder),
      enabled: o.enabled !== false,
    });
  }
  return out.filter((r) => r.value && r.folder);
}

export function loadOrganizeRules(): OrganizeRule[] {
  try {
    return parseOrganizeRules(JSON.parse(localStorage.getItem(ORGANIZE_RULES_KEY) ?? "null"));
  } catch {
    return [];
  }
}

export function saveOrganizeRules(rules: OrganizeRule[]) {
  try {
    localStorage.setItem(ORGANIZE_RULES_KEY, JSON.stringify(rules));
  } catch {
    /* ignore */
  }
}

/** First matching enabled rule wins; null when nothing matches. */
export function organizeFolderFor(name: string, rules: readonly OrganizeRule[]): string | null {
  const lower = name.toLowerCase();
  const ext = lower.includes(".") ? lower.slice(lower.lastIndexOf(".") + 1) : "";
  for (const r of rules) {
    if (!r.enabled) continue;
    if (r.kind === "ext" && ext && ext === r.value) return r.folder;
    if (r.kind === "keyword" && r.value && lower.includes(r.value)) return r.folder;
  }
  return null;
}

// ---------------------------------------------------------------- templates
export type FolderTemplate = { id: string; label: string; blurb: string; folders: string[] };

export const FOLDER_TEMPLATES: FolderTemplate[] = [
  { id: "music", label: "Music project", blurb: "Stems, masters, artwork and exports", folders: ["Stems", "Masters", "Artwork", "Exports", "Demos"] },
  { id: "photos", label: "Photo set", blurb: "Originals, selects and finals", folders: ["Originals", "Selects", "Edited", "Finals"] },
  { id: "docs", label: "Docs pack", blurb: "Contracts, invoices and notes", folders: ["Contracts", "Invoices", "Notes", "Archive"] },
  { id: "video", label: "Video project", blurb: "Footage, edits and exports", folders: ["Footage", "Edits", "Exports", "Thumbnails"] },
];

export const templatePaths = (base: string, t: FolderTemplate): string[] => t.folders.map((f) => joinPath(base, f));

// ---------------------------------------------------------------- smart collections
export type SmartId = "week" | "big" | "audio-projects" | "unsorted";

export const SMART_COLLECTIONS: { id: SmartId; label: string }[] = [
  { id: "week", label: "Added this week" },
  { id: "big", label: "Big files · 500 MB+" },
  { id: "audio-projects", label: "Audio projects" },
  { id: "unsorted", label: "Unsorted (root)" },
];

export const BIG_FILE_BYTES = 500 * 1024 * 1024;

export function smartCollectionFiles<T extends { folder: string; bytes: number; created_at: string; name: string; mime?: string | null }>(files: readonly T[], id: SmartId, now = Date.now()): T[] {
  switch (id) {
    case "week":
      return files.filter((f) => now - +new Date(f.created_at) <= 7 * 86400_000);
    case "big":
      return files.filter((f) => f.bytes >= BIG_FILE_BYTES);
    case "audio-projects":
      return files.filter((f) => playableKind(f.name, f.mime) === "audio" && cleanFolder(f.folder) !== "");
    case "unsorted":
      return files.filter((f) => cleanFolder(f.folder) === "");
  }
}

// ---------------------------------------------------------------- rename
export type RenamePattern = { prefix: string; suffix: string; find: string; replace: string; seq: boolean; seqStart: number; pad: number };

export const NO_RENAME: RenamePattern = { prefix: "", suffix: "", find: "", replace: "", seq: false, seqStart: 1, pad: 2 };

const splitExt = (name: string): [string, string] => {
  const i = name.lastIndexOf(".");
  return i > 0 ? [name.slice(0, i), name.slice(i)] : [name, ""];
};

/** Apply a rename pattern to one file name. Extension is always preserved. */
export function applyRenamePattern(name: string, p: RenamePattern, index: number): string {
  let [base, ext] = splitExt(name);
  if (p.find) base = base.split(p.find).join(p.replace);
  base = base.trim().replace(/\s+/g, " ");
  let out = `${p.prefix}${base}${p.suffix}`;
  if (p.seq) out += ` ${String(p.seqStart + index).padStart(Math.max(1, p.pad), "0")}`;
  out = out.trim().slice(0, 200);
  return (out || "file") + ext;
}

/** "Artist - Title" from ID3-ish tags, cleaned for a file name. */
export function renameFromTags(tags: { artist?: string | null; title?: string | null }, fallbackName: string): string {
  const [, ext] = splitExt(fallbackName);
  const clean = (s: string) => s.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
  const artist = clean(tags.artist ?? "");
  const title = clean(tags.title ?? "");
  if (artist && title) return `${artist} - ${title}${ext}`;
  if (title) return `${title}${ext}`;
  return fallbackName;
}

// ---------------------------------------------------------------- versions
/** Hidden folder holding archived versions of one file: .versions/<fileId>. */
export const VERSIONS_ROOT = ".versions";
export const versionFolderFor = (fileId: string) => `${VERSIONS_ROOT}/${fileId}`;
export const MAX_VERSIONS_KEPT = 3;

export const isVersionFile = (f: { folder: string }) => cleanFolder(f.folder).startsWith(VERSIONS_ROOT);

export function versionsOf<T extends { folder: string; created_at: string }>(files: readonly T[], fileId: string): T[] {
  const dir = versionFolderFor(fileId);
  return files.filter((f) => cleanFolder(f.folder) === dir).sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));
}

/** Oldest versions beyond the keep count — the ones a new archive should drop. */
export function versionsToPrune<T>(versionsNewestFirst: readonly T[], keep = MAX_VERSIONS_KEPT): T[] {
  return versionsNewestFirst.slice(Math.max(0, keep - 1));
}

// ---------------------------------------------------------------- zip listing
export type ZipEntry = { name: string; size: number; compressedSize: number; method: number };

/** Parse a zip's central directory (no decompression) — names + sizes only. */
export function parseZipEntries(bytes: Uint8Array): ZipEntry[] {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // End Of Central Directory record: scan backwards for 0x06054b50.
  let eocd = -1;
  const min = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= min; i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return [];
  const count = dv.getUint16(eocd + 10, true);
  let off = dv.getUint32(eocd + 16, true);
  const out: ZipEntry[] = [];
  const dec = new TextDecoder();
  for (let n = 0; n < count && off + 46 <= bytes.length; n++) {
    if (dv.getUint32(off, true) !== 0x02014b50) break;
    const method = dv.getUint16(off + 10, true);
    const compressedSize = dv.getUint32(off + 20, true);
    const size = dv.getUint32(off + 24, true);
    const nameLen = dv.getUint16(off + 28, true);
    const extraLen = dv.getUint16(off + 30, true);
    const commentLen = dv.getUint16(off + 32, true);
    const name = dec.decode(bytes.subarray(off + 46, off + 46 + nameLen));
    out.push({ name, size, compressedSize, method });
    off += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

// ---------------------------------------------------------------- storage timeline
export type UsageSnap = { day: string; used: number; files: number };

export const USAGE_SNAPS_KEY = "nexus.drive.usageSnaps.v1";
const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);

export function parseUsageSnaps(raw: unknown): UsageSnap[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((s): s is UsageSnap => !!s && typeof s === "object" && typeof (s as UsageSnap).day === "string" && typeof (s as UsageSnap).used === "number")
    .sort((a, b) => a.day.localeCompare(b.day))
    .slice(-60);
}

/** One snapshot per day; re-recording the same day replaces it. */
export function pushUsageSnap(snaps: readonly UsageSnap[], used: number, files: number, now = Date.now()): UsageSnap[] {
  const day = dayKey(now);
  const next = snaps.filter((s) => s.day !== day);
  next.push({ day, used, files });
  return next.sort((a, b) => a.day.localeCompare(b.day)).slice(-60);
}

export function loadUsageSnaps(): UsageSnap[] {
  try {
    return parseUsageSnaps(JSON.parse(localStorage.getItem(USAGE_SNAPS_KEY) ?? "null"));
  } catch {
    return [];
  }
}

export function recordUsageSnap(used: number, files: number) {
  try {
    localStorage.setItem(USAGE_SNAPS_KEY, JSON.stringify(pushUsageSnap(loadUsageSnaps(), used, files)));
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------- wrapped
export type DriveWrapped = { year: number; addedThisYear: number; totalBytes: number; totalFiles: number; topArtists: { name: string; count: number }[]; mostShared: { name: string; downloads: number } | null; audioCount: number };

export function driveWrapped(files: readonly VaultFile[], shares: readonly VaultShare[], now = Date.now()): DriveWrapped {
  const year = new Date(now).getFullYear();
  const mine = files.filter((f) => !isVersionFile(f) && !cleanFolder(f.folder).startsWith("."));
  const addedThisYear = mine.filter((f) => new Date(f.created_at).getFullYear() === year).length;
  const artists = new Map<string, number>();
  for (const f of mine) {
    if (playableKind(f.name, f.mime) !== "audio") continue;
    const a = (f.artist ?? "").trim();
    if (a) artists.set(a, (artists.get(a) ?? 0) + 1);
  }
  const byId = new Map(mine.map((f) => [f.id, f]));
  let mostShared: DriveWrapped["mostShared"] = null;
  for (const s of shares) {
    const f = byId.get(s.file_id);
    if (f && (!mostShared || s.downloads > mostShared.downloads) && s.downloads > 0) mostShared = { name: f.title || f.name, downloads: s.downloads };
  }
  return {
    year,
    addedThisYear,
    totalBytes: mine.reduce((n, f) => n + f.bytes, 0),
    totalFiles: mine.length,
    topArtists: [...artists.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 3),
    mostShared,
    audioCount: mine.filter((f) => playableKind(f.name, f.mime) === "audio").length,
  };
}

// ---------------------------------------------------------------- share analytics
export type ShareTotals = { links: number; active: number; views: number; downloads: number; lastAccess: string | null };

export function shareTotals(shares: readonly VaultShare[], now = Date.now()): ShareTotals {
  let views = 0;
  let downloads = 0;
  let active = 0;
  let last: string | null = null;
  for (const s of shares) {
    views += s.views ?? 0;
    downloads += s.downloads ?? 0;
    if (!s.revoked && !(s.expires_at && +new Date(s.expires_at) < now) && !(s.max_downloads != null && s.downloads >= s.max_downloads)) active++;
    if (s.last_at && (!last || s.last_at > last)) last = s.last_at;
  }
  return { links: shares.length, active, views, downloads, lastAccess: last };
}

// ---------------------------------------------------------------- pins
export const PINS_KEY = "nexus.drive.pins.v1";
export const MAX_PINS = 6;

export function parsePins(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((x): x is string => typeof x === "string" && !!x))].slice(0, MAX_PINS);
}

export function loadPins(): string[] {
  try {
    return parsePins(JSON.parse(localStorage.getItem(PINS_KEY) ?? "null"));
  } catch {
    return [];
  }
}

export function savePins(pins: string[]) {
  try {
    localStorage.setItem(PINS_KEY, JSON.stringify(parsePins(pins)));
  } catch {
    /* ignore */
  }
}

export function togglePin(pins: readonly string[], id: string): string[] {
  if (pins.includes(id)) return pins.filter((p) => p !== id);
  return [...pins.slice(-(MAX_PINS - 1)), id];
}

// ---------------------------------------------------------------- continue listening
// The Drive player (1.69.0) already keeps per-file resume positions in
// localStorage "nexus.drive.pos.v1" as { [fileId]: seconds }. The Home
// shelf reads that same store — no second format is introduced.

/** Files with a meaningful resume point, paired with their progress %. */
export function resumeShelf<T extends { id: string; duration_ms?: number | null }>(files: readonly T[], positions: Record<string, number>): { f: T; pct: number }[] {
  const byId = new Map(files.map((f) => [f.id, f]));
  const out: { f: T; pct: number }[] = [];
  for (const [id, pos] of Object.entries(positions)) {
    const f = byId.get(id);
    const dur = (f?.duration_ms ?? 0) / 1000;
    if (!f || !(pos > 5) || !(dur > 0) || pos >= dur - 10) continue;
    out.push({ f, pct: Math.round((pos / dur) * 100) });
  }
  return out.slice(0, 10);
}

// ---------------------------------------------------------------- media helpers (pure)
/** Downsample absolute channel peaks into n buckets for a waveform seekbar. */
export function downsamplePeaks(channel: ArrayLike<number>, buckets: number): number[] {
  const out = new Array<number>(Math.max(1, buckets)).fill(0);
  if (!channel.length || buckets < 1) return out;
  const per = channel.length / buckets;
  for (let b = 0; b < buckets; b++) {
    const start = Math.floor(b * per);
    const end = Math.min(channel.length, Math.floor((b + 1) * per));
    let peak = 0;
    for (let i = start; i < end; i++) {
      const v = Math.abs(channel[i] ?? 0);
      if (v > peak) peak = v;
    }
    out[b] = Math.round(peak * 1000) / 1000;
  }
  return out;
}

/** Encode PCM channels as a 16-bit WAV file body. */
export function encodeWav(channels: Float32Array[], sampleRate: number): Uint8Array {
  const nCh = Math.max(1, channels.length);
  const frames = channels[0]?.length ?? 0;
  const bytes = 44 + frames * nCh * 2;
  const buf = new ArrayBuffer(bytes);
  const dv = new DataView(buf);
  const wstr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i));
  };
  wstr(0, "RIFF");
  dv.setUint32(4, bytes - 8, true);
  wstr(8, "WAVEfmt ");
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, nCh, true);
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * nCh * 2, true);
  dv.setUint16(32, nCh * 2, true);
  dv.setUint16(34, 16, true);
  wstr(36, "data");
  dv.setUint32(40, frames * nCh * 2, true);
  let off = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < nCh; c++) {
      const v = Math.max(-1, Math.min(1, channels[c]?.[i] ?? 0));
      dv.setInt16(off, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      off += 2;
    }
  }
  return new Uint8Array(buf);
}

/** Best-effort PDF page count from raw bytes (counts page objects). */
export function countPdfPages(bytes: Uint8Array): number | null {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, Math.min(bytes.length, 4_000_000)));
  if (!head.startsWith("%PDF")) return null;
  const matches = head.match(/\/Type\s*\/Page[^s]/g);
  if (matches) return matches.length;
  const count = head.match(/\/Count\s+(\d+)/);
  return count ? Number(count[1]) : null;
}

/** Image pixel dimensions from file headers (PNG/JPEG/GIF/WebP). */
export function imageSizeFromBytes(bytes: Uint8Array): { w: number; h: number } | null {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 24 && dv.getUint32(0) === 0x89504e47) return { w: dv.getUint32(16), h: dv.getUint32(20) }; // PNG IHDR
  if (bytes.length >= 10 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return { w: dv.getUint16(6, true), h: dv.getUint16(8, true) }; // GIF
  if (bytes.length >= 30 && dv.getUint32(0) === 0x52494646 && dv.getUint32(8) === 0x57454250) {
    // WebP: VP8X carries canvas size-1 as 24-bit LE at 24..29
    if (bytes.length >= 30 && String.fromCharCode(...bytes.subarray(12, 16)) === "VP8X") {
      const w = 1 + (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16));
      const h = 1 + (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16));
      return { w, h };
    }
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    // JPEG: walk segments to a SOF marker
    let off = 2;
    while (off + 9 < bytes.length) {
      if (bytes[off] !== 0xff) return null;
      const marker = bytes[off + 1]!;
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { h: dv.getUint16(off + 5), w: dv.getUint16(off + 7) };
      }
      const len = dv.getUint16(off + 2);
      if (len < 2) return null;
      off += 2 + len;
    }
  }
  return null;
}

/** Minimal JPEG EXIF basics: camera make/model + date, when present. */
export function jpegExifBasics(bytes: Uint8Array): { make?: string; model?: string; date?: string } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let off = 2;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  while (off + 4 < bytes.length) {
    if (bytes[off] !== 0xff) return null;
    const marker = bytes[off + 1]!;
    const len = dv.getUint16(off + 2);
    if (marker === 0xe1 && len > 6 && String.fromCharCode(...bytes.subarray(off + 4, off + 10)) === "Exif\0\0") {
      const tiff = off + 10;
      const le = String.fromCharCode(bytes[tiff]!, bytes[tiff + 1]!) === "II";
      const u16 = (o: number) => dv.getUint16(tiff + o, le);
      const u32 = (o: number) => dv.getUint32(tiff + o, le);
      const ifd0 = u32(4);
      const out: { make?: string; model?: string; date?: string } = {};
      const entries = u16(ifd0);
      for (let i = 0; i < Math.min(entries, 64); i++) {
        const e = tiff + ifd0 + 2 + i * 12; // absolute entry offset
        const tag = u16(ifd0 + 2 + i * 12);
        if (tag === 0x010f) out.make = readAsciiAbs(bytes, dv, tiff, le, e) ?? undefined;
        if (tag === 0x0110) out.model = readAsciiAbs(bytes, dv, tiff, le, e) ?? undefined;
        if (tag === 0x0132) out.date = readAsciiAbs(bytes, dv, tiff, le, e) ?? undefined;
      }
      return Object.keys(out).length ? out : null;
    }
    if (len < 2) return null;
    off += 2 + len;
  }
  return null;
}

function readAsciiAbs(bytes: Uint8Array, dv: DataView, tiff: number, le: boolean, entryAbs: number): string | null {
  const rel = entryAbs - tiff;
  const type = dv.getUint16(tiff + rel + 2, le);
  const count = dv.getUint32(tiff + rel + 4, le);
  if (type !== 2 || count === 0 || count > 512) return null;
  const start = count <= 4 ? entryAbs + 8 : tiff + dv.getUint32(tiff + rel + 8, le);
  if (start + count > bytes.length) return null;
  const s = new TextDecoder().decode(bytes.subarray(start, start + count)).replace(/\0+$/, "");
  return s || null;
}

/** Tiny CSV parser (quotes + commas + CRLF) → rows of cells. */
export function parseCsv(text: string, maxRows = 200): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/\r\n/g, "\n");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      cell = "";
      rows.push(row);
      row = [];
      if (rows.length >= maxRows) return rows;
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

// ---------------------------------------------------------------- ID3 text writer
/**
 * Replace the TIT2/TPE1/TALB/TYER text frames of an MP3, preserving every
 * other frame (cover art, lyrics, …). Returns the input untouched when the
 * existing tag can't be parsed safely. Text is written as UTF-8 (encoding
 * 3), which this app's own reader and modern players decode.
 */
export function replaceId3Text(mp3: Uint8Array, fields: { title?: string; artist?: string; album?: string; year?: string }): Uint8Array {
  let tag: ReturnType<typeof parseId3v2> = null;
  try {
    tag = parseId3v2(mp3);
  } catch {
    return mp3;
  }
  const version: 3 | 4 = tag?.version ?? 4;
  const drop = new Set(["TIT2", "TPE1", "TALB", "TYER", "TDRC"]);
  const frames: { id: string; body: Uint8Array }[] = (tag?.frames ?? []).filter((f) => !drop.has(f.id));
  const enc = new TextEncoder();
  const textFrame = (id: string, value?: string) => {
    const v = (value ?? "").trim();
    if (!v) return;
    const body = new Uint8Array(1 + enc.encode(v).length);
    body[0] = 3;
    body.set(enc.encode(v), 1);
    frames.push({ id, body });
  };
  textFrame("TIT2", fields.title);
  textFrame("TPE1", fields.artist);
  textFrame("TALB", fields.album);
  textFrame(version === 4 ? "TDRC" : "TYER", fields.year);
  let bodyLen = 0;
  for (const f of frames) bodyLen += 10 + f.body.length;
  const out = new Uint8Array(10 + bodyLen + (mp3.length - (tag?.totalSize ?? 0)));
  out.set(enc.encode("ID3"), 0);
  out[3] = version;
  out[4] = 0;
  out[5] = 0;
  out.set(intToSyncsafe(bodyLen), 6);
  let p = 10;
  for (const f of frames) {
    out.set(enc.encode(f.id), p);
    if (version === 4) out.set(intToSyncsafe(f.body.length), p + 4);
    else {
      const n = f.body.length;
      out.set([(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff], p + 4);
    }
    out.set(f.body, p + 10);
    p += 10 + f.body.length;
  }
  out.set(mp3.subarray(tag?.totalSize ?? 0), p);
  return out;
}

// ---------------------------------------------------------------- admin helpers
/** Users at or over a threshold (GB) — drives the admin storage alert banner. */
export function usersOverThreshold<T extends { used_bytes: number }>(users: readonly T[], thresholdGb: number): T[] {
  if (!thresholdGb || thresholdGb <= 0) return [];
  return users.filter((u) => u.used_bytes >= thresholdGb * 1073741824);
}

/** Device ids present now that weren't in the previously seen set. */
export function newDeviceIds(known: readonly string[], current: readonly string[]): string[] {
  const k = new Set(known);
  return current.filter((id) => id && !k.has(id));
}

/** Month key for the once-a-month vault backup reminder. */
export const monthKey = (t = Date.now()) => new Date(t).toISOString().slice(0, 7);
