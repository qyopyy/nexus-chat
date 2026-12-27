"use client";

// 999 Studio and Nexus Drive (1.110.0) — the network side. The rules (folders,
// names, which file is which song's copy, what fits) are in dawDriveRules.ts.
//
// A file is stored exactly as the studio made it: the Drive app's own uploader
// turns audio over 50 MB into an MP3 on its way up, which is the last thing a
// WAV master should meet, so the studio does not go through it. It says that
// the file is too large instead, before the song is rendered where it can.

import { errorText, supabase } from "@/lib/supabase";
import { type DriveEntry, type DriveWhat, DRIVE_FILE_MAX, DRIVE_FOLDER, DRIVE_KIND, copiesOf, driveEntry, drivePath, freeDriveName, songNote, tooLargeText } from "@/lib/dawDriveRules";
import { authHeaders, resumableEndpoint, xhrTransport } from "@/lib/driveNet";
import { TusAbort, TusFatal, tusUpload } from "@/lib/driveTus";
import { formatStorageSize, isStorageSizeError } from "@/lib/storageLimit";
import { beginUploadBusy } from "@/lib/updateGate";

const BUCKET = "user-vault";
const COLUMNS = "id,name,folder,bytes,mime,path,note,created_at,duration_ms";

/** Something went wrong with Drive, in words for the person. */
export class DriveError extends Error {
  /** the file is over what Drive takes */
  tooLarge: boolean;
  constructor(message: string, tooLarge = false) {
    super(message);
    this.name = "DriveError";
    this.tooLarge = tooLarge;
  }
}

/** The person pressed Cancel. */
export const isDriveCancel = (e: unknown) => e instanceof TusAbort || (e as { name?: string } | null)?.name === "AbortError";

const OFFLINE = "No answer from Nexus Drive. Check your connection and try again.";
const isNetwork = (e: unknown) => /failed to fetch|load failed|networkerror|fetch failed/i.test(errorText(e));

function driveFail(error: unknown, fallback: string): never {
  if (isDriveCancel(error)) throw error;
  if (error instanceof DriveError) throw error;
  if (isNetwork(error) || (error instanceof TusFatal && error.status === 0)) throw new DriveError(OFFLINE);
  const e = error as { code?: string; message?: string } | null;
  // raised on purpose by the database (out of space…): written for people
  if (e?.code === "P0001" && e.message) throw new DriveError(e.message);
  throw new DriveError(fallback);
}

/** Everything in the person's Drive that is not in the Trash, newest first. */
export async function listDrive(userId: string): Promise<DriveEntry[]> {
  const { data, error } = await supabase.from("vault_files").select(COLUMNS).eq("owner_id", userId).is("deleted_at", null).order("created_at", { ascending: false }).limit(2000);
  if (error) driveFail(error, "Your Nexus Drive couldn’t be read. Try again in a moment.");
  return ((data ?? []) as unknown[]).map(driveEntry).filter((f): f is DriveEntry => !!f);
}

/** One file of the person's Drive. Null when it is gone, in the Trash, or not theirs. */
export async function driveFile(userId: string, fileId: string): Promise<DriveEntry | null> {
  const { data, error } = await supabase.from("vault_files").select(COLUMNS).eq("owner_id", userId).eq("id", fileId).is("deleted_at", null).limit(1);
  if (error) driveFail(error, "Your Nexus Drive couldn’t be read. Try again in a moment.");
  return driveEntry(((data ?? []) as unknown[])[0]);
}

/** The copies of one song in the person's Drive, newest first. */
export async function songCopies(userId: string, songId: string): Promise<DriveEntry[]> {
  const like = `999 Studio song ${songId.replace(/[\\%_]/g, "\\$&")}, version %`;
  const { data, error } = await supabase.from("vault_files").select(COLUMNS).eq("owner_id", userId).is("deleted_at", null).like("note", like).order("created_at", { ascending: false }).limit(50);
  if (error) driveFail(error, "Your Nexus Drive couldn’t be read. Try again in a moment.");
  return copiesOf(
    ((data ?? []) as unknown[]).map(driveEntry).filter((f): f is DriveEntry => !!f),
    songId,
  );
}

export interface DriveSave {
  userId: string;
  blob: Blob;
  name: string;
  what: DriveWhat;
  /** a song's project file: the copy already in Drive is replaced (it goes to the Trash) */
  song?: { id: string; version: number };
  /** shown in Drive next to the file */
  title?: string;
  seconds?: number;
  signal?: AbortSignal;
  onProgress?: (sent: number, total: number) => void;
}

export interface DriveSaved {
  file: DriveEntry;
  /** earlier copies of the song that went to the Trash */
  replaced: number;
}

/** Put a file into the person's Drive, exactly as it is. */
export async function saveToDrive(job: DriveSave): Promise<DriveSaved> {
  const { userId, blob, what } = job;
  if (blob.size > DRIVE_FILE_MAX) throw new DriveError(tooLargeText(job.name, blob.size, what), true);
  const folder = DRIVE_FOLDER[what];
  const free = beginUploadBusy(); // Nexus never reloads itself under an upload
  try {
    // What is there already: for a free name, and for the song's earlier copy.
    const here = await inFolder(userId, folder);
    const earlier = job.song ? await songCopies(userId, job.song.id) : [];
    const gone = new Set(earlier.map((f) => f.id));
    const name = freeDriveName(
      job.name.slice(0, 280),
      here.filter((f) => !gone.has(f.id)),
      folder,
    );
    await roomFor(blob.size);
    if (job.signal?.aborted) throw new TusAbort();

    const id = crypto.randomUUID();
    const path = drivePath(userId, id, name);
    const mime = blob.type || "application/octet-stream";
    await tusUpload({
      endpoint: resumableEndpoint(),
      file: blob,
      bucket: BUCKET,
      objectName: path,
      contentType: mime,
      headers: authHeaders,
      transport: xhrTransport,
      signal: job.signal,
      onProgress: job.onProgress,
    }).catch((e: unknown) => {
      if (isStorageSizeError(e) || (e instanceof TusFatal && e.status === 413)) throw new DriveError(tooLargeText(name, blob.size, what), true);
      driveFail(e, "The upload didn’t finish. Try again.");
    });

    // Every byte is there: now it may show up in Drive. Tried again on a hiccup, so a finished upload is not thrown away over one.
    const row = {
      id,
      owner_id: userId,
      path,
      name,
      mime,
      bytes: blob.size,
      folder,
      kind: DRIVE_KIND[what],
      note: job.song ? songNote(job.song.id, job.song.version) : "Saved from 999 Studio",
      title: job.title?.trim().slice(0, 200) || null,
      duration_ms: job.seconds && Number.isFinite(job.seconds) ? Math.round(job.seconds * 1000) : null,
    };
    let saved: DriveEntry | null = null;
    let last: unknown = null;
    for (let i = 0; i < 3 && !saved; i++) {
      if (i > 0) await new Promise((r) => setTimeout(r, i * 1200));
      const { data, error } = await supabase.from("vault_files").insert(row).select(COLUMNS).single();
      if (!error) saved = driveEntry(data);
      else {
        last = error;
        // the first try landed and only its answer was lost
        if ((error as { code?: string }).code === "23505") saved = await driveFile(userId, id).catch(() => null);
        else if ((error as { code?: string }).code) break; // a real no (out of space, banned…): asking again won't change it
      }
    }
    if (!saved) {
      await supabase.storage.from(BUCKET).remove([path]);
      driveFail(last, "The file was uploaded but Drive didn’t take it. Try again.");
    }

    // The new copy is safe: the one it replaces goes to the Trash (30 days to restore it).
    let replaced = 0;
    if (gone.size) {
      const now = new Date().toISOString();
      const { error } = await supabase
        .from("vault_files")
        .update({ deleted_at: now, updated_at: now })
        .eq("owner_id", userId)
        .in("id", [...gone]);
      if (!error) replaced = gone.size;
    }
    return { file: saved, replaced };
  } catch (e) {
    return driveFail(e, "That couldn’t be saved to Nexus Drive. Try again.");
  } finally {
    free();
  }
}

async function inFolder(userId: string, folder: string): Promise<DriveEntry[]> {
  const { data, error } = await supabase.from("vault_files").select(COLUMNS).eq("owner_id", userId).eq("folder", folder).is("deleted_at", null).limit(2000);
  if (error) driveFail(error, "Your Nexus Drive couldn’t be read. Try again in a moment.");
  return ((data ?? []) as unknown[]).map(driveEntry).filter((f): f is DriveEntry => !!f);
}

/** Is there room? Asked before a byte moves; the database has the last word when the file is registered. */
async function roomFor(bytes: number): Promise<void> {
  const { data, error } = await supabase.rpc("vault_usage");
  if (error) return; // it is only a courtesy
  const u = (data ?? {}) as { used?: number; limit?: number };
  if (typeof u.used !== "number" || typeof u.limit !== "number") return;
  const left = u.limit - u.used;
  if (bytes > left) throw new DriveError(`Your Nexus Drive has ${formatStorageSize(Math.max(0, left))} left, and this file is ${formatStorageSize(bytes)}.`);
}

/** Bring a file from Drive onto this device. */
export async function fetchFromDrive(file: DriveEntry, opts: { signal?: AbortSignal; onProgress?: (got: number, total: number) => void } = {}): Promise<File> {
  try {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(file.path, 600);
    if (error || !data?.signedUrl) throw error ?? new DriveError(`“${file.name}” couldn’t be opened from Nexus Drive.`);
    const res = await fetch(data.signedUrl, { signal: opts.signal, cache: "no-store" });
    if (!res.ok) throw new DriveError(res.status === 404 || res.status === 400 ? `“${file.name}” is not in Nexus Drive any more.` : `“${file.name}” couldn’t be downloaded from Nexus Drive (${res.status}).`);
    const type = file.mime || res.headers.get("content-type") || "application/octet-stream";
    const total = Number(res.headers.get("content-length")) || file.bytes;
    if (!res.body || !opts.onProgress) return new File([await res.blob()], file.name, { type });
    const reader = res.body.getReader();
    const parts: BlobPart[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value as BlobPart);
      got += value.length;
      opts.onProgress(got, Math.max(got, total));
    }
    if (file.bytes > 0 && got !== file.bytes) throw new DriveError(`“${file.name}” didn’t arrive whole. Check your connection and try again.`);
    return new File(parts, file.name, { type });
  } catch (e) {
    return driveFail(e, `“${file.name}” couldn’t be opened from Nexus Drive. Try again.`);
  }
}

/** A link anyone can open for one file of the person's Drive. It can be switched off in Drive. */
export async function linkToDriveFile(fileId: string): Promise<string> {
  const { data, error } = await supabase.rpc("vault_share_create", { p_file: fileId, p_expires: null, p_max: null, p_password: null, p_download: true });
  const token = (data as { token?: string } | null)?.token;
  if (error || !token) driveFail(error, "The link couldn’t be made. Try again.");
  return `${window.location.origin}/s/${token}`;
}
