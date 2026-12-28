// 999 Studio (1.111.0) — locked songs. A locked song is encrypted, not hidden:
// its notes, mix, lyrics and every recording are sealed with a random 256-bit
// key (AES-256-GCM), and that key is wrapped with one made from the person's
// PIN or password (Argon2id, lib/passCrypto.ts). What is stored on the device,
// synced to the account, written to a project file or put in Nexus Drive is
// the sealed song. Nobody can open it without the PIN or password, Nexus
// included, and nobody can bring it back when that is forgotten.
//
// To everything else a locked song is an ordinary song without tracks that
// carries a `lock`: the list, sync, backups and clean-up handle it unchanged.
// Its recordings are sealed one by one under ids of their own, so a recording
// another song shares stays as it was.
//
// This file is the format and the rules, with no DOM and no storage, so it is
// unit tested. dawStore.ts seals and opens recordings as they are written and
// read while a locked song is open.

import type { DawProject } from "./daw.ts"; // types only: daw.ts imports this file
import { type Kdf, b64, checkKdf, deriveKey, newKdf, newVaultKey, openJson, sealJson, unb64 } from "./passCrypto.ts";

export type LockKind = "pin" | "password";

export interface SongLock {
  v: 1;
  /** which keyboard to ask with */
  kind: LockKind;
  /** random, bound into everything sealed for this song, so parts of two songs can't be swapped */
  tag: string;
  kdf: Kdf;
  /** the song's key, sealed with the key made from the PIN or password */
  wrapped: string;
  /** the song itself, sealed with its key */
  doc: string;
  /** ids of its sealed recordings, so sync and clean-up know what belongs to it */
  clips: string[];
}

/** How slow one guess is: 32 MB of memory, three rounds. About a second or two on a phone. */
export const KDF_SONG = { m: 32768, t: 3, p: 1 } as const;
export const PIN_LENGTH = 6;
export const PASSWORD_MIN = 8;

const B64 = /^[A-Za-z0-9+/=.]+$/;
const ID = /^[A-Za-z0-9_-]{1,80}$/;

/** A stored value → a lock this build can use. Null when it is not one. */
export function readLock(raw: unknown): SongLock | null {
  const r = raw as Partial<SongLock> | null;
  if (!r || typeof r !== "object" || r.v !== 1) return null;
  if (typeof r.tag !== "string" || !ID.test(r.tag) || typeof r.wrapped !== "string" || !B64.test(r.wrapped.replace(/^v1\./, "")) || typeof r.doc !== "string" || !r.doc.startsWith("v1.")) return null;
  let kdf: Kdf;
  try {
    kdf = checkKdf(r.kdf);
  } catch {
    return null;
  }
  return { v: 1, kind: r.kind === "pin" ? "pin" : "password", tag: r.tag, kdf, wrapped: r.wrapped, doc: r.doc, clips: Array.isArray(r.clips) ? [...new Set(r.clips.filter((c): c is string => typeof c === "string" && ID.test(c)))] : [] };
}

/** What is wrong with a new PIN or password, or null when it will do. */
export function secretProblem(kind: LockKind, secret: string): string | null {
  if (kind === "pin") {
    if (!new RegExp(`^\\d{${PIN_LENGTH}}$`).test(secret)) return `A PIN has ${PIN_LENGTH} digits.`;
    if (/^(\d)\1+$/.test(secret) || "01234567890".includes(secret) || "09876543210".includes(secret)) return "That PIN is one of the first anyone would try. Pick another.";
    return null;
  }
  if (secret.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (/^(password|12345678|qwertyui|11111111|iloveyou|abcdefgh)/i.test(secret)) return "That password is one of the first anyone would try. Pick another.";
  return null;
}

const wrapAad = (tag: string) => `999-studio:key:${tag}`;
const docAad = (tag: string) => `999-studio:song:${tag}`;
const clipAad = (tag: string, id: string) => `999-studio:clip:${tag}:${id}`;

const randomTag = () => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 24);

const utf8 = (text: string) => new TextEncoder().encode(text);
const aes = (key: Uint8Array) => globalThis.crypto.subtle.importKey("raw", key as BufferSource, "AES-GCM", false, ["encrypt", "decrypt"]);

/** 12 bytes of nonce, then the sealed bytes. `aad` is what it belongs to: it opens for nothing else. */
async function sealBytes(key: Uint8Array, plain: Uint8Array, aad: string): Promise<Uint8Array> {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await globalThis.crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource, additionalData: utf8(aad) as BufferSource }, await aes(key), plain as BufferSource));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return out;
}
async function openBytes(key: Uint8Array, sealed: Uint8Array, aad: string): Promise<Uint8Array> {
  if (sealed.length < 28) throw new Error("Damaged data");
  return new Uint8Array(await globalThis.crypto.subtle.decrypt({ name: "AES-GCM", iv: sealed.slice(0, 12) as BufferSource, additionalData: utf8(aad) as BufferSource }, await aes(key), sealed.subarray(12) as BufferSource));
}

/** Sealed text can't be made smaller afterwards, so a song is packed first. */
async function through(bytes: Uint8Array, by: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(by as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer());
}
async function packJson(value: unknown): Promise<Uint8Array> {
  const plain = utf8(JSON.stringify(value));
  const packed = typeof CompressionStream === "undefined" ? null : await through(plain, new CompressionStream("deflate")).catch(() => null);
  const body = packed ?? plain;
  const out = new Uint8Array(1 + body.length);
  out[0] = packed ? 1 : 0;
  out.set(body, 1);
  return out;
}
async function unpackJson(bytes: Uint8Array): Promise<unknown> {
  const body = bytes.subarray(1);
  return JSON.parse(new TextDecoder().decode(bytes[0] === 1 ? await through(body, new DecompressionStream("deflate")) : body));
}

export async function wrapKey(key: Uint8Array, tag: string, secret: string, onProgress?: (f: number) => void): Promise<{ kdf: Kdf; wrapped: string }> {
  const kdf = newKdf(KDF_SONG);
  return { kdf, wrapped: await sealJson(await deriveKey(secret, kdf, onProgress), b64(key), wrapAad(tag)) };
}

/** The song's key, or null when the PIN or password is wrong. */
export async function openKey(lock: SongLock, secret: string, onProgress?: (f: number) => void): Promise<Uint8Array | null> {
  const made = await deriveKey(secret, lock.kdf, onProgress);
  try {
    const key = unb64(await openJson<string>(made, lock.wrapped, wrapAad(lock.tag)));
    return key.length === 32 ? key : null;
  } catch {
    return null;
  }
}

/** Does this key open this song? (a key kept behind Face ID may be from an earlier lock) */
export async function keyFits(lock: SongLock, key: Uint8Array): Promise<boolean> {
  return openSong(lock, key).then(
    () => true,
    () => false,
  );
}

export type LockHead = Omit<SongLock, "doc" | "clips">;

/** Start a lock: a new key, wrapped with the PIN or password. The song is put in with sealSong. */
export async function newLock(kind: LockKind, secret: string, onProgress?: (f: number) => void): Promise<{ lock: LockHead; key: Uint8Array }> {
  const key = newVaultKey();
  const tag = randomTag();
  return { key, lock: { v: 1, kind, tag, ...(await wrapKey(key, tag, secret, onProgress)) } };
}

/** The same song and key behind another PIN or password. Copies made before still open with the old one. */
export async function changeSecret(lock: SongLock, key: Uint8Array, kind: LockKind, secret: string, onProgress?: (f: number) => void): Promise<SongLock> {
  return { ...lock, kind, ...(await wrapKey(key, lock.tag, secret, onProgress)) };
}

/** The record that is stored for a locked song: its name, tempo and key for the list, everything else sealed. */
export async function sealSong(lock: LockHead, key: Uint8Array, song: DawProject): Promise<DawProject> {
  const plain = { ...song };
  delete plain.lock;
  const clips = new Set<string>();
  for (const t of plain.tracks) for (const r of t.regions) if (r.type === "audio") clips.add(r.clipId);
  const doc = `v1.${b64(await sealBytes(key, await packJson(plain), docAad(lock.tag)))}`;
  return {
    version: 2,
    id: song.id,
    name: song.name,
    bpm: song.bpm,
    root: song.root,
    scale: song.scale,
    beatsPerBar: song.beatsPerBar,
    lengthBars: song.lengthBars,
    loop: { on: false, start: 0, end: 16 },
    metronome: false,
    countIn: false,
    master: { ...song.master },
    tracks: [],
    lyrics: "",
    sections: [],
    createdAt: song.createdAt,
    updatedAt: song.updatedAt,
    lock: { v: 1, kind: lock.kind, tag: lock.tag, kdf: lock.kdf, wrapped: lock.wrapped, doc, clips: [...clips] },
  };
}

/** The song inside. Throws when the key is not its key, or the song was tampered with. Not cleaned up yet: sanitizeProject does that. */
export async function openSong(lock: Pick<SongLock, "doc" | "tag">, key: Uint8Array): Promise<unknown> {
  return unpackJson(await openBytes(key, unb64(lock.doc.slice(3)), docAad(lock.tag)));
}

// ---------------------------------------------------------------------------
// Recordings: "999SEAL1", then the sealed type and sound.

const MAGIC = utf8("999SEAL1");
export const SEALED_MIME = "application/octet-stream";

export async function isSealed(blob: Blob): Promise<boolean> {
  if (blob.size < MAGIC.length + 28) return false;
  const head = new Uint8Array(await blob.slice(0, MAGIC.length).arrayBuffer());
  return MAGIC.every((b, i) => head[i] === b);
}

export async function sealClip(key: Uint8Array, tag: string, id: string, blob: Blob): Promise<Blob> {
  const type = utf8((blob.type || "").slice(0, 100));
  const sound = new Uint8Array(await blob.arrayBuffer());
  const plain = new Uint8Array(1 + type.length + sound.length);
  plain[0] = type.length;
  plain.set(type, 1);
  plain.set(sound, 1 + type.length);
  return new Blob([MAGIC as BlobPart, (await sealBytes(key, plain, clipAad(tag, id))) as BlobPart], { type: SEALED_MIME });
}

/** The recording inside. Throws when the key is wrong, it belongs to another song or id, or a byte of it changed. */
export async function openClip(key: Uint8Array, tag: string, id: string, blob: Blob): Promise<Blob> {
  const plain = await openBytes(key, new Uint8Array(await blob.slice(MAGIC.length).arrayBuffer()), clipAad(tag, id));
  const n = plain[0];
  return new Blob([plain.subarray(1 + n) as BlobPart], { type: new TextDecoder().decode(plain.subarray(1, 1 + n)) });
}

// ---------------------------------------------------------------------------
// Wrong tries, for a song and for the lock of the app: the more, the longer the wait.

export interface Tries {
  n: number;
  at: number;
}

/** Milliseconds until the next try is allowed: free up to 5, then 30 s, 1, 2, 4… minutes, at most an hour. */
export function waitLeft(t: Tries | null | undefined, now: number): number {
  if (!t || t.n < 5) return 0;
  const wait = Math.min(3600_000, 30_000 * 2 ** (t.n - 5));
  return Math.max(0, Math.min(wait, t.at + wait - now));
}

export const waitText = (ms: number) => (ms >= 90_000 ? `${Math.ceil(ms / 60_000)} minutes` : `${Math.ceil(ms / 1000)} seconds`);

export function readTries(raw: string | null | undefined): Tries | null {
  try {
    const t = JSON.parse(raw ?? "null") as Tries | null;
    return t && Number.isInteger(t.n) && t.n > 0 && Number.isFinite(t.at) ? { n: Math.min(t.n, 1000), at: t.at } : null;
  } catch {
    return null;
  }
}
