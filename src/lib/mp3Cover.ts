/**
 * MP3 cover art (1.57.0) — pure ID3v2 helpers to read and write the APIC
 * (attached picture) frame of an MP3, entirely on the client. No bytes are
 * re-encoded: the audio frames after the tag are copied through untouched.
 *
 * Writing preserves every existing frame except APIC (the old cover is
 * replaced), and keeps the file's tag version (v2.3 / v2.4). Tags with an
 * extended header are refused rather than mangled — the caller falls back
 * to the sidecar cover, which always works.
 */

const te = new TextEncoder();
const td = new TextDecoder("latin1");

/** ID3v2 size fields store 7 bits per byte (syncsafe). */
export function syncsafeToInt(b: Uint8Array, off = 0): number {
  return ((b[off]! & 0x7f) << 21) | ((b[off + 1]! & 0x7f) << 14) | ((b[off + 2]! & 0x7f) << 7) | (b[off + 3]! & 0x7f);
}
export function intToSyncsafe(n: number): Uint8Array {
  return new Uint8Array([(n >>> 21) & 0x7f, (n >>> 14) & 0x7f, (n >>> 7) & 0x7f, n & 0x7f]);
}
const u32 = (b: Uint8Array, off: number) => ((b[off]! << 24) | (b[off + 1]! << 16) | (b[off + 2]! << 8) | b[off + 3]!) >>> 0;
function u32bytes(n: number): Uint8Array {
  return new Uint8Array([(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]);
}

export type Id3Tag = {
  version: 3 | 4;
  /** total bytes of header + tag body in the source buffer */
  totalSize: number;
  frames: { id: string; body: Uint8Array }[];
};

/** Parse the ID3v2 tag at the start of a buffer. Null when there is none. */
export function parseId3v2(buf: Uint8Array): Id3Tag | null {
  if (buf.length < 10 || td.decode(buf.subarray(0, 3)) !== "ID3") return null;
  const version = buf[3]!;
  if (version !== 3 && version !== 4) return null;
  const flags = buf[5]!;
  // Extended header (v2.3 flag 0x40 / v2.4 same bit) shifts every frame —
  // refuse rather than guess.
  if (flags & 0x40) throw new Error("This MP3 has an extended ID3 header, so its cover can't be embedded safely.");
  const bodySize = syncsafeToInt(buf, 6);
  const totalSize = 10 + bodySize + (flags & 0x10 ? 10 : 0); // v2.4 footer
  const end = Math.min(buf.length, 10 + bodySize);
  const frames: { id: string; body: Uint8Array }[] = [];
  let p = 10;
  while (p + 10 <= end) {
    const id = td.decode(buf.subarray(p, p + 4));
    if (!/^[A-Z0-9]{4}$/.test(id)) break; // padding
    const size = version === 4 ? syncsafeToInt(buf, p + 4) : u32(buf, p + 4);
    if (size < 0 || p + 10 + size > end) break;
    frames.push({ id, body: buf.slice(p + 10, p + 10 + size) });
    p += 10 + size;
  }
  return { version, totalSize, frames };
}

/** The APIC frame body: encoding 0 (Latin-1), front cover (type 3), empty description. */
export function buildApicBody(image: Uint8Array, mime: string): Uint8Array {
  const mimeBytes = te.encode(mime || "image/jpeg");
  const out = new Uint8Array(1 + mimeBytes.length + 1 + 1 + 1 + image.length);
  let p = 0;
  out[p++] = 0; // text encoding: ISO-8859-1
  out.set(mimeBytes, p);
  p += mimeBytes.length;
  out[p++] = 0; // mime terminator
  out[p++] = 3; // picture type: cover (front)
  out[p++] = 0; // description terminator (empty)
  out.set(image, p);
  return out;
}

function frameBytes(id: string, body: Uint8Array, version: 3 | 4): Uint8Array {
  const out = new Uint8Array(10 + body.length);
  out.set(te.encode(id), 0);
  out.set(version === 4 ? intToSyncsafe(body.length) : u32bytes(body.length), 4);
  out.set(body, 10);
  return out;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let p = 0;
  for (const part of parts) {
    out.set(part, p);
    p += part.length;
  }
  return out;
}

/**
 * Return a new MP3 buffer with `image` embedded as the front cover.
 * Existing non-APIC frames are preserved; any old APIC is replaced.
 * A file without a tag gains a fresh ID3v2.3 tag.
 */
export function embedMp3Cover(mp3: Uint8Array, image: Uint8Array, mime: string): Uint8Array {
  const tag = parseId3v2(mp3);
  const version: 3 | 4 = tag?.version ?? 3;
  const kept = (tag?.frames ?? []).filter((f) => f.id !== "APIC");
  const parts = kept.map((f) => frameBytes(f.id, f.body, version));
  parts.push(frameBytes("APIC", buildApicBody(image, mime), version));
  let body = concat(parts);
  // Keep the tag at least as large as before so offsets in the wild shift less.
  if (tag && body.length < tag.totalSize - 10) {
    const padded = new Uint8Array(tag.totalSize - 10);
    padded.set(body);
    body = padded;
  }
  const header = new Uint8Array(10);
  header.set(te.encode("ID3"), 0);
  header[3] = version;
  header[4] = 0;
  header[5] = 0;
  header.set(intToSyncsafe(body.length), 6);
  const audio = tag ? mp3.subarray(tag.totalSize) : mp3;
  return concat([header, body, audio]);
}

/** Read the embedded front cover back out, if the file has one. */
export function extractMp3Cover(mp3: Uint8Array): { mime: string; data: Uint8Array } | null {
  let tag: Id3Tag | null;
  try {
    tag = parseId3v2(mp3);
  } catch {
    return null;
  }
  const apic = tag?.frames.find((f) => f.id === "APIC");
  if (!apic) return null;
  const body = apic.body;
  const mimeEnd = body.indexOf(0, 1);
  if (mimeEnd < 0) return null;
  const mime = td.decode(body.subarray(1, mimeEnd)) || "image/jpeg";
  const encoding = body[0]!;
  let p = mimeEnd + 2; // skip picture-type byte
  if (encoding === 1 || encoding === 2) {
    // UTF-16 description: scan for a double zero on an even boundary
    while (p + 1 < body.length && !(body[p] === 0 && body[p + 1] === 0)) p += 2;
    p += 2;
  } else {
    while (p < body.length && body[p] !== 0) p++;
    p += 1;
  }
  if (p >= body.length) return null;
  return { mime, data: body.slice(p) };
}

export const isMp3File = (name: string, mime?: string | null) => /\.mp3$/i.test(name) || mime === "audio/mpeg";
