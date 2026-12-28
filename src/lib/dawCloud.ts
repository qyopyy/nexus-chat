"use client";

// 999 Studio — cloud layer (2.0): the Supabase side of cross-device sync
// through the signed-in Nexus account, and publishing a mixdown to Cutroom.
//
// Sync is optional and probes for its table first: until the
// 20270107000000_daw_cloud_projects migration is applied, cloudStatus()
// is "off" and the studio behaves exactly as a device-local app. The sync
// rules themselves live in dawSync.ts (no Supabase in there, unit tested
// with two fake devices and a fake cloud); this file is only the adapter.
// Sharing — presets and working on a song together — is in dawShare.ts.

import { errorText, isConfigured, supabase } from "@/lib/supabase";
import { type DawProject, projectClipIds, sanitizeProject as sanitize, unwrapStored, wrapStored } from "@/lib/daw";
import { getClipBlob, getMeta, putClipBlob, setMeta } from "@/lib/dawStore";
import { LIVE_STORAGE_OBJECT_MAX } from "@/lib/storageLimit";
import { type CloudProbe, type CloudRemote, type RemoteInfo, classifyProbe } from "@/lib/dawSync";

/** A row of the account → its song, whether or not it is wrapped (daw.wrapStored). */
export const sanitizeProject = (raw: unknown) => sanitize(unwrapStored(raw));

const TABLE = "daw_projects";
const BUCKET = "daw-audio";
const AUDIO_TYPES = new Set([
  "audio/wav", "audio/x-wav", "audio/wave", "audio/vnd.wave", "audio/mpeg", "audio/mp3", "audio/mp4", "audio/x-m4a",
  "audio/aac", "audio/ogg", "audio/flac", "audio/x-flac", "audio/webm", "audio/aiff", "audio/x-aiff", "video/mp4",
]);

let probe: { state: CloudProbe; at: number } | null = null;
const hintKey = (userId: string) => `daw999.cloud.${userId}`;
const syncKey = (userId: string) => `daw999.sync.${userId}`;

/**
 * Is there an account behind the studio right now? Without one (1.110.0: it
 * can be used without signing in) nothing here asks the network anything:
 * every status is "off", which every screen already knows how to be.
 */
let signedIn = true;
export function setSignedIn(on: boolean): void {
  signedIn = on;
}
export const isSignedIn = () => signedIn && isConfigured;

/** The person's own switch (1.110.0): keep this device's songs in step with the account? On until they turn it off. */
export function syncAllowed(userId: string): boolean {
  try {
    return localStorage.getItem(syncKey(userId)) !== "0";
  } catch {
    return true;
  }
}
export function setSyncAllowed(userId: string, on: boolean): void {
  try {
    if (on) localStorage.removeItem(syncKey(userId));
    else localStorage.setItem(syncKey(userId), "0");
  } catch {
    /* ignore */
  }
}

/** Ask (or remember) whether the projects table answers. */
async function probeCloud(force: boolean): Promise<CloudProbe> {
  if (!isSignedIn()) return "off";
  const keep = probe ? (probe.state === "on" ? Number.POSITIVE_INFINITY : probe.state === "off" ? 5 * 60_000 : 20_000) : 0;
  if (!force && probe && Date.now() - probe.at < keep) return probe.state;
  let state: CloudProbe;
  try {
    // No automatic retries here: when nobody answers, say so now and ask again later.
    const { error, status } = await supabase.from(TABLE).select("id").limit(1).retry(false);
    state = classifyProbe(!!error, status, (error as { code?: string } | null)?.code ?? "");
  } catch {
    state = "unreachable";
  }
  probe = { state, at: Date.now() };
  return state;
}

/** Does the cloud answer at all, whether or not this device syncs with it? A song that is shared is worked on live either way. */
export const cloudAnswers = (force = false): Promise<CloudProbe> => probeCloud(force);

/**
 * Is cloud sync there for this deployment? "on" once the table answers,
 * "off" while it doesn't exist (or the person switched sync off here),
 * "unreachable" when nobody answered. An "on" is remembered for the
 * session; the others are asked again soon.
 */
export async function cloudStatus(userId: string, force = false): Promise<CloudProbe> {
  if (!syncAllowed(userId)) return "off";
  const state = await probeCloud(force);
  try {
    if (state === "on") localStorage.setItem(hintKey(userId), "1");
    else if (state === "off") localStorage.removeItem(hintKey(userId));
  } catch {
    /* ignore */
  }
  return state;
}

let sharingProbe: { state: CloudProbe; at: number } | null = null;

/**
 * Are presets in the cloud, sharing and working on a song together there
 * for this deployment (the 20270108000000_daw_sharing migration)? Same
 * three answers as cloudStatus; until it is "on" presets stay on the device
 * and the Share buttons say what is missing.
 */
export async function sharingStatus(force = false): Promise<CloudProbe> {
  if (!isSignedIn()) return "off";
  const keep = sharingProbe ? (sharingProbe.state === "on" ? Number.POSITIVE_INFINITY : sharingProbe.state === "off" ? 5 * 60_000 : 20_000) : 0;
  if (!force && sharingProbe && Date.now() - sharingProbe.at < keep) return sharingProbe.state;
  let state: CloudProbe;
  try {
    const { error, status } = await supabase.from("daw_presets").select("id").limit(1).retry(false);
    state = classifyProbe(!!error, status, (error as { code?: string } | null)?.code ?? "");
  } catch {
    state = "unreachable";
  }
  sharingProbe = { state, at: Date.now() };
  return state;
}

let codesProbe: { state: CloudProbe; at: number } | null = null;

/**
 * Are six-digit join codes there for this deployment (the
 * 20270109000000_daw_join_codes migration)? It comes after sharing, so a
 * deployment can have sharing without codes; then the share sheet offers
 * friends and the link and says what the code is waiting for.
 */
export async function codesStatus(force = false): Promise<CloudProbe> {
  if (!isSignedIn()) return "off";
  const keep = codesProbe ? (codesProbe.state === "on" ? Number.POSITIVE_INFINITY : codesProbe.state === "off" ? 5 * 60_000 : 20_000) : 0;
  if (!force && codesProbe && Date.now() - codesProbe.at < keep) return codesProbe.state;
  let state: CloudProbe;
  try {
    const { error, status } = await supabase.from("daw_join_codes").select("code").limit(1).retry(false);
    state = classifyProbe(!!error, status, (error as { code?: string } | null)?.code ?? "");
  } catch {
    state = "unreachable";
  }
  codesProbe = { state, at: Date.now() };
  return state;
}

/** True when this account has synced on this device before: then no answer means offline, not "no cloud". */
export function cloudExpected(userId: string): boolean {
  if (!signedIn || !syncAllowed(userId)) return false;
  try {
    return localStorage.getItem(hintKey(userId)) === "1";
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// One cloud job at a time per tab. Two uploads of the same project must
// never interleave: the bookkeeping of "what this device last saw" would
// end up describing a version the cloud doesn't hold.

let chain: Promise<unknown> = Promise.resolve();

export function serial<T>(job: () => Promise<T>): Promise<T> {
  const run = chain.then(job, job);
  chain = run.catch(() => undefined);
  return run;
}

// ---------------------------------------------------------------------------
// Bookkeeping kept on the device, per account

const clipKey = (userId: string) => `cloudClips:${userId}`;
const syncedKey = (userId: string) => `cloudSynced:${userId}`;

export async function getSynced(userId: string): Promise<Record<string, number>> {
  return (await getMeta<Record<string, number>>(syncedKey(userId))) ?? {};
}

export async function markSynced(userId: string, id: string, updatedAt: number | null): Promise<void> {
  const map = await getSynced(userId);
  if (updatedAt === null) delete map[id];
  else map[id] = updatedAt;
  await setMeta(syncedKey(userId), map);
}

/** Kept per limit: the day files may be larger, they are tried again. */
const bigKey = (folder: string) => `clipsTooLarge:${folder}:${LIVE_STORAGE_OBJECT_MAX}`;
let stayed: { id: string; bytes: number }[] = [];
/** The recordings that turned out too large for the account since this was last asked, to tell the person. */
export function takeTooLarge(): { id: string; bytes: number }[] {
  const out = stayed;
  stayed = [];
  return out;
}

/** What goes up for a recording: itself, or a lossless FLAC of it when it is larger than one file may be. Null when that is too large as well. */
async function sendable(blob: Blob): Promise<Blob | null> {
  if (blob.size <= LIVE_STORAGE_OBJECT_MAX) return blob;
  const { asFlac } = await import("./dawBigClip");
  return asFlac(blob, LIVE_STORAGE_OBJECT_MAX).catch(() => null);
}
/** The storage's answer to a file that is larger than it takes. */
const isTooLarge = (error: unknown): boolean => {
  const e = error as { statusCode?: string | number; status?: number; message?: string };
  return String(e.statusCode ?? e.status ?? "") === "413" || /maximum allowed size|payload too large|entity too large/i.test(e.message ?? "");
};

/**
 * Send the recordings this device holds to a folder of the audio bucket:
 * the account's own, or — for a song someone shared — its owner's, where a
 * collaborator may add files but never replace one. One that is too large
 * stays here, and doesn't keep the song it is in from syncing (1.110.0).
 */
export async function uploadClips(folder: string, ids: string[], replace = true): Promise<void> {
  if (ids.length === 0) return;
  const done = new Set((await getMeta<string[]>(clipKey(folder))) ?? []);
  const big = (await getMeta<Record<string, number>>(bigKey(folder))) ?? {};
  const stays = async (id: string, bytes: number) => {
    big[id] = bytes;
    stayed.push({ id, bytes });
    await setMeta(bigKey(folder), big);
  };
  let changed = false;
  try {
    for (const id of ids) {
      if (done.has(id) || big[id]) continue;
      const blob = await getClipBlob(id); // one of a locked song goes up sealed
      if (!blob) continue; // not on this device — it either came from the cloud or is gone; nothing to send
      const send = await sendable(blob);
      if (!send) {
        await stays(id, blob.size);
        continue;
      }
      const type = AUDIO_TYPES.has(send.type) ? send.type : "application/octet-stream";
      const body = send.type === type ? send : send.slice(0, send.size, type);
      const { error } = await supabase.storage.from(BUCKET).upload(`${folder}/${id}`, body, { contentType: type, upsert: replace, cacheControl: "31536000" });
      if (error && isTooLarge(error)) {
        await stays(id, blob.size);
        continue;
      }
      if (error && !(!replace && isAlreadyThere(error))) throw new Error(errorText(error));
      done.add(id);
      changed = true;
    }
  } finally {
    if (changed) await setMeta(clipKey(folder), [...done]);
  }
}

/** The storage API's answer to uploading a file that exists (clip ids are random, so that file is this very take). */
function isAlreadyThere(error: unknown): boolean {
  const e = error as { statusCode?: string | number; status?: number; error?: string; message?: string };
  return String(e.statusCode ?? e.status ?? "") === "409" || e.error === "Duplicate" || /already exists|duplicate/i.test(e.message ?? "");
}

/** The account's projects that other people are working on. */
async function sharedIds(userId: string, only?: string): Promise<Set<string>> {
  if ((await sharingStatus()) !== "on") return new Set();
  let q = supabase.from("daw_project_members").select("project_id").eq("owner_id", userId);
  if (only !== undefined) q = q.eq("project_id", only).limit(1);
  const { data, error } = await q;
  if (error) throw new Error(errorText(error));
  return new Set(((data ?? []) as { project_id: string }[]).map((r) => r.project_id));
}

interface Row {
  id: string;
  updated_ms: number | string;
  deleted_at: string | null;
}

const toInfo = (r: Row): RemoteInfo => ({ id: r.id, updatedMs: Number(r.updated_ms) || 0, deleted: !!r.deleted_at });

/** Every recording the account's songs in the cloud point at. */
export async function clipsInUse(userId: string): Promise<Set<string>> {
  const { data, error } = await supabase.from(TABLE).select("data").eq("owner_id", userId).is("deleted_at", null);
  if (error) throw new Error(errorText(error));
  const used = new Set<string>();
  for (const row of (data ?? []) as { data: unknown }[]) {
    const p = sanitizeProject(row.data);
    // a song that can't be read may own any of them: remove nothing rather than guess
    if (!p) throw new Error("One of your songs couldn’t be read, so no recordings were removed.");
    for (const id of projectClipIds(p)) used.add(id);
  }
  return used;
}

/** Remove recordings from the account's folder, and forget that this device sent them. */
export async function removeCloudClips(userId: string, ids: readonly string[]): Promise<void> {
  for (let i = 0; i < ids.length; i += 100) {
    const { error } = await supabase.storage.from(BUCKET).remove(ids.slice(i, i + 100).map((id) => `${userId}/${id}`));
    if (error) throw new Error(errorText(error));
  }
  await forgetSent(userId, ids);
}

/** These recordings left the account (or may have, with a song deleted elsewhere): the next song that uses one sends it again. */
export async function forgetSent(folder: string, ids: readonly string[]): Promise<void> {
  const sent = await getMeta<string[]>(clipKey(folder));
  if (!sent?.length) return;
  const gone = new Set(ids);
  const left = sent.filter((id) => !gone.has(id));
  if (left.length !== sent.length) await setMeta(clipKey(folder), left);
}

/** The signed-in account's projects in Supabase, as the sync engine sees them. */
export function cloudRemote(userId: string): CloudRemote<DawProject> {
  const mine = () => supabase.from(TABLE);
  /** songs last seen with a delete marker: their recordings were removed with them */
  const deleted = new Set<string>();
  const seen = (r: Row) => {
    if (r.deleted_at) deleted.add(r.id);
    else deleted.delete(r.id);
  };
  return {
    async list() {
      const { data, error } = await mine().select("id, updated_ms, deleted_at").eq("owner_id", userId);
      if (error) throw new Error(errorText(error));
      for (const r of (data ?? []) as Row[]) seen(r);
      const shared = await sharedIds(userId);
      return ((data ?? []) as Row[]).map((r) => ({ ...toInfo(r), shared: shared.has(r.id) }));
    },
    async info(id) {
      const { data, error } = await mine().select("id, updated_ms, deleted_at").eq("owner_id", userId).eq("id", id).maybeSingle();
      if (error) throw new Error(errorText(error));
      if (!data) return null;
      seen(data as Row);
      return { ...toInfo(data as Row), shared: (await sharedIds(userId, id)).has(id) };
    },
    async get(id) {
      const { data, error } = await mine().select("data, updated_ms, deleted_at").eq("owner_id", userId).eq("id", id).maybeSingle();
      if (error) throw new Error(errorText(error));
      const row = data as { data: unknown; updated_ms: number | string; deleted_at: string | null } | null;
      if (!row || row.deleted_at) return null;
      const p = sanitizeProject(row.data);
      if (!p) return null;
      return { ...p, id, updatedAt: Number(row.updated_ms) || p.updatedAt };
    },
    async put(p) {
      // A song that was deleted elsewhere but worked on here comes back, and its recordings with it.
      if (deleted.has(p.id)) await forgetSent(userId, projectClipIds(p));
      await uploadClips(userId, projectClipIds(p)); // recordings first: a project row never points at audio the cloud doesn't have
      const { error } = await mine().upsert({ owner_id: userId, id: p.id, name: p.name.slice(0, 120), data: wrapStored(p), updated_ms: p.updatedAt, deleted_at: null }, { onConflict: "owner_id,id" });
      if (error) throw new Error(errorText(error));
      deleted.delete(p.id);
    },
    async tombstone(id, at) {
      const before = await mine().select("data").eq("owner_id", userId).eq("id", id).maybeSingle();
      const { error } = await mine().upsert({ owner_id: userId, id, name: "", data: {}, updated_ms: at, deleted_at: new Date(at).toISOString() }, { onConflict: "owner_id,id" });
      if (error) throw new Error(errorText(error));
      deleted.add(id);
      // Deleting a song deletes its recordings from the account too (1.110.0; they used to stay in storage), except
      // the ones another of the account's songs still uses, such as a duplicate of this one.
      const song = sanitizeProject((before.data as { data?: unknown } | null)?.data);
      const its = song ? projectClipIds(song) : [];
      if (!its.length) return;
      try {
        const used = await clipsInUse(userId);
        await removeCloudClips(
          userId,
          its.filter((clip) => !used.has(clip)),
        );
      } catch {
        /* the song is deleted; what is left of it shows under Privacy and security, where it can be removed */
      }
    },
  };
}

/**
 * A recording that isn't on this device: try the cloud copy. Null when it isn't there either.
 * @param folder whose folder of the audio bucket to look in: the account's own, or the owner's for a shared song
 */
export async function fetchCloudClip(folder: string, clipId: string): Promise<Blob | null> {
  if (!folder || (await probeCloud(false)) !== "on") return null;
  try {
    const { data, error } = await supabase.storage.from(BUCKET).download(`${folder}/${clipId}`);
    if (error || !data) return null;
    const done = new Set((await getMeta<string[]>(clipKey(folder))) ?? []);
    if (!done.has(clipId)) {
      done.add(clipId);
      await setMeta(clipKey(folder), [...done]);
    }
    return data;
  } catch {
    return null;
  }
}

/**
 * Where a project file or a backup gets its recordings (1.110.0): this device, or else the account's folder, and then they
 * stay here. A song made on another device and not opened on this one yet used to be packed without them.
 */
export const clipsFrom =
  (folder: string) =>
  async (id: string): Promise<Blob | null> => {
    const here = await getClipBlob(id);
    if (here) return here;
    const theirs = await fetchCloudClip(folder, id);
    if (theirs) await putClipBlob(id, theirs).catch(() => undefined);
    return theirs;
  };

/** What is said about recordings that a file had to do without. */
export const leftOutNote = (gone: number, file: string): string =>
  `${gone === 1 ? "One recording is" : `${gone} recordings are`} not in the ${file}: ${gone === 1 ? "it isn’t" : "they aren’t"} on this device${isSignedIn() ? `, and your account couldn’t send ${gone === 1 ? "it" : "them"}` : ""}.`;

/** Is a recording in the account? "unknown" when that couldn't be asked. Without an account there is nowhere else it could be. */
export async function clipInCloud(folder: string, clipId: string): Promise<"yes" | "no" | "unknown"> {
  const state = folder ? await probeCloud(true) : "off";
  if (state === "off") return "no";
  if (state !== "on") return "unknown";
  try {
    const { data, error } = await supabase.storage.from(BUCKET).list(folder, { search: clipId, limit: 100 });
    if (error || !data) return "unknown";
    return data.some((f) => f.name === clipId) ? "yes" : "no";
  } catch {
    return "unknown";
  }
}

// ---------------------------------------------------------------------------
// Publish a mixdown to Cutroom (the Nexus music space) and get a share link

export interface PublishResult {
  projectId: string;
  /** public listen link, or null when the link couldn't be created (the track is still in Cutroom) */
  shareUrl: string | null;
}

export async function publishToCutroom(userId: string, title: string, audio: Blob, ext: string, mime: string, durationSec: number): Promise<PublishResult> {
  if (!isConfigured) throw new Error("Nexus isn't configured on this deployment.");
  const cleanTitle = title.trim().slice(0, 120) || "999 Studio mixdown";
  const { data: created, error: e1 } = await supabase.from("untitled_projects").insert({ owner_id: userId, title: cleanTitle }).select("id").single();
  const projectId = (created as { id: string } | null)?.id;
  if (e1 || !projectId) throw new Error(errorText(e1) || "Cutroom didn't accept the project.");
  const trackId = crypto.randomUUID();
  const path = `${userId}/${projectId}/${trackId}.${ext}`;
  const undo = async (removeFile: boolean) => {
    if (removeFile) await supabase.storage.from("untitled").remove([path]);
    await supabase.from("untitled_projects").delete().eq("id", projectId).eq("owner_id", userId);
  };
  const up = await supabase.storage.from("untitled").upload(path, audio, { contentType: mime, upsert: true, cacheControl: "3600" });
  if (up.error) {
    await undo(false).catch(() => undefined);
    throw new Error(errorText(up.error));
  }
  const { error: e2 } = await supabase.from("untitled_tracks").insert({
    id: trackId,
    project_id: projectId,
    owner_id: userId,
    title: cleanTitle,
    path,
    mime,
    bytes: audio.size,
    duration: Number.isFinite(durationSec) ? durationSec : null,
    position: 1,
    folder: null,
    version: 1,
  });
  if (e2) {
    await undo(true).catch(() => undefined);
    throw new Error(errorText(e2));
  }
  let shareUrl: string | null = null;
  try {
    const { data: share, error: e3 } = await supabase.rpc("untitled_share_create", { p_project: projectId, p_permission: "listen", p_password: null, p_expires: null, p_label: "999 Studio" });
    const token = (share as { token?: string } | null)?.token;
    if (!e3 && token) shareUrl = `${window.location.origin}/t/${token}`;
  } catch {
    shareUrl = null;
  }
  return { projectId, shareUrl };
}
