/**
 * Device-local Drop bookkeeping: pins + history (v1.85.0).
 *
 * Drops themselves live server-side for 24 hours and then vanish from every
 * list — by design. What was missing was any memory of them: no way to pin a
 * drop so it stays on top while it's live, and no record afterwards of what
 * you sent or received. This module keeps both on the device only:
 *
 * - Pins: a set of drop ids. Pinned drops sort first in their tab and carry
 *   a "Pinned" chip. A pin never extends a drop's life — when the drop
 *   expires, the pin simply stops matching anything.
 * - History: a capped log (name, size, direction, outcome, when) synced from
 *   the hub's live lists. Entries whose drop expired unsaved are marked
 *   "expired" honestly; saved/opened ones keep their outcome.
 *
 * Nothing here leaves the device and nothing is presented as server state —
 * the UI labels it "on this device".
 */

export type DropLogStatus = "waiting" | "saved" | "sent" | "opened" | "expired";
export type DropLogEntry = {
  id: string;
  name: string;
  bytes: number;
  dir: "in" | "out";
  status: DropLogStatus;
  /** First time this drop was seen (ms epoch). */
  at: number;
  /** When the drop itself expires (ms epoch). */
  expiresAt: number;
};

export type KeyValueStore = { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void };

const PINS_KEY = "nexus.drop.pins.v1";
const LOG_KEY = "nexus.drop.history.v1";
export const DROP_LOG_CAP = 60;

function defaultStore(): KeyValueStore | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

function readJson<T>(store: KeyValueStore | null, key: string, fallback: T): T {
  if (!store) return fallback;
  try {
    const raw = store.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(store: KeyValueStore | null, key: string, value: unknown): void {
  if (!store) return;
  try {
    store.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full/blocked — bookkeeping is best-effort */
  }
}

// ------------------------------------------------------------------ pins

export function loadDropPins(store: KeyValueStore | null = defaultStore()): string[] {
  const raw = readJson<unknown>(store, PINS_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is string => typeof x === "string");
}

export function toggleDropPin(id: string, store: KeyValueStore | null = defaultStore()): string[] {
  const pins = loadDropPins(store);
  const next = pins.includes(id) ? pins.filter((p) => p !== id) : [id, ...pins];
  writeJson(store, PINS_KEY, next);
  return next;
}

/** Pinned first (in pin order — most recently pinned on top), stable
 *  otherwise — used to order a tab's rows. */
export function sortPinnedFirst<T extends { id: string }>(rows: readonly T[], pins: readonly string[]): T[] {
  if (!pins.length) return [...rows];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const pinned = pins.map((id) => byId.get(id)).filter((r): r is T => !!r);
  const pinSet = new Set(pins);
  return [...pinned, ...rows.filter((r) => !pinSet.has(r.id))];
}

// ------------------------------------------------------------------ history

export type DropLogRow = { id: string; name: string; bytes: number; created_at: string; expires_at: string; claimed_at: string | null };

const STATUS_RANK: Record<DropLogStatus, number> = { waiting: 0, sent: 0, opened: 1, saved: 2, expired: 0 };

/**
 * Fold the hub's current lists into the stored log. Statuses only ever move
 * forward (a drop marked saved never falls back to waiting); an entry whose
 * expiry has passed without being saved/opened becomes "expired". Newest
 * first, capped at DROP_LOG_CAP.
 */
export function syncDropLog(
  input: { incoming: readonly DropLogRow[]; received: readonly DropLogRow[]; sent: readonly DropLogRow[] },
  now: number,
  store: KeyValueStore | null = defaultStore(),
): DropLogEntry[] {
  const byId = new Map<string, DropLogEntry>();
  for (const e of loadDropLog(store)) byId.set(e.id, e);

  const fold = (row: DropLogRow, dir: "in" | "out", status: DropLogStatus) => {
    const prev = byId.get(row.id);
    const created = Date.parse(row.created_at);
    const next: DropLogEntry = {
      id: row.id,
      name: row.name,
      bytes: row.bytes,
      dir,
      status: prev && STATUS_RANK[prev.status] > STATUS_RANK[status] ? prev.status : status,
      at: prev ? prev.at : Number.isFinite(created) ? created : now,
      expiresAt: Date.parse(row.expires_at) || (prev ? prev.expiresAt : now),
    };
    byId.set(row.id, next);
  };

  for (const r of input.incoming) fold(r, "in", "waiting");
  for (const r of input.received) fold(r, "in", "saved");
  for (const r of input.sent) fold(r, "out", r.claimed_at ? "opened" : "sent");

  const out = [...byId.values()].map((e) => (e.status !== "saved" && e.status !== "opened" && e.expiresAt <= now ? { ...e, status: "expired" as DropLogStatus } : e));
  out.sort((a, b) => b.at - a.at);
  const capped = out.slice(0, DROP_LOG_CAP);
  writeJson(store, LOG_KEY, capped);
  return capped;
}

export function loadDropLog(store: KeyValueStore | null = defaultStore()): DropLogEntry[] {
  const raw = readJson<unknown>(store, LOG_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (e): e is DropLogEntry =>
      !!e && typeof e === "object" && typeof (e as DropLogEntry).id === "string" && typeof (e as DropLogEntry).name === "string" && typeof (e as DropLogEntry).at === "number",
  );
}

export function clearDropLog(store: KeyValueStore | null = defaultStore()): void {
  writeJson(store, LOG_KEY, []);
}
