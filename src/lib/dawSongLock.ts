"use client";

// 999 Studio (1.110.0) — locking a song, opening it, and taking the lock off
// again: the steps around the format in dawLock.ts. The order in them is the
// point. The sealed song is written and read back before anything readable is
// removed, so stopping halfway leaves a song that opens.

import { type DawProject, type DawRegion, projectClipIds, sanitizeProject, uid } from "./daw";
import { asFlac } from "./dawBigClip";
import { clipInCloud, fetchCloudClip } from "./dawCloud";
import { LIVE_STORAGE_OBJECT_MAX } from "./storageLimit";
import { faceDrop } from "./dawFace";
import { clearSnapshots } from "./dawHistory";
import { type LockHead, type LockKind, changeSecret, isSealed, newLock, openClip, openSong, sealClip, sealSong } from "./dawLock";
import { loadTries, writeTries } from "./dawAppLock";
import { dropClips, getClipBlob, getMeta, putClipBlob, setMeta } from "./dawStore";

/** what one file in the account may be, less what the seal adds */
const SEALED_MAX = LIVE_STORAGE_OBJECT_MAX - 4096;

/** A locked song while it is open: the song, and what is needed to seal it again. */
export interface OpenSong {
  id: string;
  project: DawProject;
  head: LockHead;
  key: Uint8Array;
}

export const songFace = (tag: string) => `song.${tag}`;
export const songTries = (tag: string) => loadTries(tag);
export const setSongTries = writeTries;

/** Open a locked record with its key. Throws when it can't be read. */
export async function openRecord(rec: DawProject, key: Uint8Array): Promise<OpenSong> {
  if (!rec.lock) throw new Error("not locked");
  const inside = sanitizeProject(await openSong(rec.lock, key));
  if (!inside) throw new Error("unreadable");
  const { doc: _doc, clips: _clips, ...head } = rec.lock;
  void _doc;
  void _clips;
  // what the list shows is right: it may have been renamed, or be a copy
  return { id: rec.id, head, key, project: { ...inside, lock: undefined, id: rec.id, name: rec.name, createdAt: rec.createdAt, updatedAt: rec.updatedAt } };
}

const renameClips = (p: DawProject, to: ReadonlyMap<string, string>): DawProject => ({
  ...p,
  tracks: p.tracks.map((t) => ({ ...t, regions: t.regions.map((r): DawRegion => (r.type === "audio" && to.has(r.clipId) ? { ...r, clipId: to.get(r.clipId) as string } : r)) })),
});

const same = async (a: Blob, b: Blob): Promise<boolean> => {
  if (a.size !== b.size) return false;
  const [x, y] = await Promise.all([a, b].map(async (v) => new Uint8Array(await crypto.subtle.digest("SHA-256", await v.arrayBuffer()))));
  return x.every((n, i) => n === y[i]);
};

/**
 * Bring every recording of a song onto this device, as it is stored, before its lock changes: one that stays behind would
 * be left readable, or sealed under a key that no longer exists. Returns how many are nowhere to be found. Throws when
 * the account may have one and can't be reached.
 */
export async function gather(p: DawProject, folder: string, onStep: (text: string) => void): Promise<number> {
  const absent: string[] = [];
  for (const id of projectClipIds(p)) {
    if (await getClipBlob(id)) continue;
    onStep("Fetching its recordings…");
    const blob = await fetchCloudClip(folder, id);
    if (blob) await putClipBlob(id, blob);
    else absent.push(id);
  }
  for (const id of absent) {
    if ((await clipInCloud(folder, id)) !== "no") throw new Error("Some of its recordings are only in your Nexus account, and it can’t be reached right now. Check your connection and try again. Nothing was changed.");
  }
  return absent.length;
}

export interface Relocked {
  record: DawProject;
  /** recordings the record no longer uses: to be removed once the record is stored */
  old: string[];
  /** how many recordings could not be found, so they are not protected */
  missing: number;
}

/** Seal a song and its recordings (see gather) under a new key. Nothing is removed yet. */
export async function sealUp(p: DawProject, kind: LockKind, secret: string, onStep: (text: string) => void): Promise<Relocked & { open: OpenSong }> {
  onStep("Making a key…");
  const { lock, key } = await newLock(kind, secret, (f) => onStep(`Making a key… ${Math.round(f * 100)}%`));
  const ids = projectClipIds(p);
  const to = new Map<string, string>();
  let missing = 0;
  for (let i = 0; i < ids.length; i++) {
    onStep(`Encrypting recording ${i + 1} of ${ids.length}…`);
    const blob = await getClipBlob(ids[i]);
    if (!blob) {
      missing += 1;
      continue;
    }
    const id = uid("clp");
    // Sealed, it can't be made smaller any more: one too large for the account becomes a FLAC first, bit for bit the same.
    const keep = blob.size > SEALED_MAX ? ((await asFlac(blob, SEALED_MAX, true).catch(() => null)) ?? blob) : blob;
    const sealed = await sealClip(key, lock.tag, id, keep);
    await putClipBlob(id, sealed);
    const back = await getClipBlob(id);
    if (!back || !(await same(await openClip(key, lock.tag, id, back), keep))) {
      await dropClips([...to.values(), id]);
      throw new Error("One of the recordings couldn’t be encrypted on this device. Nothing was changed.");
    }
    to.set(ids[i], id);
  }
  onStep("Encrypting the song…");
  const song = { ...renameClips(p, to), updatedAt: Math.max(Date.now(), p.updatedAt + 1) };
  const record = await sealSong(lock, key, song);
  const open = await openRecord(record, key).catch(() => null);
  if (!open || JSON.stringify(sanitizeProject(open.project)?.tracks) !== JSON.stringify(sanitizeProject(song)?.tracks)) {
    await dropClips([...to.values()]);
    throw new Error("The song couldn’t be encrypted on this device. Nothing was changed.");
  }
  return { record, open, old: [...to.keys()], missing };
}

/** Take the lock off: the song and its recordings (see gather), readable again under new names. Nothing is removed yet. */
export async function unseal(opened: OpenSong, onStep: (text: string) => void): Promise<Relocked> {
  const ids = projectClipIds(opened.project);
  const to = new Map<string, string>();
  let missing = 0;
  for (let i = 0; i < ids.length; i++) {
    onStep(`Opening recording ${i + 1} of ${ids.length}…`);
    const blob = await getClipBlob(ids[i]);
    if (!blob) {
      missing += 1;
      continue;
    }
    if (!(await isSealed(blob))) continue; // it was missing when the song was locked, and turned up since
    const plain = await openClip(opened.key, opened.head.tag, ids[i], blob).catch(() => null);
    if (!plain) {
      await dropClips([...to.values()]);
      throw new Error("One of the recordings is damaged and couldn’t be opened, so the lock stays on.");
    }
    const id = uid("clp");
    await putClipBlob(id, plain);
    to.set(ids[i], id);
  }
  const record = { ...renameClips(opened.project, to), updatedAt: Math.max(Date.now(), opened.project.updatedAt + 1) };
  delete record.lock;
  return { record, old: [...to.keys()], missing };
}

export async function withNewSecret(rec: DawProject, key: Uint8Array, kind: LockKind, secret: string, onStep: (text: string) => void): Promise<DawProject> {
  if (!rec.lock) throw new Error("not locked");
  const lock = await changeSecret(rec.lock, key, kind, secret, (f) => onStep(`Making a key… ${Math.round(f * 100)}%`));
  return { ...rec, lock, updatedAt: Math.max(Date.now(), rec.updatedAt + 1) };
}

/** What a song leaves behind when its lock changes or it goes: earlier versions of it, the entry behind Face ID, the count of wrong tries. */
export async function forgetTraces(id: string, tag: string | null): Promise<void> {
  clearSnapshots(id);
  if (tag) {
    writeTries(tag, null);
    await setSongFace(tag, false);
    await faceDrop(songFace(tag));
  }
}

// Which songs open with Face ID on this device: the Keychain can't be asked without showing its prompt.
const FACES = "songFaces";
export const songFaces = async (): Promise<string[]> => (await getMeta<string[]>(FACES)) ?? [];
export async function setSongFace(tag: string, on: boolean): Promise<void> {
  const list = (await songFaces()).filter((t) => t !== tag);
  await setMeta(FACES, on ? [...list, tag] : list);
}

// Readable recordings that are still in the account because it could not be reached when the song was locked.
const leftKey = (userId: string) => `lockLeft:${userId}`;
export const leftInAccount = async (userId: string): Promise<string[]> => (await getMeta<string[]>(leftKey(userId))) ?? [];
export const setLeftInAccount = (userId: string, ids: string[]): Promise<void> => setMeta(leftKey(userId), ids);
