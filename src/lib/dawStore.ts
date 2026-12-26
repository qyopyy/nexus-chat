// 999 Studio — device storage (2.0).
//
// Projects and recordings live in IndexedDB on this device: one record per
// project (so a long song never runs into the ~5 MB localStorage ceiling
// that 1.x could hit) and one blob per recorded/imported clip. 1.x
// projects are read out of localStorage once, upgraded to the 2.0 song
// model and written here; the old key is left untouched as a backup.
// When IndexedDB is unavailable (some private modes) projects fall back
// to localStorage so the studio still opens.
//
// Cross-device sync is a separate, optional layer — see dawSync.ts (rules)
// and dawCloud.ts (Supabase).

import { type DawProject, projectClipIds, sanitizeProject } from "./daw.ts";

const LS_V1 = "daw999.projects.v1";
const LS_FALLBACK = "daw999.projects.v2";
const LS_MIGRATED = "daw999.migrated.v2";
const LS_LAST = "daw999.lastProject.v1";
const LS_SETTINGS = "daw999.settings.v1";
const IDB_NAME = "nexus-daw-999";
const IDB_VERSION = 2;
const CLIPS = "clips";
const PROJECTS = "projects";
const META = "meta";

// ---------------------------------------------------------------------------
// IndexedDB plumbing

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(CLIPS)) db.createObjectStore(CLIPS);
      if (!db.objectStoreNames.contains(PROJECTS)) db.createObjectStore(PROJECTS);
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
    req.onblocked = () => reject(new Error("IndexedDB blocked"));
  });
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const req = fn(tx.objectStore(store));
        let value: T;
        req.onsuccess = () => {
          value = req.result;
        };
        tx.oncomplete = () => resolve(value);
        tx.onerror = () => reject(tx.error ?? req.error ?? new Error("IndexedDB request failed"));
        tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
      }),
  );
}

// ---------------------------------------------------------------------------
// Projects
//
// Every stored project carries the Nexus account it belongs to, so two
// people signing in on the same browser never see (or, with cloud sync on,
// upload) each other's songs. Projects saved by 1.x have no owner yet:
// the first account to open the studio after the update takes them, which
// is what 1.x showed that person anyway.

/** The account a stored row belongs to; null for rows written before 2.0. */
export function rowOwner(row: unknown): string | null {
  const owner = (row as { owner?: unknown } | null)?.owner;
  return typeof owner === "string" && owner ? owner : null;
}

/** Can this account see the row? Rows nobody owns yet are visible to whoever opens the studio first. */
export function visibleTo(row: unknown, userId: string): boolean {
  const owner = rowOwner(row);
  return owner === null || owner === userId;
}

function readRows(key: string): unknown[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const arr = JSON.parse(raw) as unknown;
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function writeFallback(rows: unknown[]) {
  try {
    localStorage.setItem(LS_FALLBACK, JSON.stringify(rows));
  } catch {
    /* storage full or blocked — the in-memory session keeps working */
  }
}

const rowId = (row: unknown): string | null => {
  const id = (row as { id?: unknown } | null)?.id;
  return typeof id === "string" ? id : null;
};

let fallbackMode = false;

/** True when projects could not be kept in IndexedDB and live in localStorage instead. */
export function usingFallbackStorage(): boolean {
  return fallbackMode;
}

/** This account's projects on this device, newest first. Upgrades 1.x projects on first run. */
export async function loadProjects(userId: string): Promise<DawProject[]> {
  const list: DawProject[] = [];
  const have = new Set<string>();
  const take = async (row: unknown, claim: boolean) => {
    if (!visibleTo(row, userId)) return;
    const p = sanitizeProject(row);
    if (!p || have.has(p.id)) return;
    have.add(p.id);
    list.push(p);
    if (claim && rowOwner(row) === null) await saveProject(p, userId);
  };
  try {
    const rows = await run<unknown[]>(PROJECTS, "readonly", (s) => s.getAll() as IDBRequest<unknown[]>);
    for (const row of rows) await take(row, true);
    let migrated = false;
    try {
      migrated = localStorage.getItem(LS_MIGRATED) === "1";
    } catch {
      migrated = true;
    }
    if (!migrated) {
      // 1.x kept everything in localStorage: bring those projects over once.
      const taken = new Set(rows.map(rowId));
      for (const row of [...readRows(LS_V1), ...readRows(LS_FALLBACK)]) {
        if (taken.has(rowId(row))) continue;
        await take(row, true);
      }
      try {
        localStorage.setItem(LS_MIGRATED, "1");
      } catch {
        /* ignore */
      }
    }
  } catch {
    fallbackMode = true;
    list.length = 0;
    have.clear();
    const fallback = readRows(LS_FALLBACK);
    const taken = new Set(fallback.map(rowId));
    for (const row of fallback) await take(row, false);
    for (const row of readRows(LS_V1)) if (!taken.has(rowId(row))) await take(row, false);
  }
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveProject(p: DawProject, userId: string): Promise<void> {
  const row = { ...p, owner: userId };
  if (!fallbackMode) {
    try {
      await run(PROJECTS, "readwrite", (s) => s.put(row, p.id));
      return;
    } catch {
      fallbackMode = true;
    }
  }
  writeFallback([row, ...readRows(LS_FALLBACK).filter((x) => rowId(x) !== p.id)]);
}

export async function deleteProject(id: string): Promise<void> {
  if (!fallbackMode) {
    try {
      await run(PROJECTS, "readwrite", (s) => s.delete(id));
      return;
    } catch {
      fallbackMode = true;
    }
  }
  writeFallback(readRows(LS_FALLBACK).filter((x) => rowId(x) !== id));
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
// Clip blobs (recordings + imported audio)

/** Clips written in this session. Cleanup never touches them: their project may not be saved yet. */
const freshClips = new Set<string>();

export function putClipBlob(clipId: string, blob: Blob): Promise<void> {
  freshClips.add(clipId);
  return run(CLIPS, "readwrite", (s) => s.put(blob, clipId)).then(() => undefined);
}

export function getClipBlob(clipId: string): Promise<Blob | null> {
  return run<Blob | undefined>(CLIPS, "readonly", (s) => s.get(clipId) as IDBRequest<Blob | undefined>).then(
    (b) => b ?? null,
    () => null,
  );
}

export function deleteClipBlob(clipId: string): Promise<void> {
  return run(CLIPS, "readwrite", (s) => s.delete(clipId)).then(
    () => undefined,
    () => undefined,
  );
}

export function listClipIds(): Promise<string[]> {
  return run<IDBValidKey[]>(CLIPS, "readonly", (s) => s.getAllKeys()).then(
    (keys) => keys.map(String),
    () => [],
  );
}

/**
 * Delete clip blobs no project references any more. Run when the projects
 * list loads — never mid-session, so undo can always bring a take back.
 * Counts every project stored on the device (other accounts' too) plus
 * the ones passed in, and removes nothing when storage can't be read.
 * Returns how many blobs were removed.
 */
export async function pruneClips(inMemory: DawProject[] = []): Promise<number> {
  const stored = await listClipIds(); // first: anything recorded after this line is not a candidate
  const used = new Set<string>();
  for (const p of inMemory) for (const id of projectClipIds(p)) used.add(id);
  let rows: unknown[];
  try {
    rows = await run<unknown[]>(PROJECTS, "readonly", (s) => s.getAll() as IDBRequest<unknown[]>);
  } catch {
    return 0;
  }
  for (const row of rows) {
    const p = sanitizeProject(row);
    if (!p) return 0; // a project this build can't read may still own recordings: leave everything alone
    for (const id of projectClipIds(p)) used.add(id);
  }
  // Work on a shared song that is still waiting to be uploaded owns its recordings too.
  let waiting: unknown[];
  try {
    waiting = await metaValues(PENDING_PREFIX);
  } catch {
    return 0;
  }
  for (const entry of waiting) {
    const local = sanitizeProject((entry as { local?: unknown } | null)?.local);
    if (local) for (const id of projectClipIds(local)) used.add(id);
  }
  let removed = 0;
  for (const id of stored) {
    if (used.has(id) || freshClips.has(id)) continue;
    await deleteClipBlob(id);
    removed += 1;
  }
  return removed;
}

// ---------------------------------------------------------------------------
// Small key/value store (sync bookkeeping). Falls back to localStorage with
// the projects, so the bookkeeping never goes missing on its own.

const metaKey = (key: string) => `daw999.meta.${key}`;

export async function getMeta<T>(key: string): Promise<T | null> {
  if (!fallbackMode) {
    try {
      const v = await run<T | undefined>(META, "readonly", (s) => s.get(key) as IDBRequest<T | undefined>);
      return v ?? null;
    } catch {
      /* fall through to localStorage */
    }
  }
  try {
    const raw = localStorage.getItem(metaKey(key));
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function setMeta<T>(key: string, value: T): Promise<void> {
  if (!fallbackMode) {
    try {
      await run(META, "readwrite", (s) => s.put(value, key));
      return;
    } catch {
      /* fall through to localStorage */
    }
  }
  try {
    localStorage.setItem(metaKey(key), JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

export async function delMeta(key: string): Promise<void> {
  if (!fallbackMode) {
    try {
      await run(META, "readwrite", (s) => s.delete(key));
    } catch {
      /* fall through: it may live in localStorage */
    }
  }
  try {
    localStorage.removeItem(metaKey(key));
  } catch {
    /* ignore */
  }
}

/** Every stored value whose key starts with `prefix` (IndexedDB only — the localStorage fallback keeps no recordings to protect). */
async function metaValues(prefix: string): Promise<unknown[]> {
  const keys = await run<IDBValidKey[]>(META, "readonly", (s) => s.getAllKeys());
  const out: unknown[] = [];
  for (const key of keys) {
    if (typeof key !== "string" || !key.startsWith(prefix)) continue;
    out.push(await run<unknown>(META, "readonly", (s) => s.get(key)));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Work on someone else's shared song that could not be uploaded yet (the
// connection dropped, the tab closed). It waits here and is merged into the
// song the next time it is opened (dawCollab).

const PENDING_PREFIX = "collabPending:";
const pendingKey = (userId: string, ownerId: string, projectId: string) => `${PENDING_PREFIX}${userId}:${ownerId}:${projectId}`;

export interface PendingWork {
  /** the cloud's version the work was based on */
  base: DawProject;
  /** the song as it was on this device */
  local: DawProject;
}

export function savePending(userId: string, ownerId: string, projectId: string, work: PendingWork | null): Promise<void> {
  const key = pendingKey(userId, ownerId, projectId);
  return work ? setMeta(key, { base: work.base, local: work.local, at: Date.now() }) : delMeta(key);
}

export async function loadPending(userId: string, ownerId: string, projectId: string): Promise<PendingWork | null> {
  const raw = await getMeta<{ base?: unknown; local?: unknown }>(pendingKey(userId, ownerId, projectId));
  const base = sanitizeProject(raw?.base);
  const local = sanitizeProject(raw?.local);
  return base && local ? { base, local } : null;
}

// ---------------------------------------------------------------------------
// Device settings (not part of a project: they describe this device and this user's hands)

export interface DawSettings {
  /** extra record-latency trim in ms on top of what the browser reports */
  latencyMs: number;
  /** snap grid for the arrangement */
  grid: string;
  /** timeline zoom, px per step */
  zoom: number;
  /** play instruments from the computer keyboard */
  typing: boolean;
  /** quantize recorded notes to this grid ("off" keeps the performance) */
  recQuantize: string;
}

export function defaultSettings(): DawSettings {
  return { latencyMs: 0, grid: "1/4", zoom: 10, typing: false, recQuantize: "1/16" };
}

export function loadSettings(): DawSettings {
  const d = defaultSettings();
  try {
    const raw = localStorage.getItem(LS_SETTINGS);
    if (!raw) return d;
    const r = JSON.parse(raw) as Partial<DawSettings>;
    return {
      latencyMs: typeof r.latencyMs === "number" && Number.isFinite(r.latencyMs) ? Math.min(400, Math.max(-100, r.latencyMs)) : d.latencyMs,
      grid: typeof r.grid === "string" ? r.grid : d.grid,
      zoom: typeof r.zoom === "number" && Number.isFinite(r.zoom) ? Math.min(64, Math.max(2, r.zoom)) : d.zoom,
      typing: !!r.typing,
      recQuantize: typeof r.recQuantize === "string" ? r.recQuantize : d.recQuantize,
    };
  } catch {
    return d;
  }
}

export function saveSettings(s: DawSettings): void {
  try {
    localStorage.setItem(LS_SETTINGS, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}
