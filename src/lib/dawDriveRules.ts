// 999 Studio and Nexus Drive (1.110.0) — the rules, with no network and no DOM
// so they are unit tested. dawDrive.ts carries them out, DawDrive.tsx shows them.
//
// Everything the studio saves goes under one folder, "999 Studio". A song's
// project file is one file there: saving the song again puts the new copy in
// its place and the earlier one in Drive's Trash, where it can be restored
// for 30 days. Exports never replace anything: a second one gets a new name.

import { LIVE_STORAGE_OBJECT_MAX, formatStorageSize } from "./storageLimit.ts";

export const DRIVE_HOME = "999 Studio";

export type DriveWhat = "project" | "backup" | "mix" | "stems" | "midi" | "picture" | "video";

/** Where each kind of file goes. */
export const DRIVE_FOLDER: Record<DriveWhat, string> = {
  project: `${DRIVE_HOME}/Projects`,
  backup: `${DRIVE_HOME}/Backups`,
  mix: `${DRIVE_HOME}/Exports`,
  stems: `${DRIVE_HOME}/Stems`,
  midi: `${DRIVE_HOME}/Exports`,
  picture: `${DRIVE_HOME}/Exports`,
  video: `${DRIVE_HOME}/Videos`,
};

/** What Drive files it under (the kinds vault_files accepts). */
export const DRIVE_KIND: Record<DriveWhat, "file" | "mix" | "stem" | "artwork" | "video"> = {
  project: "file",
  backup: "file",
  mix: "mix",
  stems: "stem",
  midi: "file",
  picture: "artwork",
  video: "video",
};

export interface DriveEntry {
  id: string;
  name: string;
  folder: string;
  bytes: number;
  mime: string | null;
  path: string;
  note: string | null;
  /** when it was put there (ms) */
  at: number;
  durationMs: number | null;
}

/** A row of vault_files → an entry this build can use. Null when it is not one. */
export function driveEntry(raw: unknown): DriveEntry | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r.id !== "string" || typeof r.name !== "string" || typeof r.path !== "string" || !r.path) return null;
  const at = Date.parse(String(r.created_at ?? ""));
  return {
    id: r.id,
    name: r.name,
    folder: typeof r.folder === "string" ? r.folder : "",
    bytes: Number(r.bytes) || 0,
    mime: typeof r.mime === "string" ? r.mime : null,
    path: r.path,
    note: typeof r.note === "string" ? r.note : null,
    at: Number.isFinite(at) ? at : 0,
    durationMs: typeof r.duration_ms === "number" ? r.duration_ms : null,
  };
}

// ---------------------------------------------------------------------------
// Which song a project file in Drive is

const NOTE = /^999 Studio song ([A-Za-z0-9_-]{1,80}), version (\d{1,16})$/;

/** The note a song's project file carries in Drive: how any device finds the copy again, whatever the song is called by then. */
export const songNote = (songId: string, version: number) => `999 Studio song ${songId}, version ${Math.max(0, Math.round(version))}`;

export function readSongNote(note: string | null | undefined): { songId: string; version: number } | null {
  const m = NOTE.exec((note ?? "").trim());
  return m ? { songId: m[1], version: Number(m[2]) } : null;
}

/** The copies of one song, newest first. */
export function copiesOf(files: readonly DriveEntry[], songId: string): DriveEntry[] {
  return files.filter((f) => readSongNote(f.note)?.songId === songId).sort((a, b) => b.at - a.at);
}

export type DriveCopyState = "none" | "current" | "changed";

/** Whether a song's copy in Drive still holds the song as it is on this device. */
export function copyState(copy: DriveEntry | null | undefined, updatedAt: number): DriveCopyState {
  if (!copy) return "none";
  const v = readSongNote(copy.note)?.version ?? 0;
  return v === updatedAt ? "current" : "changed";
}

/** The line a song's menu shows about its copy in Drive. */
export function copyLine(copy: DriveEntry | null | undefined, updatedAt: number, now: number): string {
  if (!copy) return "Not in your Nexus Drive yet.";
  const when = ago(now - copy.at);
  return copyState(copy, updatedAt) === "current" ? `In your Nexus Drive since ${when}, up to date.` : `Saved to your Nexus Drive ${when}. The song is different here now.`;
}

export function ago(ms: number): string {
  const s = Math.max(0, ms / 1000);
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 172800) return "yesterday";
  return `${Math.floor(s / 86400)} days ago`;
}

// ---------------------------------------------------------------------------
// Names

const sameFolder = (a: string, b: string) => a.replace(/^\/+|\/+$/g, "").toLowerCase() === b.replace(/^\/+|\/+$/g, "").toLowerCase();

/** `name`, or "name 2.wav", "name 3.wav"… when the folder already has one. Upper and lower case count as the same. */
export function freeDriveName(name: string, files: readonly { name: string; folder: string }[], folder: string): string {
  const have = new Set(files.filter((f) => sameFolder(f.folder, folder)).map((f) => f.name.toLowerCase()));
  if (!have.has(name.toLowerCase())) return name;
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  for (let i = 2; i < 10000; i++) {
    const next = `${base} ${i}${ext}`;
    if (!have.has(next.toLowerCase())) return next;
  }
  return `${base} ${Date.now()}${ext}`;
}

/** The storage key of a new file: the owner's folder (the bucket's rule), a folder of its own, then a plain name. */
export function drivePath(userId: string, fileId: string, name: string): string {
  const plain = name
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/_{2,}/g, "_")
    .replace(/^[._]+/, "")
    .slice(-90);
  return `${userId}/${fileId}/${plain || "file"}`;
}

// ---------------------------------------------------------------------------
// Size: one file in Drive can be 50 MB

export const DRIVE_FILE_MAX = LIVE_STORAGE_OBJECT_MAX;

/** Bytes of a WAV of this length. */
export const wavBytes = (seconds: number, bits: 16 | 24, sampleRate = 44100, channels = 2) => 44 + Math.ceil(Math.max(0, seconds) * sampleRate) * channels * (bits / 8);

export type LossyFree = "wav16" | "wav24" | "flac16" | "flac24" | "mp3";

/**
 * Before a song is rendered for Drive: will the file fit? A WAV's size is
 * known to the byte; MP3 is 320 kbit/s; FLAC depends on the music, so it is
 * only called too large when even a very well-packed one would be.
 */
export function fitsInDrive(format: LossyFree, seconds: number, max = DRIVE_FILE_MAX, rate = 44100): { fits: boolean; about: number; instead: LossyFree | null } {
  const about =
    format === "mp3" ? Math.round((seconds * 320_000) / 8) : format === "wav16" || format === "wav24" ? wavBytes(seconds, format === "wav24" ? 24 : 16, rate) : Math.round(wavBytes(seconds, format === "flac24" ? 24 : 16, rate) * 0.35);
  if (about <= max) return { fits: true, about, instead: null };
  const next: LossyFree | null = format === "wav24" ? "flac24" : format === "wav16" ? "flac16" : format === "flac24" ? "flac16" : format === "flac16" ? "mp3" : null;
  return { fits: false, about, instead: next && fitsInDrive(next, seconds, max, rate).fits ? next : format === "mp3" ? null : "mp3" };
}

/** Said when a finished file turns out too large for Drive. */
export function tooLargeText(name: string, bytes: number, what: DriveWhat, max = DRIVE_FILE_MAX): string {
  const head = `${name} is ${formatStorageSize(bytes)}, and one file in Nexus Drive can be up to ${formatStorageSize(max)}.`;
  switch (what) {
    case "project":
      return `${head} Save the project file to this device instead. Recordings brought in as MP3 or M4A take far less room than WAV ones.`;
    case "backup":
      return `${head} Save the songs to Drive one by one from their menus, or keep this backup on the device.`;
    case "stems":
      return `${head} Export a shorter range, or save the stems to this device.`;
    case "mix":
      return `${head} Pick a smaller format, or save it to this device.`;
    case "video":
      return `${head} Film a shorter part, or save it to this device.`;
    default:
      return `${head} Save it to this device instead.`;
  }
}

// ---------------------------------------------------------------------------
// Opening something from Drive

export type StudioFile = "project" | "backup" | "audio";

/** What the studio would do with a file from Drive. Null: it cannot open it. */
export function studioOpens(name: string, mime?: string | null): StudioFile | null {
  const n = name.toLowerCase();
  if (/\.999backup$/.test(n)) return "backup";
  if (/\.999studio(\.zip)?$/.test(n)) return "project";
  if (/\.(wav|mp3|m4a|aac|ogg|oga|flac|aiff?)$/.test(n)) return "audio";
  if (/^audio\//i.test(mime ?? "") && !/\.(mid|midi|m3u8?|pls)$/.test(n) && !/midi/i.test(mime ?? "")) return "audio";
  return null;
}

/** What the studio can open, newest first; `only` narrows it to sounds (adding a track). */
export function openable(files: readonly DriveEntry[], query = "", only: "all" | "audio" = "all"): { file: DriveEntry; as: StudioFile }[] {
  const q = query.trim().toLowerCase();
  const out: { file: DriveEntry; as: StudioFile }[] = [];
  for (const f of files) {
    const as = studioOpens(f.name, f.mime);
    if (!as || (only === "audio" && as !== "audio")) continue;
    if (q && !`${f.folder}/${f.name}`.toLowerCase().includes(q)) continue;
    out.push({ file: f, as });
  }
  return out.sort((a, b) => b.file.at - a.file.at);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** /daw/app?drive=<file id>: open this file from my Drive. */
export function readDriveLink(search: string): string | null {
  const v = new URLSearchParams(search).get("drive") ?? "";
  return UUID.test(v) ? v.toLowerCase() : null;
}

export const driveLink = (fileId: string) => `/daw/app?drive=${encodeURIComponent(fileId)}`;
