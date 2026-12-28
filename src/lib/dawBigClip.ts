// 999 Studio (1.111.0) — recordings larger than one file in the account may be (50 MB). A WAV of three and a half minutes in
// 24-bit stereo already is. It goes up as FLAC, which is the same sound in about half the room; the device keeps the WAV.
// Until 1.111.0 such a recording failed, and the song it is in never reached the account at all.

import { encodeFlac } from "./dawFlac.ts";

export interface WavFormat {
  rate: number;
  channels: number;
  bits: number;
  float: boolean;
  /** where the samples are in the file, and how many bytes of them */
  at: number;
  bytes: number;
}

/** Reads a WAV's header. Null when it isn't a WAV this can read. */
export function wavFormat(head: DataView, size: number): WavFormat | null {
  const tag = (o: number) => (o + 4 <= head.byteLength ? String.fromCharCode(head.getUint8(o), head.getUint8(o + 1), head.getUint8(o + 2), head.getUint8(o + 3)) : "");
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let o = 12;
  let fmt: Pick<WavFormat, "rate" | "channels" | "bits" | "float"> | null = null;
  while (o + 8 <= head.byteLength) {
    const id = tag(o);
    const len = head.getUint32(o + 4, true);
    if (id === "fmt " && o + 24 <= head.byteLength) {
      let kind = head.getUint16(o + 8, true);
      // "extensible": the real format is the start of a longer id
      if (kind === 0xfffe && len >= 40 && o + 34 <= head.byteLength) kind = head.getUint16(o + 32, true);
      const bits = head.getUint16(o + 22, true);
      if ((kind !== 1 || (bits !== 16 && bits !== 24 && bits !== 32)) && (kind !== 3 || bits !== 32)) return null;
      fmt = { channels: head.getUint16(o + 10, true), rate: head.getUint32(o + 12, true), bits, float: kind === 3 };
      if (fmt.channels < 1 || fmt.channels > 8 || fmt.rate < 8000 || fmt.rate > 192_000) return null;
    } else if (id === "data") {
      return fmt ? { ...fmt, at: o + 8, bytes: Math.min(len || size, Math.max(0, size - o - 8)) } : null;
    }
    o += 8 + len + (len % 2);
  }
  return null;
}

/** The samples of a stretch of a WAV, at most two channels, into arrays that are there already. */
export function wavSamples(bytes: DataView, f: WavFormat, out: readonly Float32Array[], from: number): number {
  const width = f.bits / 8;
  const step = width * f.channels;
  const frames = Math.floor(bytes.byteLength / step);
  for (let c = 0; c < out.length; c++) {
    const to = out[c];
    let o = c * width;
    for (let i = 0; i < frames; i++, o += step) {
      let v: number;
      if (f.float) v = bytes.getFloat32(o, true);
      else if (f.bits === 16) v = bytes.getInt16(o, true) / 32767;
      else if (f.bits === 24) v = (bytes.getUint8(o) | (bytes.getUint8(o + 1) << 8) | (bytes.getInt8(o + 2) << 16)) / 8388607;
      else v = bytes.getInt32(o, true) / 2147483647;
      to[from + i] = v > 1 ? 1 : v < -1 ? -1 : v;
    }
  }
  return frames;
}

/** Unpacked, a recording takes twice its size or more: past this a phone might not manage. */
const READ_MAX = 160 * 1024 * 1024;

/**
 * The same recording as FLAC, no larger than `max`: with every bit it has, or, where that doesn't fit, in 16 bits, which is
 * what a CD has. Null when it isn't a WAV, is too large to try, or doesn't fit either way. `exact` allows only what can be
 * turned back into the very same recording.
 */
export async function asFlac(blob: Blob, max = Infinity, exact = false): Promise<Blob | null> {
  if (blob.size > READ_MAX) return null;
  const f = wavFormat(new DataView(await blob.slice(0, 1 << 20).arrayBuffer()), blob.size);
  if (!f || (exact && f.bits === 32)) return null;
  const step = (f.bits / 8) * f.channels;
  const frames = Math.floor(f.bytes / step);
  if (frames < 1) return null;
  const channels = Array.from({ length: Math.min(2, f.channels) }, () => new Float32Array(frames));
  const piece = Math.floor((4 << 20) / step);
  for (let at = 0; at < frames; at += piece) {
    const n = Math.min(piece, frames - at);
    wavSamples(new DataView(await blob.slice(f.at + at * step, f.at + (at + n) * step).arrayBuffer()), f, channels, at);
  }
  for (const bits of f.bits === 16 ? ([16] as const) : exact ? ([24] as const) : ([24, 16] as const)) {
    const out = new Blob((await encodeFlac(channels, f.rate, bits)) as BlobPart[], { type: "audio/flac" });
    if (out.size <= max) return out;
  }
  return null;
}

/** What the person is told about one that stays on the device. */
export function tooLargeNote(song: string, bytes: number, count = 1): string {
  const mb = `${Math.round(bytes / 1048576)} MB`;
  return count > 1
    ? `“${song}” is in your account, except ${count} recordings that are larger than one file there may be (50 MB). They play on this device only. To move them, save the song as a project file.`
    : `“${song}” is in your account, except a recording of ${mb}: one file there can be up to 50 MB. It plays on this device only. To move it, save the song as a project file.`;
}
