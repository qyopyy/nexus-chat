"use client";

import { supabase, errorText } from "./supabase";
import { resumableStorageUpload, xhrStorageUpload } from "./storageUpload";
import { scanUpload } from "./malwareGuard";
import { LIVE_STORAGE_OBJECT_MAX, storageCapMessage } from "./storageLimit";
import { sha256HexOfBlob } from "./sha256";
import { useApp } from "@/store/app";
import { thisDeviceId } from "./handset";

export type NexusDrop = {
  id: string;
  from_user: string;
  to_user: string;
  from_device: string | null;
  name: string;
  path: string;
  mime: string | null;
  bytes: number;
  created_at: string;
  expires_at: string;
  claimed_at: string | null;
  /** Sender-computed SHA-256 of the file, when the column exists (migration pending). */
  sha256?: string | null;
};

/** The live ceiling is the storage plan's per-object limit (50 MB on this
 *  project), not the bucket's nominal 100 MB — see storageLimit.ts. Anything
 *  bigger is rejected up front instead of dying mid-upload with a 413. */
const MAX = LIVE_STORAGE_OBJECT_MAX;
/** Files above this size upload resumably (TUS): an interrupted upload
 *  continues from the last whole chunk instead of starting over. */
const RESUMABLE_OVER = 6 * 1024 * 1024;

export type SendDropOpts = {
  /** 0..1 while the file uploads. */
  onProgress?: (ratio: number) => void;
  /** Cancel an upload in flight. Nothing is sent and nothing is left in storage. */
  signal?: AbortSignal;
  /** Reuse this storage path (the drop queue does, so a retried item resumes
   *  its own partial upload instead of orphaning a fresh object). */
  path?: string;
};

const isAbort = (error: unknown) => (error as { name?: string } | null)?.name === "AbortError";
const isNetwork = (error: unknown) => /network error|timed out|failed to fetch|load failed/i.test(error instanceof Error ? error.message : "");

export async function sendDrop(input: File, toUsername?: string, opts: SendDropOpts = {}) {
  // A drop is a file transfer, not a chat attachment: the original bytes go
  // up untouched. (Chat's ensureMp4 transcode for inline playback must never
  // run here — it silently re-encoded every MOV/HEVC video it touched.)
  const file = input;
  const me = useApp.getState().userId;
  if (!me) throw new Error("Sign in required");
  if (file.size <= 0 || file.size > MAX) throw new Error(storageCapMessage(file.size));
  const scan = await scanUpload(file, { fileName: file.name, context: "any" });
  if (!scan.ok) throw new Error(scan.reason);
  // The receiver verifies the download against this hash (when the sha256
  // column is live). Hashing never blocks a send: a failure just means this
  // drop travels unverified.
  const sha256 = await sha256HexOfBlob(file).catch(() => null);
  let to = me;
  const name = toUsername?.trim().replace(/^@/, "");
  if (name) {
    let found = await supabase.from("profiles").select("id").eq("username", name).maybeSingle();
    if (!found.error && !found.data && name !== name.toLowerCase()) found = await supabase.from("profiles").select("id").eq("username", name.toLowerCase()).maybeSingle();
    if (found.error || !found.data) throw new Error("No Nexus user with that name");
    to = found.data.id as string;
  }
  const safe = file.name.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "drop";
  const path = opts.path ?? `${me}/${crypto.randomUUID()}-${safe}`;
  const uploadOpts = { bucket: "nexus-drops", path, blob: file, contentType: file.type || "application/octet-stream", onProgress: opts.onProgress, signal: opts.signal };
  const upload = () => (file.size > RESUMABLE_OVER
    ? resumableStorageUpload({ ...uploadOpts, upsert: true })
    : xhrStorageUpload(uploadOpts));
  try {
    await upload();
  } catch (error) {
    if (isAbort(error)) {
      await supabase.storage.from("nexus-drops").remove([path]).catch(() => undefined);
      throw error;
    }
    // One automatic retry for a flaky connection. A resumable upload picks up
    // at its last whole chunk (same path, upsert); a small XHR upload starts
    // over after its partial object is removed.
    if (!isNetwork(error)) throw error;
    if (file.size <= RESUMABLE_OVER) await supabase.storage.from("nexus-drops").remove([path]).catch(() => undefined);
    await upload();
  }
  const row = {
    from_user: me,
    to_user: to,
    from_device: thisDeviceId(),
    name: safe,
    path,
    mime: file.type || null,
    bytes: file.size,
  };
  // The sha256 column arrives with a migration that is written but not yet
  // applied; until it lands, the insert simply omits the field. (The cast
  // bridges the generated types, which learn the column when it exists.)
  let { error } = await supabase.from("nexus_drops").insert(sha256 ? ({ ...row, sha256 } as typeof row) : row);
  if (error && sha256 && /sha256/.test(error.message ?? "")) {
    ({ error } = await supabase.from("nexus_drops").insert(row));
  }
  if (error) {
    await supabase.storage.from("nexus-drops").remove([path]);
    throw new Error(errorText(error));
  }
}

export async function incomingDrops() {
  const me = useApp.getState().userId;
  if (!me) return [] as NexusDrop[];
  const { data, error } = await supabase
    .from("nexus_drops")
    .select("*")
    .eq("to_user", me)
    .is("claimed_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error(errorText(error));
  return ((data ?? []) as NexusDrop[]).filter((row) => row.from_device !== thisDeviceId());
}

export async function openDrop(row: NexusDrop) {
  const { data, error } = await supabase.storage.from("nexus-drops").createSignedUrl(row.path, 120, { download: row.name });
  if (error) throw new Error(errorText(error));
  if (!data?.signedUrl) throw new Error("Couldn't open that drop");
  return data.signedUrl;
}

/** Mark a drop taken after its download tab has been navigated successfully. */
export async function claimDrop(id: string) {
  const { error } = await supabase.from("nexus_drops").update({ claimed_at: new Date().toISOString() }).eq("id", id).is("claimed_at", null);
  if (error) throw new Error(errorText(error));
}

const isIosLike = () => typeof navigator !== "undefined" && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

/** iPhone / iPad (Safari and the Nexus app): pop-up tabs are unreliable, so use the share sheet ("Save to Files", Photos, AirDrop) or a plain download. */
async function saveDropIos(row: NexusDrop) {
  const url = await openDrop(row);
  if (row.bytes <= 50 * 1024 * 1024 && typeof navigator.share === "function" && typeof navigator.canShare === "function") {
    try {
      const blob = await (await fetch(url)).blob();
      const file = new File([blob], row.name, { type: row.mime || blob.type || "application/octet-stream" });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: row.name });
        await claimDrop(row.id);
        return url;
      }
    } catch (error) {
      if ((error as Error).name === "AbortError") throw new Error("Save cancelled. The file is still in your inbox.");
      // any other failure (blocked share, fetch error): fall through to a normal download
    }
  }
  window.location.assign(url);
  await claimDrop(row.id);
  return url;
}

export async function openAndClaimDrop(row: NexusDrop) {
  if (isIosLike()) return saveDropIos(row);
  // Reserve the tab while this call still has the click's user activation.
  // The `noopener` window feature always returns null in modern browsers, so
  // detach the blank tab's opener ourselves before requesting the signed URL.
  const opened = window.open("about:blank", "_blank");
  if (!opened) throw new Error("Allow pop-ups to open this drop. It is still in your inbox.");
  let url: string;
  try {
    opened.opener = null;
    url = await openDrop(row);
    if (opened.closed) throw new Error("The download tab was closed. This drop is still in your inbox.");
    opened.location.replace(url);
  } catch (error) {
    try { opened.close(); } catch { /* A detached tab must not hide the original error. */ }
    throw error;
  }
  try {
    await claimDrop(row.id);
  } catch (error) {
    // A claim failure must not close the download or pretend it never opened.
    throw new Error(`The download opened, but we couldn't update your inbox: ${errorText(error)}`);
  }
  return url;
}
