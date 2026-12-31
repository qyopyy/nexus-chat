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

import { type DawProject, projectClipIds, sanitizeProject as sanitize, unwrapStored, wrapStored } from "./daw.ts";
import { clearSnapshots } from "./dawHistory.ts";
import { isSealed, openClip, sealClip } from "./dawLock.ts";

/** A stored row → its song, whether or not it is wrapped (daw.wrapStored). */
const sanitizeProject = (raw: unknown) => sanitize(unwrapStored(raw));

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

/**
 * The studio without an account (1.111.0): what is made that way belongs to
 * this id on the device, is never sent anywhere, and can be taken into an
 * account later (takeOver).
 */
export const GUEST_ID = "guest";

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
  const id = (unwrapStored(row) as { id?: unknown } | null)?.id;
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
  const row = { ...wrapStored(p), owner: userId };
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
  clearSnapshots(id); // deleted means deleted: its history goes with it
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

/** Store a recording as it is: of a locked song, that is the sealed one (see clipShelf). */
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

/** Take recordings off this device now. The caller has made sure no song uses them (or see dropUnused). */
export async function dropClips(ids: readonly string[]): Promise<void> {
  for (const id of ids) {
    freshClips.delete(id);
    await run(CLIPS, "readwrite", (s) => s.delete(id));
  }
}

/**
 * The recordings of one open song, as sound (1.111.0). For a locked song they are opened on the way out of storage and
 * sealed on the way in, with the key that only the open song has, so nothing readable is ever stored. Everything else
 * (sync, project files, backups) uses getClipBlob and putClipBlob and moves them sealed.
 */
export interface ClipShelf {
  get: (id: string) => Promise<Blob | null>;
  put: (id: string, blob: Blob) => Promise<void>;
  /** a recording that came from elsewhere (the account), as sound. Null when it can't be opened. */
  open: (id: string, blob: Blob | null) => Promise<Blob | null>;
}
const storing = new Set<Promise<void>>();
/** Resolves once every recording handed to a shelf so far is stored: a take that is still being written belongs to its song. */
export async function clipsSettled(): Promise<void> {
  while (storing.size) await Promise.allSettled([...storing]);
}

export function clipShelf(lock: { key: Uint8Array; tag: string } | null): ClipShelf {
  const open: ClipShelf["open"] = async (id, blob) => {
    if (!blob || !(await isSealed(blob))) return blob;
    return lock ? openClip(lock.key, lock.tag, id, blob).catch(() => null) : null;
  };
  return {
    open,
    get: async (id) => open(id, await getClipBlob(id)),
    put: (id, blob) => {
      freshClips.add(id);
      const job = (async () => putClipBlob(id, lock ? await sealClip(lock.key, lock.tag, id, blob) : blob))();
      storing.add(job);
      const done = () => void storing.delete(job);
      job.then(done, done);
      return job;
    },
  };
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
  const used = await neededHere(inMemory);
  if (!used) return 0;
  let removed = 0;
  for (const id of stored) {
    if (used.has(id) || freshClips.has(id)) continue;
    await deleteClipBlob(id);
    removed += 1;
  }
  return removed;
}

/** Every recording a song on this device needs, whoever's song it is. Null when that can't be told: then nothing may be removed. */
async function neededHere(inMemory: DawProject[]): Promise<Set<string> | null> {
  const used = new Set<string>();
  for (const p of inMemory) for (const id of projectClipIds(p)) used.add(id);
  let rows: unknown[];
  let waiting: unknown[];
  try {
    rows = await run<unknown[]>(PROJECTS, "readonly", (s) => s.getAll() as IDBRequest<unknown[]>);
    waiting = await metaValues(PENDING_PREFIX);
  } catch {
    return null;
  }
  for (const row of rows) {
    const p = sanitizeProject(row);
    if (!p) return null; // a project this build can't read may still own recordings: leave everything alone
    for (const id of projectClipIds(p)) used.add(id);
  }
  // Work on a shared song that is still waiting to be uploaded owns its recordings too.
  for (const entry of waiting) {
    const local = sanitizeProject((entry as { local?: unknown } | null)?.local);
    if (local) for (const id of projectClipIds(local)) used.add(id);
  }
  return used;
}

/** Take recordings a song has let go of off this device now, except any that another song here uses, of this account or another. */
export async function dropUnused(ids: readonly string[], inMemory: DawProject[]): Promise<void> {
  const used = await neededHere(inMemory);
  if (used) await dropClips(ids.filter((id) => !used.has(id)));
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
// An account's data on this device as a whole (1.111.0): how much there is,
// removing it, and taking over what was made before signing in.

export interface WipePlan {
  /** songs of this account (and ones nobody owns yet, which this account would be shown) */
  songs: string[];
  /** recordings that go: everything no other account on this device still needs */
  clips: string[];
}

/**
 * What leaves the device with an account's data. A recording stays when
 * another account's song uses it. When another account's song can't be read
 * by this build, only recordings known to be this account's own go.
 */
export function planWipe(rows: readonly unknown[], waiting: readonly { owner: string; doc: unknown }[], stored: readonly string[], userId: string): WipePlan {
  const songs: string[] = [];
  const mine = new Set<string>();
  const theirs = new Set<string>();
  let unreadable = false;
  const count = (doc: unknown, own: boolean) => {
    const p = sanitizeProject(doc);
    if (p) for (const id of projectClipIds(p)) (own ? mine : theirs).add(id);
    else if (!own) unreadable = true;
  };
  for (const row of rows) {
    const own = visibleTo(row, userId);
    const id = rowId(row);
    if (own && id) songs.push(id);
    count(row, own);
  }
  for (const w of waiting) count(w.doc, w.owner === userId);
  return { songs, clips: stored.filter((id) => !theirs.has(id) && (!unreadable || mine.has(id))) };
}

async function wipePlan(userId: string): Promise<WipePlan> {
  const rows = await run<unknown[]>(PROJECTS, "readonly", (s) => s.getAll() as IDBRequest<unknown[]>);
  const keys = await run<IDBValidKey[]>(META, "readonly", (s) => s.getAllKeys());
  const waiting: { owner: string; doc: unknown }[] = [];
  for (const key of keys) {
    if (typeof key !== "string" || !key.startsWith(PENDING_PREFIX)) continue;
    const entry = await getMeta<{ local?: unknown }>(key);
    waiting.push({ owner: key.slice(PENDING_PREFIX.length).split(":")[0], doc: entry?.local });
  }
  return planWipe(rows, waiting, await listClipIds(), userId);
}

export interface DeviceUsage {
  songs: number;
  recordings: number;
  bytes: number;
}

/** How much of this account is on the device. */
export async function deviceUsage(userId: string): Promise<DeviceUsage> {
  try {
    const plan = await wipePlan(userId);
    let bytes = 0;
    for (const id of plan.clips) bytes += (await getClipBlob(id))?.size ?? 0;
    return { songs: plan.songs.length, recordings: plan.clips.length, bytes };
  } catch {
    const rows = readRows(LS_FALLBACK).filter((r) => visibleTo(r, userId));
    return { songs: rows.length, recordings: 0, bytes: 0 };
  }
}

/** The keys of the small store that belong to one account. */
const ownsMeta = (key: string, userId: string) => new RegExp(`^[A-Za-z.]+:${userId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(:|$)`).test(key);

/** Remove everything of this account from the device: songs, recordings, history, presets and bookkeeping. Other accounts' data stays. */
export async function wipeAccount(userId: string): Promise<void> {
  let songs: string[] = [];
  if (!fallbackMode) {
    const plan = await wipePlan(userId);
    songs = plan.songs;
    for (const id of plan.songs) await run(PROJECTS, "readwrite", (s) => s.delete(id));
    for (const id of plan.clips) await deleteClipBlob(id);
    freshClips.clear();
    const keys = await run<IDBValidKey[]>(META, "readonly", (s) => s.getAllKeys());
    for (const key of keys) if (typeof key === "string" && ownsMeta(key, userId)) await delMeta(key);
  }
  const gone = new Set(songs);
  for (const key of [LS_V1, LS_FALLBACK]) {
    const rows = readRows(key);
    if (!rows.length) continue;
    for (const r of rows) if (visibleTo(r, userId)) gone.add(rowId(r) ?? "");
    const left = rows.filter((r) => !visibleTo(r, userId));
    try {
      if (left.length) localStorage.setItem(key, JSON.stringify(left));
      else localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  }
  for (const id of gone) if (id) clearSnapshots(id);
  const saved = await getMeta<Record<string, unknown>>("songs.fileSaved");
  if (saved && typeof saved === "object") {
    for (const id of gone) delete saved[id];
    await setMeta("songs.fileSaved", saved);
  }
  try {
    if (gone.has(localStorage.getItem(LS_LAST) ?? "")) localStorage.removeItem(LS_LAST);
    localStorage.removeItem(`daw999.cloud.${userId}`);
    for (const key of Object.keys(localStorage)) if (key.startsWith("daw999.meta.") && ownsMeta(key.slice(12), userId)) localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** Songs on this device that were made without an account. */
export async function guestSongs(): Promise<DawProject[]> {
  const mine = (rows: unknown[]) => rows.filter((r) => rowOwner(r) === GUEST_ID);
  let rows: unknown[];
  try {
    rows = fallbackMode ? mine(readRows(LS_FALLBACK)) : mine(await run<unknown[]>(PROJECTS, "readonly", (s) => s.getAll() as IDBRequest<unknown[]>));
  } catch {
    rows = mine(readRows(LS_FALLBACK));
  }
  return rows.map(sanitizeProject).filter((p): p is DawProject => !!p);
}

/** Hand the songs made without an account to the one that signed in. They stay on the device; only whose they are changes. */
export async function takeOver(userId: string): Promise<DawProject[]> {
  const songs = await guestSongs();
  for (const p of songs) await saveProject(p, userId);
  return songs;
}

// ---------------------------------------------------------------------------
// Device settings (not part of a project: they describe this device and this user's hands)

export interface DawSettings {
  /** extra record-latency trim in ms on top of what the browser reports and the studio adds itself */
  latencyMs: number;
  /** snap grid for the arrangement */
  grid: string;
  /** timeline zoom, px per step */
  zoom: number;
  /** play instruments from the computer keyboard */
  typing: boolean;
  /** quantize recorded notes to this grid ("off" keeps the performance) */
  recQuantize: string;
  /** recording with the loop on goes round it, and every round is a take (1.111.0) */
  loopTakes: boolean;
  /** which microphone to use, "" for the one the system picks, and how much louder it comes in, in dB (1.112.0) */
  micId: string;
  micDb: number;
  /** the word about headphones was read, so Hear myself goes on straight away (1.112.0) */
  hearOk: boolean;
  /** what the studio adds to the record latency by itself: 2 = the master channel's 16 ms are in it (1.112.0) */
  timing: number;
}

export function defaultSettings(): DawSettings {
  return { latencyMs: 0, grid: "1/4", zoom: 10, typing: false, recQuantize: "1/16", loopTakes: true, micId: "", micDb: 0, hearOk: false, timing: 2 };
}

/** The settings as they were stored, whatever is in there. */
export function cleanSettings(raw: unknown): DawSettings {
  const d = defaultSettings();
  if (!raw || typeof raw !== "object") return d;
  const r = raw as Partial<Record<keyof DawSettings, unknown>>;
  const num = (v: unknown, lo: number, hi: number, or: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
  let latencyMs = num(r.latencyMs, -100, 400, d.latencyMs);
  // A trim set by ear before 1.112.0 was making up for the master channel too. The studio does that itself now, so it
  // comes off here and takes keep landing where they did. (In fives, the way the stepper counts.)
  if (latencyMs !== 0 && r.timing !== 2) latencyMs = Math.max(-100, Math.round((latencyMs - 16) / 5) * 5) || 0;
  return {
    latencyMs,
    grid: typeof r.grid === "string" ? r.grid : d.grid,
    zoom: num(r.zoom, 2, 64, d.zoom),
    typing: !!r.typing,
    recQuantize: typeof r.recQuantize === "string" ? r.recQuantize : d.recQuantize,
    loopTakes: r.loopTakes !== false,
    micId: typeof r.micId === "string" && r.micId.length < 200 ? r.micId : "",
    micDb: Math.round(num(r.micDb, -12, 30, 0)),
    hearOk: r.hearOk === true,
    timing: 2,
  };
}

export function loadSettings(): DawSettings {
  try {
    const raw = localStorage.getItem(LS_SETTINGS);
    return cleanSettings(raw ? JSON.parse(raw) : null);
  } catch {
    return defaultSettings();
  }
}

export function saveSettings(s: DawSettings): void {
  try {
    localStorage.setItem(LS_SETTINGS, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}
