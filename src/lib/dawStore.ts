// 999 Studio — device-local storage (1.97.0).
//
// Projects live in localStorage as JSON (patterns, notes, mixer and FX
// state — small). Recorded audio clips are Blobs, too big and binary for
// localStorage, so they live in IndexedDB keyed by clip id. Everything is
// on this device only; the UI labels it that way.

import { type DawProject, parseProject, serializeProject } from "./daw";

const LS_PROJECTS = "daw999.projects.v1";
const LS_LAST = "daw999.lastProject.v1";
const IDB_NAME = "nexus-daw-999";
const IDB_STORE = "clips";

export function loadProjects(): DawProject[] {
  try {
    const raw = localStorage.getItem(LS_PROJECTS);
    if (!raw) return [];
    const arr = JSON.parse(raw) as unknown[];
    if (!Array.isArray(arr)) return [];
    const out: DawProject[] = [];
    for (const item of arr) {
      const p = parseProject(JSON.stringify(item));
      if (p) out.push(p);
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function saveProjects(projects: DawProject[]): void {
  try {
    localStorage.setItem(LS_PROJECTS, JSON.stringify(projects.map((p) => JSON.parse(serializeProject(p)))));
  } catch {
    /* storage full/blocked — the in-memory session keeps working */
  }
}

export function saveLastProjectId(id: string): void {
  try {
    localStorage.setItem(LS_LAST, id);
  } catch {
    /* ignore */
  }
}

export function loadLastProjectId(): string | null {
  try {
    return localStorage.getItem(LS_LAST);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// IndexedDB clip blobs

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

function idbRun<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, mode);
        const req = fn(tx.objectStore(IDB_STORE));
        req.onsuccess = () => {
          db.close();
          resolve(req.result);
        };
        req.onerror = () => {
          db.close();
          reject(req.error ?? new Error("IndexedDB request failed"));
        };
      }),
  );
}

export function putClipBlob(clipId: string, blob: Blob): Promise<void> {
  return idbRun("readwrite", (s) => s.put(blob, clipId)).then(() => undefined);
}

export function getClipBlob(clipId: string): Promise<Blob | null> {
  return idbRun<Blob | undefined>("readonly", (s) => s.get(clipId) as IDBRequest<Blob | undefined>).then(
    (b) => b ?? null,
    () => null,
  );
}

export function deleteClipBlob(clipId: string): Promise<void> {
  return idbRun("readwrite", (s) => s.delete(clipId)).then(
    () => undefined,
    () => undefined,
  );
}
