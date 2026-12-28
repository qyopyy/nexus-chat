// 999 Studio — export (2.0): mixdown encoding (WAV and FLAC in 16 or 24 bits,
// MP3), the zip writer/reader behind stems, and the project bundles of before 1.109.0
// (a zip of the project + its recordings). Bundles are still read, so old
// backups open; the studio now writes project files (dawProjectFile.ts).
// Nothing here touches the DOM, so the zip, bundle and naming code is unit
// tested; rendering goes through DawEngine.render and handing the finished
// file to the device goes through deliverFile in components/daw/dawUi.ts.

import { type DawProject, contentEndStep, encodeWav, parseProjectsBundle, projectClipIds, serializeProject, stepsPerBar } from "./daw.ts";

export type ExportFormat = "wav16" | "wav24" | "flac16" | "flac24" | "mp3";
export type ExportRange = "song" | "loop";

/** The format in two choices: the kind of file, and how many bits (MP3 has none to pick). */
export type FileKind = "wav" | "flac" | "mp3";
export const kindOf = (f: ExportFormat): FileKind => (f === "mp3" ? "mp3" : f.startsWith("flac") ? "flac" : "wav");
export const bitsOf = (f: ExportFormat): 16 | 24 => (f.endsWith("24") ? 24 : 16);
export const formatOf = (kind: FileKind, bits: 16 | 24): ExportFormat => (kind === "mp3" ? "mp3" : (`${kind}${bits}` as ExportFormat));

export const FORMAT_INFO: Record<ExportFormat, { label: string; ext: string; mime: string; blurb: string }> = {
  wav16: { label: "WAV 16-bit", ext: "wav", mime: "audio/wav", blurb: "CD quality. The safe choice for uploads and distribution." },
  wav24: { label: "WAV 24-bit", ext: "wav", mime: "audio/wav", blurb: "Extra headroom for sending to a mixing or mastering engineer." },
  flac16: { label: "FLAC 16-bit", ext: "flac", mime: "audio/flac", blurb: "The CD-quality WAV in about two thirds of the room, with nothing lost." },
  flac24: { label: "FLAC 24-bit", ext: "flac", mime: "audio/flac", blurb: "The 24-bit WAV in less room, with nothing lost. Good for long songs in Nexus Drive." },
  mp3: { label: "MP3 320 kbps", ext: "mp3", mime: "audio/mpeg", blurb: "Small file for messages and quick shares." },
};

/** File-system-safe name: letters of any language (accents included), digits, spaces and . _ - only. */
export function safeFileName(name: string, fallback = "999 Studio"): string {
  const cleaned = name
    .normalize("NFC")
    .replace(/[^\p{L}\p{M}\p{N} ._-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, 80)
    .trim();
  return cleaned || fallback;
}

/** [from, to) in steps for an export range. */
export function exportRange(p: DawProject, range: ExportRange): { from: number; to: number } {
  if (range === "loop" && p.loop.end > p.loop.start) return { from: p.loop.start, to: p.loop.end };
  return { from: 0, to: Math.max(contentEndStep(p), stepsPerBar(p)) };
}

// ---------------------------------------------------------------------------
// Encoding

function channelsOf(buffer: { numberOfChannels: number; getChannelData: (c: number) => Float32Array }): Float32Array[] {
  return Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
}

function floatTo16(src: Float32Array): Int16Array {
  const out = new Int16Array(src.length);
  for (let i = 0; i < src.length; i++) {
    const v = Math.max(-1, Math.min(1, src[i]));
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return out;
}

export async function encodeMp3(channels: Float32Array[], sampleRate: number, kbps = 320): Promise<Blob> {
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const encoder = new Mp3Encoder(Math.min(2, channels.length), sampleRate, kbps);
  const left = floatTo16(channels[0]);
  const right = channels[1] ? floatTo16(channels[1]) : null;
  const parts: Uint8Array[] = [];
  const block = 1152;
  for (let i = 0; i < left.length; i += block) {
    const l = left.subarray(i, i + block);
    const data = right ? encoder.encodeBuffer(l, right.subarray(i, i + block)) : encoder.encodeBuffer(l);
    if (data.length) parts.push(new Uint8Array(data));
  }
  const end = encoder.flush();
  if (end.length) parts.push(new Uint8Array(end));
  if (!parts.length) throw new Error("The MP3 encoder produced an empty file.");
  return new Blob(parts as BlobPart[], { type: "audio/mpeg" });
}

/** @param opts tags go into a FLAC (title, tempo…); onProgress hears 0..1 where the encoder can tell */
export async function encodeAudio(buffer: AudioBuffer, format: ExportFormat, opts: { tags?: Record<string, string>; onProgress?: (ratio: number) => void } = {}): Promise<Blob> {
  const channels = channelsOf(buffer);
  if (format === "mp3") return encodeMp3(channels, buffer.sampleRate, 320);
  if (kindOf(format) === "flac") {
    const { encodeFlac } = await import("./dawFlac.ts");
    return new Blob((await encodeFlac(channels, buffer.sampleRate, bitsOf(format), opts)) as BlobPart[], { type: "audio/flac" });
  }
  const wav = encodeWav(channels, buffer.sampleRate, format === "wav24" ? 24 : 16);
  return new Blob([wav.buffer as ArrayBuffer], { type: "audio/wav" });
}

// ---------------------------------------------------------------------------
// Zip (store-only writer; reader also inflates deflate entries)

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

/** Build an uncompressed zip (audio barely compresses; this keeps it instant and dependency-free). */
export function zipStore(files: ZipEntry[]): Uint8Array {
  const enc = new TextEncoder();
  const names = files.map((f) => enc.encode(f.name));
  let size = 22;
  files.forEach((f, i) => {
    size += 30 + names[i].length + f.data.length + 46 + names[i].length;
  });
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  const offsets: number[] = [];
  const crcs: number[] = [];
  let off = 0;
  files.forEach((f, i) => {
    offsets.push(off);
    const crc = crc32(f.data);
    crcs.push(crc);
    view.setUint32(off, 0x04034b50, true);
    view.setUint16(off + 4, 20, true); // version needed
    view.setUint16(off + 6, 0x0800, true); // UTF-8 names
    view.setUint16(off + 8, 0, true); // stored
    view.setUint16(off + 10, 0, true);
    view.setUint16(off + 12, 0x21, true); // 1980-01-01
    view.setUint32(off + 14, crc, true);
    view.setUint32(off + 18, f.data.length, true);
    view.setUint32(off + 22, f.data.length, true);
    view.setUint16(off + 26, names[i].length, true);
    view.setUint16(off + 28, 0, true);
    out.set(names[i], off + 30);
    out.set(f.data, off + 30 + names[i].length);
    off += 30 + names[i].length + f.data.length;
  });
  const dirStart = off;
  files.forEach((f, i) => {
    view.setUint32(off, 0x02014b50, true);
    view.setUint16(off + 4, 20, true);
    view.setUint16(off + 6, 20, true);
    view.setUint16(off + 8, 0x0800, true);
    view.setUint16(off + 10, 0, true);
    view.setUint16(off + 12, 0, true);
    view.setUint16(off + 14, 0x21, true);
    view.setUint32(off + 16, crcs[i], true);
    view.setUint32(off + 20, f.data.length, true);
    view.setUint32(off + 24, f.data.length, true);
    view.setUint16(off + 28, names[i].length, true);
    view.setUint32(off + 42, offsets[i], true);
    out.set(names[i], off + 46);
    off += 46 + names[i].length;
  });
  view.setUint32(off, 0x06054b50, true);
  view.setUint16(off + 8, files.length, true);
  view.setUint16(off + 10, files.length, true);
  view.setUint32(off + 12, off - dirStart, true);
  view.setUint32(off + 16, dirStart, true);
  return out;
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") throw new Error("This browser can't open compressed zip files.");
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Read a zip (stored or deflated entries). */
export async function unzip(data: Uint8Array): Promise<ZipEntry[]> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let eocd = -1;
  for (let i = data.length - 22; i >= Math.max(0, data.length - 22 - 65535); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("That file isn't a zip archive.");
  const count = view.getUint16(eocd + 10, true);
  let off = view.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const out: ZipEntry[] = [];
  for (let n = 0; n < count; n++) {
    if (off + 46 > data.length || view.getUint32(off, true) !== 0x02014b50) throw new Error("The zip archive is damaged.");
    const method = view.getUint16(off + 10, true);
    const compSize = view.getUint32(off + 20, true);
    const nameLen = view.getUint16(off + 28, true);
    const extraLen = view.getUint16(off + 30, true);
    const commentLen = view.getUint16(off + 32, true);
    const local = view.getUint32(off + 42, true);
    const name = dec.decode(data.subarray(off + 46, off + 46 + nameLen));
    off += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith("/")) continue;
    if (local + 30 > data.length || view.getUint32(local, true) !== 0x04034b50) throw new Error("The zip archive is damaged.");
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const raw = data.subarray(start, start + compSize);
    if (method === 0) out.push({ name, data: raw });
    else if (method === 8) out.push({ name, data: await inflateRaw(raw) });
    else throw new Error("The zip archive uses a compression this studio can't read.");
  }
  return out;
}

// ---------------------------------------------------------------------------
// Project bundles (written until 1.108.0, still read): project.json + clips/<id>

export const BUNDLE_EXT = "999studio.zip";

export function buildBundle(project: DawProject, clips: { id: string; data: Uint8Array }[]): Uint8Array {
  const files: ZipEntry[] = [{ name: "project.json", data: new TextEncoder().encode(serializeProject(project)) }];
  for (const c of clips) files.push({ name: `clips/${c.id}`, data: c.data });
  return zipStore(files);
}

/**
 * Open a bundle, or a project file exported as JSON (one song or many, from
 * 1.x or 2.0). Every project gets a fresh id so an import never overwrites a
 * project that is already on the device; `skipped` counts entries in a
 * project file that could not be read.
 */
export async function readBundle(data: Uint8Array): Promise<{ projects: DawProject[]; clips: { id: string; data: Uint8Array }[]; skipped: number }> {
  let json: string;
  let clips: { id: string; data: Uint8Array }[] = [];
  const zipped = data.length > 3 && data[0] === 0x50 && data[1] === 0x4b;
  if (zipped) {
    const entries = await unzip(data);
    const main = entries.find((e) => e.name === "project.json" || e.name.endsWith("/project.json"));
    if (!main) throw new Error("That zip isn't a 999 Studio project.");
    json = new TextDecoder().decode(main.data);
    clips = entries.filter((e) => /(^|\/)clips\/[^/]+$/.test(e.name)).map((e) => ({ id: e.name.slice(e.name.lastIndexOf("/") + 1), data: e.data }));
  } else {
    json = new TextDecoder().decode(data);
  }
  const parsed = parseProjectsBundle(json);
  if (!parsed || parsed.projects.length === 0) throw new Error(zipped ? "That zip isn't a 999 Studio project." : "That file isn't a 999 Studio project.");
  const used = new Set(parsed.projects.flatMap((p) => projectClipIds(p)));
  return { projects: parsed.projects, clips: clips.filter((c) => used.has(c.id)), skipped: parsed.skipped };
}
