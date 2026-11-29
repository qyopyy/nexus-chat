"use client";

// Nexus Snap upload queue. A recording is first stored on the device (IndexedDB), then uploaded to Nexus Drive and given a share
// link. No connection, a closed tab or a reload don't lose it: it waits and goes up by itself when the internet is back.
import { createShare, shareLink, uploadVault, type VaultFile, type VaultShare } from "./protect";
import { SNAP_FOLDER } from "./snap";
import { backoffMs, isPermanentError, nextDue, queueSummary, type QueueMeta } from "./snapQueueCore";

type Row = { meta: QueueMeta; blob: Blob; lastTry?: number };
export type SnapSent = { id: string; vault: VaultFile; share: VaultShare; link: string };
export type SendResult = ({ ok: true } & SnapSent) | { ok: false; permanent: boolean; message: string };

const DB = "nexus-snap-queue";
const STORE = "q";
const mem = new Map<string, Row>(); // used when IndexedDB isn't available (private mode)
const inflight = new Set<string>();
const listeners = new Set<() => void>();
const doneListeners = new Set<(s: SnapSent) => void>();
let started = false;
let timer: ReturnType<typeof setInterval> | null = null;
let snapshot: QueueMeta[] = [];

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((res) => {
    try {
      if (typeof indexedDB === "undefined") return res(null);
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "meta.id" });
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
      r.onblocked = () => res(null);
    } catch {
      res(null);
    }
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((res) => {
    try {
      const t = db.transaction(STORE, mode);
      const rq = run(t.objectStore(STORE));
      rq.onsuccess = () => res(rq.result ?? null);
      rq.onerror = () => res(null);
      t.oncomplete = () => db.close();
    } catch {
      res(null);
    }
  });
}

async function allRows(): Promise<Row[]> {
  const fromDb = (await tx<Row[]>("readonly", (s) => s.getAll() as IDBRequest<Row[]>)) ?? [];
  const seen = new Set(fromDb.map((r) => r.meta.id));
  return [...fromDb, ...[...mem.values()].filter((r) => !seen.has(r.meta.id))];
}
async function getRow(id: string): Promise<Row | null> {
  return mem.get(id) ?? (await tx<Row>("readonly", (s) => s.get(id) as IDBRequest<Row>));
}
async function putRow(row: Row) {
  const ok = await tx("readwrite", (s) => s.put(row));
  if (ok === null) mem.set(row.meta.id, row);
}
async function delRow(id: string) {
  mem.delete(id);
  await tx("readwrite", (s) => s.delete(id));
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

/** Store a recording on the device so it can't be lost, then (optionally) send it right away. */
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
    const share = await createShare(vault.id, { expiresInHours: meta.expiryHours, maxDownloads: meta.maxDownloads, password: "", download: meta.download });
    return { ok: true, id: meta.id, vault, share, link: shareLink(share) };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Upload failed";
    return { ok: false, permanent: isPermanentError(message), message };
  }
}

/** Upload one queued item now. Safe to call twice: a running upload is never started again. */
export async function sendSnapNow(id: string, onProgress?: (p: number) => void): Promise<SendResult | null> {
  if (inflight.has(id)) return null;
  const row = await getRow(id);
  if (!row) return null;
  inflight.add(id);
  try {
    await putRow({ ...row, meta: { ...row.meta, state: "uploading" } });
    await refresh();
    const r = await send(row, onProgress);
    if (r.ok) {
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
