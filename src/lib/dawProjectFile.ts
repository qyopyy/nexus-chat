// 999 Studio — the project file (.999studio), added in 1.109.0.
//
// One file that holds a whole song: the arrangement, the mix, the lyrics and
// every recording and imported sound it plays. Save it, send it, open it on
// another device, and the song is all there.
//
// The format (written down for people in docs/999studio-project-file.md):
//
//   mimetype        first entry, stored: "application/vnd.nexus.999studio+zip"
//   manifest.json   what the file is: format version, who saved it, a summary
//                   of the song, and one line per recording (id, path, type,
//                   size, checksum)
//   project.json    the song, exactly as the studio keeps it
//   audio/<id>.<ext>  each recording, byte for byte
//
// The container is a plain zip, so a project can always be taken apart with
// any archive tool if the studio is not at hand, and the fixed first entry
// gives the file a signature of its own at a known place (the way e-books
// and office documents do it).
//
// Nothing here touches the DOM, IndexedDB or the network: the caller hands
// in how to fetch and store a recording. Recordings are never read into one
// big buffer. Writing strings the file together from the blobs the device
// already holds; reading slices the picked file. A project with an hour of
// takes costs the same memory as an empty one.

import { type DawProject, contentEndStep, keyLabel, projectClipIds, sanitizeProject, serializeProject, stepsToSec, uid } from "./daw.ts";

export const PROJECT_FILE_EXT = "999studio";
export const PROJECT_FILE_MIME = "application/vnd.nexus.999studio+zip";
export const PROJECT_FILE_FORMAT = "999-studio-project";
/** The version this build writes. */
export const PROJECT_FILE_VERSION = 1;
/** The newest "minReaderVersion" this build can open. 2 is a locked song (1.111.0). */
export const PROJECT_FILE_READS = 2;

/** Upper bounds a file must stay inside to be opened. They keep a broken or hostile file from eating the device. */
export const PROJECT_FILE_LIMITS = {
  /** entries in the archive */
  entries: 4096,
  manifestBytes: 1 << 20,
  projectBytes: 48 << 20,
  /** one recording */
  audioBytes: 2 * 1024 * 1024 * 1024 - 1,
  /** one recording when it is stored compressed (it has to be unpacked in memory) */
  packedAudioBytes: 512 << 20,
  /** the zip format's own ceiling without its 64-bit extension */
  fileBytes: 0xfffffffe,
} as const;

export type ProjectFileErrorCode =
  /** not a 999 Studio project at all */
  | "not-a-project"
  /** a project, but cut short or changed since it was saved */
  | "damaged"
  /** saved by a newer studio than this one */
  | "newer"
  /** over a size limit */
  | "too-big"
  /** uses something this browser or this build cannot read */
  | "unsupported";

export class ProjectFileError extends Error {
  code: ProjectFileErrorCode;
  constructor(code: ProjectFileErrorCode, message: string) {
    super(message);
    this.name = "ProjectFileError";
    this.code = code;
  }
}

/** One recording as the manifest lists it. */
export interface ProjectFileAudio {
  /** the clip id the song's regions use */
  id: string;
  /** where it is inside the file */
  path: string;
  mime: string;
  bytes: number;
  /** CRC-32 of the bytes, unsigned */
  crc32: number;
  /** what the region that plays it is called (for people reading the manifest) */
  name?: string;
  seconds?: number;
}

export interface ProjectFileManifest {
  format: typeof PROJECT_FILE_FORMAT;
  formatVersion: number;
  /** The oldest reader that can open this file. A reader older than this must refuse it. */
  minReaderVersion: number;
  app: { name: string; version: string };
  /** milliseconds since 1970 */
  savedAt: number;
  song: { id: string; name: string; bpm: number; key: string; beatsPerBar: number; bars: number; tracks: number; seconds: number };
  audio: ProjectFileAudio[];
  /** Recordings the song uses that were not on the device when the file was saved, so they are not inside. */
  missing: string[];
}

// ---------------------------------------------------------------------------
// CRC-32, eight bytes a step (a long take is checked in a blink)

const CRC = (() => {
  const t = new Uint32Array(256 * 8);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  for (let n = 0; n < 256; n++) {
    let c = t[n];
    for (let s = 1; s < 8; s++) {
      c = t[c & 0xff] ^ (c >>> 8);
      t[s * 256 + n] = c >>> 0;
    }
  }
  return t;
})();

const CRC_START = 0xffffffff;

/** Feed more bytes into a running CRC. Start from 0xffffffff; finish with crc32Finish. */
export function crc32Update(crc: number, data: Uint8Array): number {
  const t = CRC;
  const n = data.length;
  let c = crc;
  let i = 0;
  for (const stop = n - 7; i < stop; i += 8) {
    const a = c ^ (data[i] | (data[i + 1] << 8) | (data[i + 2] << 16) | (data[i + 3] << 24));
    c = t[1792 + (a & 0xff)] ^ t[1536 + ((a >>> 8) & 0xff)] ^ t[1280 + ((a >>> 16) & 0xff)] ^ t[1024 + (a >>> 24)] ^ t[768 + data[i + 4]] ^ t[512 + data[i + 5]] ^ t[256 + data[i + 6]] ^ t[data[i + 7]];
  }
  for (; i < n; i++) c = t[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return c >>> 0;
}

export function crc32Finish(crc: number): number {
  return (crc ^ 0xffffffff) >>> 0;
}

export function crc32Of(data: Uint8Array): number {
  return crc32Finish(crc32Update(CRC_START, data));
}

/** How much of a blob is pulled into memory at a time. */
const CHUNK = 4 << 20;

/** CRC-32 of a blob, read a few megabytes at a time. */
export async function crc32OfBlob(blob: Blob, onBytes?: (n: number) => void): Promise<number> {
  let c = CRC_START;
  for (let pos = 0; pos < blob.size; pos += CHUNK) {
    const part = new Uint8Array(await blob.slice(pos, pos + CHUNK).arrayBuffer());
    c = crc32Update(c, part);
    onBytes?.(part.length);
  }
  return crc32Finish(c);
}

// ---------------------------------------------------------------------------
// What kind of sound a recording is

const EXT_BY_MIME: Record<string, string> = {
  "audio/wav": "wav",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/aac": "aac",
  "audio/ogg": "ogg",
  "audio/webm": "webm",
  "audio/flac": "flac",
  "audio/aiff": "aif",
  "audio/x-caf": "caf",
};

const MIME_ALIASES: Record<string, string> = {
  "audio/x-wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/vnd.wave": "audio/wav",
  "audio/mp3": "audio/mpeg",
  "audio/x-m4a": "audio/mp4",
  "audio/m4a": "audio/mp4",
  "video/mp4": "audio/mp4",
  "audio/x-aac": "audio/aac",
  "audio/opus": "audio/ogg",
  "video/webm": "audio/webm",
  "audio/x-flac": "audio/flac",
  "audio/x-aiff": "audio/aiff",
  "audio/aif": "audio/aiff",
};

const UNKNOWN_MIME = "application/octet-stream";

/** A type string as browsers hand it out ("Audio/WAV; codecs=1") → one of the types above, or the unknown type. */
export function audioMime(type: string | null | undefined): string {
  const bare = (type ?? "").split(";")[0].trim().toLowerCase();
  const known = MIME_ALIASES[bare] ?? bare;
  return known in EXT_BY_MIME ? known : UNKNOWN_MIME;
}

function ascii(head: Uint8Array, at: number, text: string): boolean {
  if (head.length < at + text.length) return false;
  for (let i = 0; i < text.length; i++) if (head[at + i] !== text.charCodeAt(i)) return false;
  return true;
}

/** Tell the type of a sound file from its first bytes. Null when they say nothing. */
export function sniffAudioMime(head: Uint8Array): string | null {
  if (ascii(head, 0, "RIFF") && ascii(head, 8, "WAVE")) return "audio/wav";
  if (ascii(head, 0, "fLaC")) return "audio/flac";
  if (ascii(head, 0, "OggS")) return "audio/ogg";
  if (ascii(head, 0, "FORM") && (ascii(head, 8, "AIFF") || ascii(head, 8, "AIFC"))) return "audio/aiff";
  if (ascii(head, 0, "caff")) return "audio/x-caf";
  if (ascii(head, 4, "ftyp")) return "audio/mp4";
  if (head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return "audio/webm";
  if (ascii(head, 0, "ID3")) return "audio/mpeg";
  if (head.length >= 2 && head[0] === 0xff && (head[1] & 0xf6) === 0xf0) return "audio/aac"; // ADTS: sync word, layer 0
  if (head.length >= 2 && head[0] === 0xff && (head[1] & 0xe0) === 0xe0) return "audio/mpeg"; // an MPEG audio frame
  return null;
}

async function mimeOfClip(blob: Blob): Promise<string> {
  const named = audioMime(blob.type);
  if (named !== UNKNOWN_MIME) return named;
  // Recordings that came in through an old bundle were stored without a type: look at the bytes.
  const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  return sniffAudioMime(head) ?? UNKNOWN_MIME;
}

// ---------------------------------------------------------------------------
// Names

/** Letters of any language, digits, spaces and . _ - only: a name every file system takes. */
function fileStem(name: string): string {
  const cleaned = name
    .normalize("NFC")
    .replace(/[^\p{L}\p{M}\p{N} ._-]+/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/^[.\s]+/, "") // no leading dots: a name that starts with one is a hidden file on many systems
    .slice(0, 80)
    .trim();
  return cleaned || "999 Studio song";
}

/** "My song" → "My song.999studio" */
export function projectFileName(name: string): string {
  return `${fileStem(name)}.${PROJECT_FILE_EXT}`;
}

/** True for a name that ends in .999studio, in any case. */
export function isProjectFileName(name: string): boolean {
  return name.toLowerCase().endsWith(`.${PROJECT_FILE_EXT}`);
}

/** Clip ids the studio makes itself. An id from a file that is not of this shape is replaced when the file is opened. */
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;

export function isSafeClipId(id: string): boolean {
  return SAFE_ID.test(id);
}

function audioPath(id: string, ext: string, taken: Set<string>): string {
  const stem = id.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64) || "clip";
  let path = `audio/${stem}.${ext}`;
  for (let n = 2; taken.has(path.toLowerCase()); n++) path = `audio/${stem}-${n}.${ext}`;
  taken.add(path.toLowerCase());
  return path;
}

// ---------------------------------------------------------------------------
// Writing

interface OutEntry {
  name: string;
  data: Blob;
  crc: number;
}

function dosStamp(ms: number): { time: number; date: number } {
  const d = new Date(ms);
  const year = Math.min(2107, Math.max(1980, d.getUTCFullYear()));
  return {
    time: (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1),
    date: ((year - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate(),
  };
}

/** A zip with every entry stored as it is. The entries' blobs are referenced, not copied. */
function zipOf(entries: OutEntry[], savedAt: number): Blob {
  if (entries.length > 0xfffe) throw new ProjectFileError("too-big", "This song has more recordings than one project file can hold.");
  const enc = new TextEncoder();
  const { time, date } = dosStamp(savedAt);
  const parts: BlobPart[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    const size = e.data.size;
    if (size > PROJECT_FILE_LIMITS.fileBytes || offset > PROJECT_FILE_LIMITS.fileBytes) throw new ProjectFileError("too-big", "This song is over 4 GB, more than one project file can hold.");
    const plainAscii = name.length === e.name.length;
    const flags = plainAscii ? 0 : 0x0800; // bit 11: the name is UTF-8

    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 10, true); // needs only the first zip spec to read
    lv.setUint16(6, flags, true);
    lv.setUint16(8, 0, true); // stored
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, e.crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, name.length, true);
    lv.setUint16(28, 0, true); // no extra field: the first entry's content must start at byte 38
    local.set(name, 30);
    parts.push(local, e.data);

    const cen = new Uint8Array(46 + name.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 10, true);
    cv.setUint16(8, flags, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, e.crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    cen.set(name, 46);
    central.push(cen);

    offset += local.length + size;
  }
  const dirSize = central.reduce((n, c) => n + c.length, 0);
  if (offset + dirSize + 22 > PROJECT_FILE_LIMITS.fileBytes) throw new ProjectFileError("too-big", "This song is over 4 GB, more than one project file can hold.");
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, dirSize, true);
  ev.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end] as BlobPart[], { type: PROJECT_FILE_MIME });
}

function textEntry(name: string, text: string): OutEntry {
  const bytes = new TextEncoder().encode(text);
  return { name, data: new Blob([bytes as BlobPart]), crc: crc32Of(bytes) };
}

export interface WriteProjectFileOptions {
  /** The recording behind a clip id, or null when the device does not have it. */
  getClip: (clipId: string) => Promise<Blob | null>;
  /** The studio's version, for the manifest. */
  appVersion?: string;
  /** When the file is saved (milliseconds). Now, unless said otherwise. */
  now?: number;
  /** Called as recordings are checked: bytes done, bytes in all. */
  onProgress?: (done: number, total: number) => void;
}

export interface WrittenProjectFile {
  blob: Blob;
  /** "My song.999studio" */
  name: string;
  manifest: ProjectFileManifest;
}

/** Pack a song and its recordings into one project file. */
export async function writeProjectFile(project: DawProject, opts: WriteProjectFileOptions): Promise<WrittenProjectFile> {
  const savedAt = opts.now ?? Date.now();

  // What each recording is called and how long it is, from the first region that plays it.
  const facts = new Map<string, { name: string; seconds: number }>();
  for (const t of project.tracks) for (const r of t.regions) if (r.type === "audio" && !facts.has(r.clipId)) facts.set(r.clipId, { name: r.name, seconds: r.srcDur });

  const clips: { id: string; blob: Blob }[] = [];
  const missing: string[] = [];
  for (const id of projectClipIds(project)) {
    const blob = await opts.getClip(id).catch(() => null);
    if (blob && blob.size > 0) clips.push({ id, blob });
    else missing.push(id);
  }

  const total = clips.reduce((n, c) => n + c.blob.size, 0);
  let done = 0;
  const taken = new Set<string>();
  const audio: ProjectFileAudio[] = [];
  const entries: OutEntry[] = [];
  for (const c of clips) {
    if (c.blob.size > PROJECT_FILE_LIMITS.audioBytes) throw new ProjectFileError("too-big", "One of this song's recordings is over 2 GB, more than a project file can hold.");
    const mime = await mimeOfClip(c.blob);
    const crc = await crc32OfBlob(c.blob, (n) => {
      done += n;
      opts.onProgress?.(done, total);
    });
    const path = audioPath(c.id, EXT_BY_MIME[mime] ?? "bin", taken);
    const fact = facts.get(c.id);
    const item: ProjectFileAudio = { id: c.id, path, mime, bytes: c.blob.size, crc32: crc };
    if (fact?.name) item.name = fact.name.slice(0, 80);
    if (fact && Number.isFinite(fact.seconds) && fact.seconds > 0) item.seconds = Math.round(fact.seconds * 1000) / 1000;
    audio.push(item);
    entries.push({ name: path, data: c.blob, crc });
  }

  const manifest: ProjectFileManifest = {
    format: PROJECT_FILE_FORMAT,
    formatVersion: PROJECT_FILE_VERSION,
    // an older studio would open a locked song as an empty one: it is told to update instead
    minReaderVersion: project.lock ? 2 : 1,
    app: { name: "999 Studio", version: opts.appVersion ?? "" },
    savedAt,
    song: {
      id: project.id,
      name: project.name,
      bpm: project.bpm,
      key: keyLabel(project.root, project.scale),
      beatsPerBar: project.beatsPerBar,
      bars: project.lengthBars,
      tracks: project.tracks.length,
      seconds: Math.round(stepsToSec(contentEndStep(project), project.bpm) * 1000) / 1000,
    },
    audio,
    missing,
  };

  const blob = zipOf(
    [textEntry("mimetype", PROJECT_FILE_MIME), textEntry("manifest.json", JSON.stringify(manifest, null, 2)), textEntry("project.json", serializeProject(project)), ...entries],
    savedAt,
  );
  return { blob, name: projectFileName(project.name), manifest };
}

// ---------------------------------------------------------------------------
// Reading: the archive

interface DirEntry {
  name: string;
  /** 0 stored, 8 deflated */
  method: number;
  flags: number;
  crc: number;
  packed: number;
  size: number;
  local: number;
}

async function bytesAt(file: Blob, from: number, to: number): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(from, to).arrayBuffer());
}

const damaged = (what = "This project file is damaged: part of it is missing or was changed after it was saved.") => new ProjectFileError("damaged", what);

/** The archive's table of contents, checked against the file's real size. Never trusts a number it has not checked. */
async function readDirectory(file: Blob): Promise<{ entries: DirEntry[]; dirStart: number }> {
  const size = file.size;
  if (size < 22) throw new ProjectFileError("not-a-project", "That file isn't a 999 Studio project.");
  if (size > PROJECT_FILE_LIMITS.fileBytes) throw new ProjectFileError("too-big", "That file is over 4 GB, more than a project file can be.");

  // The end record is the last thing in the file, bar an optional comment of up to 65,535 bytes.
  const tailFrom = Math.max(0, size - (22 + 0xffff));
  const tail = await bytesAt(file, tailFrom, size);
  const tv = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tv.getUint32(i, true) === 0x06054b50 && i + 22 + tv.getUint16(i + 20, true) === tail.length) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ProjectFileError("not-a-project", "That file isn't a 999 Studio project.");
  const count = tv.getUint16(eocd + 10, true);
  const dirSize = tv.getUint32(eocd + 12, true);
  const dirStart = tv.getUint32(eocd + 16, true);
  if (tv.getUint16(eocd + 4, true) !== 0 || tv.getUint16(eocd + 6, true) !== 0 || tv.getUint16(eocd + 8, true) !== count) throw new ProjectFileError("unsupported", "That file is one part of a split archive. A project file is always a single file.");
  if (count === 0xffff || dirSize === 0xffffffff || dirStart === 0xffffffff) throw new ProjectFileError("too-big", "That file is larger than a project file can be.");
  if (count > PROJECT_FILE_LIMITS.entries) throw new ProjectFileError("too-big", "That file holds more items than a project file can.");
  const eocdAt = tailFrom + eocd;
  if (dirStart + dirSize > eocdAt || dirSize < count * 46) throw damaged();

  const dir = await bytesAt(file, dirStart, dirStart + dirSize);
  const dv = new DataView(dir.buffer, dir.byteOffset, dir.byteLength);
  const dec = new TextDecoder();
  const entries: DirEntry[] = [];
  let off = 0;
  let packedTotal = 0;
  for (let n = 0; n < count; n++) {
    if (off + 46 > dir.length || dv.getUint32(off, true) !== 0x02014b50) throw damaged();
    const flags = dv.getUint16(off + 8, true);
    const method = dv.getUint16(off + 10, true);
    const crc = dv.getUint32(off + 16, true);
    const packed = dv.getUint32(off + 20, true);
    const full = dv.getUint32(off + 24, true);
    const nameLen = dv.getUint16(off + 28, true);
    const extraLen = dv.getUint16(off + 30, true);
    const commentLen = dv.getUint16(off + 32, true);
    const local = dv.getUint32(off + 42, true);
    if (off + 46 + nameLen + extraLen + commentLen > dir.length) throw damaged();
    if (packed === 0xffffffff || full === 0xffffffff || local === 0xffffffff) throw new ProjectFileError("too-big", "That file is larger than a project file can be.");
    const name = dec.decode(dir.subarray(off + 46, off + 46 + nameLen));
    off += 46 + nameLen + extraLen + commentLen;
    if (local + 30 + nameLen + packed > dirStart) throw damaged();
    packedTotal += 30 + nameLen + packed;
    if (name.endsWith("/")) continue; // a folder: nothing in it for us
    entries.push({ name, method, flags, crc, packed, size: full, local });
  }
  // Honest entries sit side by side. Entries that claim more than the file holds overlap each other: a trap.
  if (packedTotal > dirStart) throw damaged();
  return { entries, dirStart };
}

/** Where an entry's bytes are, after checking that the file agrees with its own table of contents. */
async function locate(file: Blob, e: DirEntry, dirStart: number): Promise<{ from: number; to: number }> {
  if (e.flags & 0x41) throw new ProjectFileError("unsupported", "That file is locked with a password. Project files are never encrypted.");
  if (e.method !== 0 && e.method !== 8) throw new ProjectFileError("unsupported", "That file is packed in a way this studio can't read.");
  const head = await bytesAt(file, e.local, e.local + 30);
  if (head.length < 30) throw damaged();
  const hv = new DataView(head.buffer, head.byteOffset, head.byteLength);
  if (hv.getUint32(0, true) !== 0x04034b50) throw damaged();
  const nameLen = hv.getUint16(26, true);
  const extraLen = hv.getUint16(28, true);
  const name = new TextDecoder().decode(await bytesAt(file, e.local + 30, e.local + 30 + nameLen));
  if (name !== e.name) throw damaged();
  const from = e.local + 30 + nameLen + extraLen;
  const to = from + e.packed;
  if (to > dirStart) throw damaged();
  if (e.method === 0 && e.packed !== e.size) throw damaged();
  return { from, to };
}

/** Unpack a deflated entry, stopping the moment it grows past what it claimed (a "zip bomb" claims little and unpacks huge). */
async function inflate(packed: Blob, expect: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") throw new ProjectFileError("unsupported", "This browser can't open a compressed project file. Update it, or open the file on another device.");
  const reader = packed.stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const out = new Uint8Array(expect);
  let at = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (at + value.length > expect) {
        void reader.cancel().catch(() => undefined);
        throw damaged();
      }
      out.set(value, at);
      at += value.length;
    }
  } catch (err) {
    if (err instanceof ProjectFileError) throw err;
    throw damaged(); // the stream itself gave up: the packed bytes are not what they say
  }
  if (at !== expect) throw damaged();
  return out;
}

/** A small entry (the manifest, the song) in memory, unpacked and checked. */
async function readSmall(file: Blob, e: DirEntry, dirStart: number, limit: number, tooBig: string): Promise<Uint8Array> {
  if (e.size > limit || e.packed > limit) throw new ProjectFileError("too-big", tooBig);
  const { from, to } = await locate(file, e, dirStart);
  const bytes = e.method === 0 ? await bytesAt(file, from, to) : await inflate(file.slice(from, to), e.size);
  if (bytes.length !== e.size || crc32Of(bytes) !== e.crc) throw damaged();
  return bytes;
}

function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw damaged();
  }
}

// ---------------------------------------------------------------------------
// Reading: the manifest

const text = (v: unknown, max: number, fallback = ""): string => (typeof v === "string" ? v.slice(0, max) : fallback);
const number = (v: unknown, fallback = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const whole = (v: unknown, fallback: number): number => {
  const n = Math.floor(number(v, fallback));
  return n >= 1 ? n : fallback;
};

const RESERVED = new Set(["mimetype", "manifest.json", "project.json"]);

/**
 * A manifest as read from a file → one this build can rely on. Throws when it
 * is not a 999 Studio manifest, or asks for a newer reader than this one.
 * Everything a person could have typed into it is cut to size.
 */
export function cleanManifest(raw: unknown): ProjectFileManifest {
  if (!raw || typeof raw !== "object" || (raw as { format?: unknown }).format !== PROJECT_FILE_FORMAT) throw new ProjectFileError("not-a-project", "That file isn't a 999 Studio project.");
  const r = raw as Record<string, unknown>;
  const formatVersion = whole(r.formatVersion, 1);
  const minReaderVersion = whole(r.minReaderVersion, 1);
  if (minReaderVersion > PROJECT_FILE_READS) throw new ProjectFileError("newer", "This project was saved by a newer 999 Studio. Update the app to open it.");
  const app = (r.app && typeof r.app === "object" ? r.app : {}) as Record<string, unknown>;
  const song = (r.song && typeof r.song === "object" ? r.song : {}) as Record<string, unknown>;

  const audio: ProjectFileAudio[] = [];
  const seen = new Set<string>();
  if (Array.isArray(r.audio)) {
    for (const rawItem of r.audio.slice(0, PROJECT_FILE_LIMITS.entries)) {
      if (!rawItem || typeof rawItem !== "object") continue;
      const a = rawItem as Record<string, unknown>;
      const id = text(a.id, 80);
      const path = text(a.path, 255);
      if (!id || !path || seen.has(id) || RESERVED.has(path)) continue;
      const bytes = number(a.bytes, -1);
      if (bytes < 0 || bytes > PROJECT_FILE_LIMITS.audioBytes) continue;
      seen.add(id);
      const item: ProjectFileAudio = { id, path, mime: audioMime(text(a.mime, 80)), bytes, crc32: number(a.crc32) >>> 0 };
      const name = text(a.name, 80);
      if (name) item.name = name;
      const seconds = number(a.seconds);
      if (seconds > 0) item.seconds = seconds;
      audio.push(item);
    }
  }
  const missing = Array.isArray(r.missing) ? r.missing.filter((m): m is string => typeof m === "string" && !!m).slice(0, PROJECT_FILE_LIMITS.entries).map((m) => m.slice(0, 80)) : [];
  return {
    format: PROJECT_FILE_FORMAT,
    formatVersion,
    minReaderVersion,
    app: { name: text(app.name, 60, "999 Studio"), version: text(app.version, 40) },
    savedAt: number(r.savedAt),
    song: {
      id: text(song.id, 80),
      name: text(song.name, 60),
      bpm: number(song.bpm),
      key: text(song.key, 40),
      beatsPerBar: number(song.beatsPerBar),
      bars: number(song.bars),
      tracks: number(song.tracks),
      seconds: number(song.seconds),
    },
    audio,
    missing,
  };
}

// ---------------------------------------------------------------------------
// Reading: a project file

/** What a picked file turned out to be. */
export type PickedFileKind =
  /** a .999backup file: every song, each as a whole project file (1.109.0) */
  | "backup"
  /** a .999studio project file */
  | "project"
  /** a bundle from before 1.109.0 (.999studio.zip): a zip with project.json and clips/ */
  | "bundle"
  /** not a zip: perhaps a project exported as .json */
  | "text";

export interface OpenedProjectFile {
  manifest: ProjectFileManifest;
  /** The song, cleaned, with the ids it was saved with. */
  project: DawProject;
  /** The recordings the song uses that are inside the file. */
  audio: ProjectFileAudio[];
  /** Clip ids the song uses that are not inside the file. */
  absent: string[];
  /** The file's own size. */
  bytes: number;
  /**
   * One recording as a blob that points into the picked file (nothing is copied).
   * With `verify` (the default) the bytes are read once and checked against the
   * checksum; a mismatch throws a "damaged" error.
   */
  readAudio: (id: string, opts?: { verify?: boolean; onBytes?: (n: number) => void }) => Promise<Blob>;
}

/** Look at a picked file just far enough to say what it is. Throws when it is a zip but no project of ours. */
export async function kindOfPickedFile(file: Blob): Promise<PickedFileKind> {
  const head = await bytesAt(file, 0, 4);
  const zipped = head.length === 4 && head[0] === 0x50 && head[1] === 0x4b && (head[2] === 3 || head[2] === 5) && (head[3] === 4 || head[3] === 6);
  if (!zipped) return "text";
  const { entries } = await readDirectory(file);
  if (entries.some((e) => e.name === BACKUP_INDEX)) return "backup";
  if (entries.some((e) => e.name === "manifest.json")) return "project";
  if (entries.some((e) => e.name === "project.json" || e.name.endsWith("/project.json"))) return "bundle";
  throw new ProjectFileError("not-a-project", "That zip isn't a 999 Studio project.");
}

/** True when the first bytes carry the project file's signature (a quick test that reads 80 bytes). */
export async function hasProjectFileSignature(file: Blob): Promise<boolean> {
  const want = new TextEncoder().encode(PROJECT_FILE_MIME);
  const head = await bytesAt(file, 0, 38 + want.length);
  if (head.length < 38 + want.length) return false;
  const v = new DataView(head.buffer, head.byteOffset, head.byteLength);
  if (v.getUint32(0, true) !== 0x04034b50 || v.getUint16(8, true) !== 0 || v.getUint16(26, true) !== 8 || v.getUint16(28, true) !== 0) return false;
  if (!ascii(head, 30, "mimetype")) return false;
  for (let i = 0; i < want.length; i++) if (head[38 + i] !== want[i]) return false;
  return true;
}

/** Open a project file: check it, read its manifest and its song, and get ready to hand out its recordings. */
export async function openProjectFile(file: Blob): Promise<OpenedProjectFile> {
  const { entries, dirStart } = await readDirectory(file);
  const byName = new Map<string, DirEntry>();
  for (const e of entries) if (!byName.has(e.name)) byName.set(e.name, e); // the first of a repeated name is the one every reader agrees on

  const manifestEntry = byName.get("manifest.json");
  if (!manifestEntry) throw new ProjectFileError("not-a-project", "That file isn't a 999 Studio project.");
  const manifest = cleanManifest(parseJson(await readSmall(file, manifestEntry, dirStart, PROJECT_FILE_LIMITS.manifestBytes, "That project file's description is larger than it can be.")));

  const projectEntry = byName.get("project.json");
  if (!projectEntry) throw damaged("This project file is damaged: the song itself is missing from it.");
  const project = sanitizeProject(parseJson(await readSmall(file, projectEntry, dirStart, PROJECT_FILE_LIMITS.projectBytes, "That project file's song is larger than a song can be.")));
  if (!project) throw damaged("This project file is damaged: the song in it can't be read.");

  // A recording counts as inside the file when the manifest lists it AND the archive really holds it at that size.
  const used = projectClipIds(project);
  const listed = new Map(manifest.audio.map((a) => [a.id, a]));
  const audio: ProjectFileAudio[] = [];
  const absent: string[] = [];
  const where = new Map<string, DirEntry>();
  for (const id of used) {
    const item = listed.get(id);
    const entry = item ? byName.get(item.path) : undefined;
    if (!item || !entry || entry.size !== item.bytes || entry.size > PROJECT_FILE_LIMITS.audioBytes || (entry.method !== 0 && entry.size > PROJECT_FILE_LIMITS.packedAudioBytes)) {
      absent.push(id);
      continue;
    }
    audio.push(item);
    where.set(id, entry);
  }

  const readAudio: OpenedProjectFile["readAudio"] = async (id, opts = {}) => {
    const item = listed.get(id);
    const entry = where.get(id);
    if (!item || !entry) throw damaged("That recording is not inside the project file.");
    const { from, to } = await locate(file, entry, dirStart);
    if (entry.method !== 0) {
      const bytes = await inflate(file.slice(from, to), entry.size);
      opts.onBytes?.(bytes.length);
      if (opts.verify !== false && (crc32Of(bytes) !== entry.crc || entry.crc !== item.crc32)) throw damaged("A recording in this project file did not pass its check.");
      return new Blob([bytes as BlobPart], { type: item.mime });
    }
    const blob = file.slice(from, to, item.mime);
    if (opts.verify !== false) {
      const crc = await crc32OfBlob(blob, opts.onBytes);
      if (crc !== entry.crc || crc !== item.crc32) throw damaged("A recording in this project file did not pass its check.");
    }
    return blob;
  };

  return { manifest, project, audio, absent, bytes: file.size, readAudio };
}

// ---------------------------------------------------------------------------
// Bringing a project file onto a device

export interface ProjectFileStore {
  getClip: (clipId: string) => Promise<Blob | null>;
  putClip: (clipId: string, blob: Blob) => Promise<void>;
}

export interface ImportedProjectFile {
  /** The song under a fresh id, its regions pointing at the recordings as they are now named on this device. */
  project: DawProject;
  manifest: ProjectFileManifest;
  /** recordings written to the device */
  stored: number;
  /** recordings the device already had, byte for byte */
  reused: number;
  /** bytes written */
  bytes: number;
  /** names of recordings the file does not contain */
  missing: string[];
  /** names of recordings that failed their check; they were kept, and may click or cut off */
  suspect: string[];
}

/**
 * Open a project file and put its song and recordings on the device.
 *
 * - The song gets a fresh id, so opening a file never overwrites a song that is already here.
 * - A recording the device already has, byte for byte, is not stored twice.
 * - A recording whose id is taken by a different sound, or whose id is not of the studio's own
 *   shape, is stored under a new id and the song is pointed at it. Nothing on the device is replaced.
 * - A recording that fails its check is kept (most of a take is worth more than none of it) and reported.
 */
export async function importProjectFile(
  file: Blob,
  store: ProjectFileStore,
  opts: { newId?: (prefix: string) => string; now?: number; onProgress?: (done: number, total: number) => void } = {},
): Promise<ImportedProjectFile> {
  const newId = opts.newId ?? uid;
  const opened = await openProjectFile(file);
  const total = opened.audio.reduce((n, a) => n + a.bytes, 0);
  let done = 0;
  const tick = (n: number) => {
    done += n;
    opts.onProgress?.(Math.min(done, total), total);
  };

  const labelOf = new Map<string, string>();
  for (const t of opened.project.tracks) for (const r of t.regions) if (r.type === "audio" && !labelOf.has(r.clipId)) labelOf.set(r.clipId, r.name || "A recording");

  const renamed = new Map<string, string>();
  const suspect: string[] = [];
  let stored = 0;
  let reused = 0;
  let bytes = 0;
  for (const item of opened.audio) {
    let target = isSafeClipId(item.id) ? item.id : newId("clip");
    const mine = target === item.id ? await store.getClip(target).catch(() => null) : null;
    if (mine) {
      if (mine.size === item.bytes && (await crc32OfBlob(mine)) === item.crc32) {
        reused += 1;
        tick(item.bytes);
        continue;
      }
      if (opened.project.lock) throw new ProjectFileError("damaged", "This locked song can't be opened next to the one that is here. Delete the other copy first.");
      target = newId("clip"); // the id is taken by a different sound: leave that one alone
    }
    let blob: Blob;
    try {
      blob = await opened.readAudio(item.id, { onBytes: tick });
    } catch (err) {
      if (!(err instanceof ProjectFileError) || err.code !== "damaged") throw err;
      blob = await opened.readAudio(item.id, { verify: false });
      suspect.push(labelOf.get(item.id) ?? "A recording");
    }
    await store.putClip(target, blob);
    stored += 1;
    bytes += blob.size;
    if (target !== item.id) renamed.set(item.id, target);
  }

  const now = opts.now ?? Date.now();
  const project: DawProject = {
    ...opened.project,
    id: newId("prj"),
    updatedAt: now,
    tracks: opened.project.tracks.map((t) => ({
      ...t,
      regions: t.regions.map((r) => (r.type === "audio" && renamed.has(r.clipId) ? { ...r, clipId: renamed.get(r.clipId) as string } : r)),
    })),
  };
  const missing = opened.absent.map((id) => labelOf.get(id) ?? "A recording");
  return { project, manifest: opened.manifest, stored, reused, bytes, missing, suspect };
}

/** 1536 → "1.5 KB", 12_400_000 → "11.8 MB" */
export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "0 B";
  if (n < 1024) return `${Math.round(n)} B`;
  const units = ["KB", "MB", "GB"];
  let v = n / 1024;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u += 1;
  }
  return `${v >= 100 ? Math.round(v) : Math.round(v * 10) / 10} ${units[u]}`;
}

// ---------------------------------------------------------------------------
// A backup: every song in one file (1.109.0).
//
// A .999backup is a plain zip, written the same way as a project file (nothing compressed,
// no zip64, no encryption). Its first entry is `mimetype`; `backup.json` lists the songs;
// each song is a whole .999studio project file under songs/. So any zip tool can take one
// song out of a backup, and that file opens in the studio by itself.

export const BACKUP_FILE_EXT = "999backup";
export const BACKUP_FILE_MIME = "application/vnd.nexus.999backup+zip";
export const BACKUP_FILE_FORMAT = "999-studio-backup";
export const BACKUP_FILE_VERSION = 1;
const BACKUP_INDEX = "backup.json";
const BACKUP_SONG = /^songs\/[^/]+\.999studio$/;

export interface BackupSong {
  /** where the song's project file is inside the backup */
  path: string;
  name: string;
  /** size of that project file */
  bytes: number;
  tracks: number;
  recordings: number;
  /** recordings the device did not have when the backup was made */
  missing: number;
}

export interface BackupManifest {
  format: typeof BACKUP_FILE_FORMAT;
  formatVersion: number;
  minReaderVersion: number;
  app: { name: string; version: string };
  savedAt: string;
  songs: BackupSong[];
}

export interface WrittenBackupFile {
  blob: Blob;
  /** "999 Studio backup 2026-12-27.999backup" */
  name: string;
  manifest: BackupManifest;
}

/** "999 Studio backup 2026-12-27.999backup", by the device's own calendar. */
export function backupFileName(now: number): string {
  const d = new Date(now);
  const two = (n: number) => String(n).padStart(2, "0");
  return `999 Studio backup ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}.${BACKUP_FILE_EXT}`;
}

export function isBackupFileName(name: string): boolean {
  return name.toLowerCase().endsWith(`.${BACKUP_FILE_EXT}`);
}

/** Pack every song, each with its recordings, into one backup file. */
export async function writeBackupFile(
  projects: DawProject[],
  opts: WriteProjectFileOptions & { /** called before each song is packed */ onSong?: (index: number, total: number, name: string) => void },
): Promise<WrittenBackupFile> {
  if (!projects.length) throw new ProjectFileError("not-a-project", "There are no songs to back up yet.");
  const now = opts.now ?? Date.now();
  const entries: OutEntry[] = [];
  const songs: BackupSong[] = [];
  let total = 0;
  for (let i = 0; i < projects.length; i++) {
    const p = projects[i];
    opts.onSong?.(i, projects.length, p.name);
    const written = await writeProjectFile(p, { getClip: opts.getClip, appVersion: opts.appVersion, now, onProgress: opts.onProgress });
    // numbered, so two songs with one name never share a path
    const path = `songs/${String(i + 1).padStart(3, "0")} ${fileStem(p.name)}.${PROJECT_FILE_EXT}`;
    total += written.blob.size;
    if (total > PROJECT_FILE_LIMITS.fileBytes - (1 << 20)) {
      throw new ProjectFileError("too-big", "These songs together are over 4 GB, more than one backup file can hold. Save the biggest songs as their own project files.");
    }
    entries.push({ name: path, data: written.blob, crc: await crc32OfBlob(written.blob) });
    songs.push({ path, name: p.name, bytes: written.blob.size, tracks: p.tracks.length, recordings: written.manifest.audio.length, missing: written.manifest.missing.length });
  }
  const manifest: BackupManifest = {
    format: BACKUP_FILE_FORMAT,
    formatVersion: BACKUP_FILE_VERSION,
    minReaderVersion: 1,
    app: { name: "999 Studio", version: opts.appVersion ?? "" },
    savedAt: new Date(now).toISOString(),
    songs,
  };
  const zip = zipOf([textEntry("mimetype", BACKUP_FILE_MIME), textEntry(BACKUP_INDEX, JSON.stringify(manifest, null, 2)), ...entries], now);
  return { blob: new Blob([zip], { type: BACKUP_FILE_MIME }), name: backupFileName(now), manifest };
}

export interface OpenedBackupFile {
  manifest: BackupManifest;
  /** Each song's project file, as a blob that points into the backup (nothing is copied). */
  songs: { name: string; path: string; file: Blob }[];
}

/** Open a backup far enough to list its songs. The songs themselves are checked when each is opened. */
export async function openBackupFile(file: Blob): Promise<OpenedBackupFile> {
  const { entries, dirStart } = await readDirectory(file);
  const byName = new Map<string, DirEntry>();
  for (const e of entries) if (!byName.has(e.name)) byName.set(e.name, e);
  const index = byName.get(BACKUP_INDEX);
  if (!index) throw new ProjectFileError("not-a-project", "That file isn't a 999 Studio backup.");
  const raw = parseJson(await readSmall(file, index, dirStart, PROJECT_FILE_LIMITS.manifestBytes, "That backup's list of songs is too big to be real.")) as Record<string, unknown> | null;
  if (!raw || typeof raw !== "object" || raw.format !== BACKUP_FILE_FORMAT) throw new ProjectFileError("not-a-project", "That file isn't a 999 Studio backup.");
  if (whole(raw.minReaderVersion, 1) > BACKUP_FILE_VERSION) {
    throw new ProjectFileError("newer", "That backup was made by a newer 999 Studio. Update the studio, then open it again.");
  }
  const listed = new Map<string, string>();
  const rows = Array.isArray(raw.songs) ? raw.songs.slice(0, PROJECT_FILE_LIMITS.entries) : [];
  for (const row of rows) {
    const r = row as Record<string, unknown> | null;
    if (r && typeof r.path === "string" && typeof r.name === "string") listed.set(r.path, r.name.slice(0, 200));
  }
  // The archive's own table of contents says which songs are here; the list only lends them their names.
  const songs: OpenedBackupFile["songs"] = [];
  for (const e of entries) {
    if (!BACKUP_SONG.test(e.name) || byName.get(e.name) !== e) continue;
    if (e.method !== 0) throw new ProjectFileError("unsupported", "That backup was repacked by another program. Unzip it and open the .999studio files inside one by one.");
    const { from, to } = await locate(file, e, dirStart);
    songs.push({ path: e.name, name: listed.get(e.name) ?? e.name.slice(6, -PROJECT_FILE_EXT.length - 1).replace(/^\d+ /, ""), file: file.slice(from, to) });
  }
  if (!songs.length) throw new ProjectFileError("not-a-project", "That backup has no songs in it.");
  const app = (raw.app ?? {}) as Record<string, unknown>;
  const manifest: BackupManifest = {
    format: BACKUP_FILE_FORMAT,
    formatVersion: whole(raw.formatVersion, 1),
    minReaderVersion: whole(raw.minReaderVersion, 1),
    app: { name: text(app.name, 60, "999 Studio"), version: text(app.version, 40) },
    savedAt: text(raw.savedAt, 40),
    songs: songs.map((s) => ({ path: s.path, name: s.name, bytes: s.file.size, tracks: 0, recordings: 0, missing: 0 })),
  };
  return { manifest, songs };
}

export interface ImportedBackupFile {
  manifest: BackupManifest;
  /** the songs that opened, in the backup's order */
  imported: ImportedProjectFile[];
  /** songs that could not be opened, with the reason; the others are not held up by them */
  failed: { name: string; reason: string }[];
}

/** Open a backup and put every song in it on the device, each as if its own project file had been opened. */
export async function importBackupFile(
  file: Blob,
  store: ProjectFileStore,
  opts: { newId?: (prefix: string) => string; now?: number; onSong?: (index: number, total: number, name: string) => void } = {},
): Promise<ImportedBackupFile> {
  const opened = await openBackupFile(file);
  const imported: ImportedProjectFile[] = [];
  const failed: ImportedBackupFile["failed"] = [];
  for (let i = 0; i < opened.songs.length; i++) {
    const song = opened.songs[i];
    opts.onSong?.(i, opened.songs.length, song.name);
    try {
      imported.push(await importProjectFile(song.file, store, { newId: opts.newId, now: opts.now }));
    } catch (err) {
      // out of room is not one song's problem: stop, and say so
      if ((err as { name?: string } | null)?.name === "QuotaExceededError") throw err;
      failed.push({ name: song.name, reason: err instanceof Error && err.message ? err.message : "It couldn't be opened." });
    }
  }
  return { manifest: opened.manifest, imported, failed };
}
