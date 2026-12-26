// 999 Studio — cross-device sync (2.0). No Supabase and no DOM in here.
//
// The rules and the whole sync run are written against two small
// interfaces — the cloud and this device — so they are unit tested with
// in-memory fakes (two devices, one cloud, every conflict). dawCloud.ts
// plugs Supabase into `CloudRemote`; DawAppRoot plugs the live project
// list into `SyncDevice`.
//
// The rules, in order of importance:
//   1. Never lose work. When the same project was changed on two devices,
//      the later edit keeps the project and the other version is kept
//      beside it as a copy. A copy too many is fine; a missing take is not.
//   2. What a device last saw matters more than clocks. A device with no
//      edits of its own simply follows the cloud; a device with edits on
//      top of what it last saw simply uploads them. Timestamps are only
//      compared when both sides changed.
//   3. A project that is open in the editor is never swapped underneath
//      the person working on it.
//   4. Deleting is explicit: a project only disappears from a device when
//      the cloud holds a delete marker for it.
//   5. A song that other people are working on belongs to all of them. A
//      device that edited an old version of it while offline keeps that
//      version as a copy and takes the shared one; it never overwrites it.
//      (While such a song is open, dawCollab merges live instead.)

/** The part of a project the sync needs to see. */
export interface SyncDoc {
  id: string;
  name: string;
  updatedAt: number;
}

export interface LocalInfo {
  id: string;
  updatedAt: number;
}

export interface RemoteInfo {
  id: string;
  updatedMs: number;
  deleted: boolean;
  /** other people are working on this project (see dawCollab): it is one song for all of them */
  shared?: boolean;
}

export type SyncAction =
  /** nothing to do */
  | "same"
  /** upload the device's version */
  | "push"
  /** both changed, the device's edit is later: keep the cloud version as a copy, then upload */
  | "push-keep-theirs"
  /** download the cloud version */
  | "pull"
  /** both changed, the cloud's edit is later: keep the device's version as a copy, then download */
  | "pull-keep-mine"
  /** deleted on another device */
  | "remove";

/**
 * Decide what to do with one project.
 * @param local  the device's updatedAt, or null when the device doesn't have it
 * @param remote the cloud row, or null when the cloud doesn't have it
 * @param synced the updatedAt this device last uploaded or downloaded (undefined: never)
 */
export function resolve(local: number | null, remote: RemoteInfo | null, synced: number | undefined): SyncAction {
  if (local === null) return remote && !remote.deleted ? "pull" : "same";
  if (!remote) return "push";
  if (remote.deleted) {
    if (local === synced) return "remove"; // nothing new here since the last sync: follow the delete
    return local > remote.updatedMs ? "push" : "remove"; // edited after the delete: the work comes back
  }
  if (remote.updatedMs === local) return "same";
  if (remote.updatedMs === synced) return "push"; // the cloud still holds what this device last saw
  if (local === synced) return "pull"; // this device has nothing new: follow the cloud
  // A song other people are working on is never replaced by a device that fell behind:
  // its version becomes the spare copy, whichever edit is later.
  if (remote.shared) return "pull-keep-mine";
  return local > remote.updatedMs ? "push-keep-theirs" : "pull-keep-mine";
}

export interface SyncPlan {
  /** upload (each upload re-checks the cloud first, see pushOne) */
  push: string[];
  /** download and replace / create the device's copy */
  pull: string[];
  /** subset of `pull`: the device's version has edits the cloud never saw — keep it as a copy */
  keepCopy: string[];
  /** deleted on another device — drop the device's copy */
  removeLocal: string[];
  /** identical on both sides (only the bookkeeping may need refreshing) */
  same: string[];
}

/** @param synced per project id, the updatedAt this device last uploaded or downloaded */
export function planSync(local: LocalInfo[], remote: RemoteInfo[], synced: Record<string, number> = {}): SyncPlan {
  const plan: SyncPlan = { push: [], pull: [], keepCopy: [], removeLocal: [], same: [] };
  const localById = new Map(local.map((l) => [l.id, l]));
  const seen = new Set<string>();
  const add = (id: string, action: SyncAction) => {
    if (action === "push" || action === "push-keep-theirs") plan.push.push(id);
    else if (action === "pull" || action === "pull-keep-mine") {
      plan.pull.push(id);
      if (action === "pull-keep-mine") plan.keepCopy.push(id);
    } else if (action === "remove") plan.removeLocal.push(id);
    else plan.same.push(id);
  };
  for (const r of remote) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    const l = localById.get(r.id);
    if (!l && r.deleted) continue;
    add(r.id, resolve(l ? l.updatedAt : null, r, synced[r.id]));
  }
  for (const l of local) if (!seen.has(l.id)) add(l.id, "push");
  return plan;
}

/** True when a plan changes nothing. */
export function planIsEmpty(plan: SyncPlan): boolean {
  return plan.push.length === 0 && plan.pull.length === 0 && plan.removeLocal.length === 0;
}

/** "Song" → "Song (this device)", kept inside the 60-character project name limit. */
export function copyName(name: string, tag: string): string {
  const suffix = ` (${tag})`;
  const base = name.endsWith(suffix) ? name.slice(0, -suffix.length) : name;
  return `${base.slice(0, Math.max(1, 60 - suffix.length)).trimEnd()}${suffix}`;
}

// ---------------------------------------------------------------------------
// Is the cloud there at all?

export type CloudProbe =
  /** the projects table answered */
  | "on"
  /** this deployment has no projects table (the migration isn't applied) */
  | "off"
  /** no answer worth trusting: offline, a server error, an expired session */
  | "unreachable";

/**
 * Read the result of asking the projects table for one row. Only a clear
 * "there is no such table" counts as off — being offline must never make a
 * synced account look like it was device-only all along.
 */
export function classifyProbe(failed: boolean, status: number, code: string): CloudProbe {
  if (!failed) return "on";
  if (status === 404 || code === "PGRST205" || code === "42P01") return "off";
  return "unreachable";
}

// ---------------------------------------------------------------------------
// The two sides

export interface CloudRemote<P extends SyncDoc> {
  /** every project row of the signed-in account, delete markers included */
  list(): Promise<RemoteInfo[]>;
  /** one row, or null when the cloud has never seen the project */
  info(id: string): Promise<RemoteInfo | null>;
  /** the project document, or null when it is missing or deleted */
  get(id: string): Promise<P | null>;
  /** create or replace (also clears a delete marker) */
  put(p: P): Promise<void>;
  /** leave a delete marker */
  tombstone(id: string, at: number): Promise<void>;
}

export interface SyncDevice<P extends SyncDoc> {
  /** the projects on this device right now (a live view — the person may be working while a sync runs) */
  list(): P[];
  /** true while the project is open in the editor */
  isOpen(id: string): boolean;
  /**
   * Add or replace a project. The live list must change before this
   * function first yields, so a check made just before the call still
   * holds when it lands; the returned promise is the write to storage.
   */
  put(p: P): Promise<void>;
  /** drop a project (same contract as `put`) */
  remove(id: string): Promise<void>;
  getSynced(): Promise<Record<string, number>>;
  /** record the version this device last uploaded or downloaded (null: forget it) */
  markSynced(id: string, updatedAt: number | null): Promise<void>;
  newId(): string;
  now(): number;
}

export type PushStatus =
  /** uploaded */
  | "pushed"
  /** the cloud already had this exact version */
  | "same"
  /** the cloud has moved on; the next sync brings its version in instead */
  | "stale";

export interface PushResult<P> {
  status: PushStatus;
  /** the cloud's version, saved on this device as a separate project because both sides had changed */
  copy: P | null;
}

/**
 * Upload one project, looking at the cloud first so a device that is
 * behind never overwrites newer work. Call these one at a time per device
 * (dawCloud.serial) — two uploads of the same project must not interleave.
 */
export async function pushOne<P extends SyncDoc>(cloud: CloudRemote<P>, device: SyncDevice<P>, p: P): Promise<PushResult<P>> {
  const info = await cloud.info(p.id);
  const synced = (await device.getSynced())[p.id];
  const action = resolve(p.updatedAt, info, synced);
  if (action === "same") {
    if (synced !== p.updatedAt) await device.markSynced(p.id, p.updatedAt);
    return { status: "same", copy: null };
  }
  if (action !== "push" && action !== "push-keep-theirs") return { status: "stale", copy: null };
  let copy: P | null = null;
  if (action === "push-keep-theirs") {
    const theirs = await cloud.get(p.id);
    if (theirs) {
      copy = { ...theirs, id: device.newId(), name: copyName(theirs.name, "other device"), updatedAt: device.now() };
      await device.put(copy); // on this device before the cloud version is replaced
    }
  }
  await cloud.put(p);
  await device.markSynced(p.id, p.updatedAt);
  return { status: "pushed", copy };
}

export interface SyncResult {
  pushed: number;
  pulled: number;
  removed: number;
  /** versions kept as separate projects because both sides had changed */
  copies: number;
  /** pulls and removals put off because the project was open or changed meanwhile */
  deferred: number;
  failed: number;
}

/** Line this device up with the cloud. Run one at a time per device. */
export async function syncAll<P extends SyncDoc>(cloud: CloudRemote<P>, device: SyncDevice<P>): Promise<SyncResult> {
  const result: SyncResult = { pushed: 0, pulled: 0, removed: 0, copies: 0, deferred: 0, failed: 0 };
  const remote = await cloud.list();
  const remoteById = new Map(remote.map((r) => [r.id, r]));
  const before = device.list().map((p) => ({ id: p.id, updatedAt: p.updatedAt }));
  const had = new Set(before.map((p) => p.id));
  const plan = planSync(before, remote, await device.getSynced());
  const find = (id: string) => device.list().find((p) => p.id === id);
  const extraPush: string[] = [];

  for (const id of plan.pull) {
    try {
      const doc = await cloud.get(id);
      if (!doc) continue;
      // The person may have opened, edited or deleted the project while it was downloading: look again.
      const synced = (await device.getSynced())[id];
      const mine = find(id);
      if (device.isOpen(id) || (!mine && had.has(id))) {
        result.deferred += 1;
        continue;
      }
      const action = resolve(mine ? mine.updatedAt : null, { id, updatedMs: doc.updatedAt, deleted: false, shared: remoteById.get(id)?.shared }, synced);
      if (action !== "pull" && action !== "pull-keep-mine") {
        if (action !== "same") result.deferred += 1;
        continue;
      }
      if (mine && action === "pull-keep-mine") {
        const copy: P = { ...mine, id: device.newId(), name: copyName(mine.name, "this device"), updatedAt: device.now() };
        await device.put(copy);
        extraPush.push(copy.id);
        result.copies += 1;
        const again = find(id);
        if (device.isOpen(id) || !again || again.updatedAt !== mine.updatedAt) {
          result.deferred += 1; // it changed during the save: the spare copy stays, the swap waits for the next sync
          continue;
        }
      }
      await device.put(doc);
      await device.markSynced(id, doc.updatedAt);
      result.pulled += 1;
    } catch {
      result.failed += 1;
    }
  }

  for (const id of plan.removeLocal) {
    try {
      const mine = find(id);
      if (!mine) continue;
      const synced = (await device.getSynced())[id];
      if (device.isOpen(id) || find(id)?.updatedAt !== mine.updatedAt || resolve(mine.updatedAt, remoteById.get(id) ?? null, synced) !== "remove") {
        result.deferred += 1;
        continue;
      }
      await device.remove(id);
      await device.markSynced(id, null);
      result.removed += 1;
    } catch {
      result.failed += 1;
    }
  }

  if (plan.same.length) {
    const synced = await device.getSynced();
    for (const id of plan.same) {
      const mine = find(id);
      if (mine && synced[id] !== mine.updatedAt && remoteById.get(id)?.updatedMs === mine.updatedAt) await device.markSynced(id, mine.updatedAt).catch(() => undefined);
    }
  }

  const queue = [...plan.push, ...extraPush];
  for (let i = 0; i < queue.length; i++) {
    const p = find(queue[i]);
    if (!p) continue;
    try {
      const res = await pushOne(cloud, device, p);
      if (res.status === "pushed") result.pushed += 1;
      else if (res.status === "stale") result.deferred += 1;
      if (res.copy) {
        result.copies += 1;
        queue.push(res.copy.id);
      }
    } catch {
      result.failed += 1;
    }
  }
  return result;
}

/** Tell the cloud (and so every other device) that a project was deleted here. */
export async function pushDelete<P extends SyncDoc>(cloud: CloudRemote<P>, device: SyncDevice<P>, id: string): Promise<void> {
  await cloud.tombstone(id, device.now());
  await device.markSynced(id, null);
}
