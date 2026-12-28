"use client";

// Nexus Snap upload: a recording goes straight to the cloud (Nexus Drive) and gets its share link. Nothing is saved on the device.
// If the connection drops, the recording waits in memory only and uploads by itself when the internet is back,
// so keep the page open until it says done (closing it loses a recording that has not uploaded yet).
import { uploadVault, type VaultFile } from "./protect";
import { linkForSnap, type SnapLinkResult } from "./snapLink";
import { SNAP_FOLDER } from "./snap";
import { backoffMs, isPermanentError, nextDue, queueSummary, type QueueMeta } from "./snapQueueCore";

type Row = { meta: QueueMeta; blob: Blob; lastTry?: number };
/** Uploaded. `link` is "" when the file is in Drive but its link could not be made yet. */
export type SnapSent = { id: string; vault: VaultFile } & SnapLinkResult;
export type SendResult = ({ ok: true } & SnapSent) | { ok: false; permanent: boolean; message: string };

const mem = new Map<string, Row>(); // memory only: nothing is written to the device's storage
const inflight = new Set<string>();
const listeners = new Set<() => void>();
const doneListeners = new Set<(s: SnapSent) => void>();
let started = false;
let timer: ReturnType<typeof setInterval> | null = null;
let snapshot: QueueMeta[] = [];

async function allRows(): Promise<Row[]> {
  return [...mem.values()];
}
async function getRow(id: string): Promise<Row | null> {
  return mem.get(id) ?? null;
}
async function putRow(row: Row) {
  mem.set(row.meta.id, row);
}
async function delRow(id: string) {
  mem.delete(id);
}

async function refresh() {
  snapshot = (await allRows()).map((r) => r.meta).sort((a, b) => a.createdAt - b.createdAt);
  listeners.forEach((f) => f());
}

export const isOnline = () => typeof navigator === "undefined" || navigator.onLine !== false;
export const snapQueueItems = () => snapshot;
export const snapQueueInfo = () => queueSummary(snapshot, isOnline());
export function subscribeSnapQueue(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
export function onSnapUploaded(fn: (s: SnapSent) => void) {
  doneListeners.add(fn);
  return () => void doneListeners.delete(fn);
}

export type EnqueueOpts = Omit<QueueMeta, "name" | "mime" | "bytes" | "createdAt" | "tries" | "state" | "error">;

/** Hold the recording in memory (never on disk) so it can be retried if the connection drops. */
export async function enqueueSnap(file: File, o: EnqueueOpts) {
  const prev = await getRow(o.id);
  const meta: QueueMeta = { ...o, name: file.name, mime: file.type || "video/webm", bytes: file.size, createdAt: prev?.meta.createdAt ?? Date.now(), tries: 0, state: "waiting", error: null };
  await putRow({ meta, blob: file });
  await refresh();
  startSnapQueue();
}

async function send(row: Row, onProgress?: (p: number) => void): Promise<SendResult> {
  const { meta } = row;
  const file = new File([row.blob], meta.name, { type: meta.mime });
  try {
    const vault = await uploadVault(file, SNAP_FOLDER, onProgress, { id: meta.id, kind: meta.kind, note: meta.note ?? undefined, duration_ms: meta.durationMs, original: true });
    // The snap is in Drive from here on. Without a link it is still uploaded: sending it again would only use up data.
    return { ok: true, id: meta.id, vault, ...(await linkForSnap(vault.id, meta)) };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Upload failed";
    return { ok: false, permanent: isPermanentError(message), message };
  }
}

/** Upload one queued item now. Safe to call twice: a running upload is never started again. */
export async function sendSnapNow(id: string, onProgress?: (p: number) => void): Promise<SendResult | null> {
  if (inflight.has(id)) return null;
  inflight.add(id); // claimed before any await, so a second caller can never start the same upload
  try {
    const row = await getRow(id);
    if (!row) return null;
    await putRow({ ...row, meta: { ...row.meta, state: "uploading" } });
    await refresh();
    const r = await send(row, onProgress);
    if (r.ok) {
      // its small picture for the gallery, while the file is still here
      void import("./snapThumbs").then((m) => m.thumbFromFile(r.vault, row.blob)).catch(() => undefined);
      await delRow(id);
      doneListeners.forEach((f) => f(r));
    } else {
      await putRow({ meta: { ...row.meta, tries: row.meta.tries + 1, state: r.permanent ? "failed" : "waiting", error: r.message }, blob: row.blob, lastTry: Date.now() });
    }
    await refresh();
    return r;
  } finally {
    inflight.delete(id);
  }
}

let draining = false;
async function drain() {
  if (draining || !isOnline()) return;
  draining = true;
  try {
    for (let guard = 0; guard < 50; guard++) {
      const rows = await allRows();
      const due = nextDue(rows.filter((r) => !inflight.has(r.meta.id)).map((r) => ({ ...r.meta, lastTry: r.lastTry })), Date.now());
      if (!due) break;
      const r = await sendSnapNow(due.id);
      if (r && !r.ok && !r.permanent) break; // still no luck: wait for the next tick instead of hammering
    }
  } finally {
    draining = false;
  }
}

export async function retrySnap(id: string) {
  const row = await getRow(id);
  if (!row) return;
  await putRow({ ...row, meta: { ...row.meta, state: "waiting", tries: 0, error: null }, lastTry: undefined });
  await refresh();
  void drain();
}
export async function discardSnap(id: string) {
  await delRow(id);
  await refresh();
}
/** The saved file itself, so a failed or waiting recording can still be downloaded. */
export async function queuedSnapFile(id: string): Promise<File | null> {
  const row = await getRow(id);
  return row ? new File([row.blob], row.meta.name, { type: row.meta.mime }) : null;
}

/** Call once from the camera: picks up anything left from earlier, and retries when the connection returns. */
export function startSnapQueue() {
  if (started || typeof window === "undefined") return;
  started = true;
  const go = () => void drain();
  window.addEventListener("online", () => {
    void refresh();
    go();
  });
  window.addEventListener("offline", () => void refresh());
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && go());
  timer = setInterval(go, Math.max(5_000, backoffMs(1)));
  void refresh().then(go);
  void timer;
}
