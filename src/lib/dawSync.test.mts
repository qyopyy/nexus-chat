import { test } from "node:test";
import assert from "node:assert/strict";
import {
  type CloudRemote,
  type RemoteInfo,
  type SyncDevice,
  type SyncDoc,
  classifyProbe,
  copyName,
  planIsEmpty,
  planSync,
  pushDelete,
  pushOne,
  resolve,
  syncAll,
} from "./dawSync.ts";

// One clock for the whole test world: every tick is later than the last.
let tick = 1000;
const now = () => ++tick;

interface Doc extends SyncDoc {
  body: string;
}

class FakeCloud implements CloudRemote<Doc> {
  rows = new Map<string, { doc: Doc | null; updatedMs: number; deleted: boolean }>();
  /** projects other people are working on */
  shared = new Set<string>();
  /** fail these calls: "list" | "info" | "get" | "put" | "tombstone" */
  down = new Set<string>();
  puts = 0;
  private guard(op: string) {
    if (this.down.has(op)) throw new Error(`cloud ${op} failed`);
  }
  async list(): Promise<RemoteInfo[]> {
    this.guard("list");
    return [...this.rows].map(([id, r]) => ({ id, updatedMs: r.updatedMs, deleted: r.deleted, shared: this.shared.has(id) }));
  }
  async info(id: string): Promise<RemoteInfo | null> {
    this.guard("info");
    const r = this.rows.get(id);
    return r ? { id, updatedMs: r.updatedMs, deleted: r.deleted, shared: this.shared.has(id) } : null;
  }
  async get(id: string): Promise<Doc | null> {
    this.guard("get");
    const r = this.rows.get(id);
    return r && !r.deleted && r.doc ? { ...r.doc } : null;
  }
  async put(p: Doc): Promise<void> {
    this.guard("put");
    this.puts += 1;
    this.rows.set(p.id, { doc: { ...p }, updatedMs: p.updatedAt, deleted: false });
  }
  async tombstone(id: string, at: number): Promise<void> {
    this.guard("tombstone");
    this.rows.set(id, { doc: null, updatedMs: at, deleted: true });
  }
}

class FakeDevice implements SyncDevice<Doc> {
  docs: Doc[] = [];
  open: string | null = null;
  synced: Record<string, number> = {};
  private n = 0;
  label: string;
  constructor(label: string) {
    this.label = label;
  }
  list() {
    return this.docs;
  }
  isOpen(id: string) {
    return this.open === id;
  }
  put(p: Doc) {
    this.docs = this.docs.some((d) => d.id === p.id) ? this.docs.map((d) => (d.id === p.id ? { ...p } : d)) : [...this.docs, { ...p }];
    return Promise.resolve();
  }
  remove(id: string) {
    this.docs = this.docs.filter((d) => d.id !== id);
    return Promise.resolve();
  }
  async getSynced() {
    return { ...this.synced };
  }
  async markSynced(id: string, at: number | null) {
    if (at === null) delete this.synced[id];
    else this.synced[id] = at;
  }
  newId() {
    return `${this.label}-copy-${++this.n}`;
  }
  now() {
    return now();
  }
  // what a person does
  create(id: string, body: string) {
    this.docs = [...this.docs, { id, name: id, body, updatedAt: now() }];
  }
  edit(id: string, body: string) {
    this.docs = this.docs.map((d) => (d.id === id ? { ...d, body, updatedAt: now() } : d));
  }
  get(id: string) {
    return this.docs.find((d) => d.id === id);
  }
  bodies() {
    return this.docs.map((d) => d.body).sort();
  }
}

const world = () => ({ cloud: new FakeCloud(), a: new FakeDevice("a"), b: new FakeDevice("b") });

test("resolve: follows what the device last saw before it compares clocks", () => {
  const live = (updatedMs: number): RemoteInfo => ({ id: "p", updatedMs, deleted: false });
  const gone = (updatedMs: number): RemoteInfo => ({ id: "p", updatedMs, deleted: true });
  assert.equal(resolve(null, null, undefined), "same");
  assert.equal(resolve(null, live(5), undefined), "pull");
  assert.equal(resolve(null, gone(5), undefined), "same");
  assert.equal(resolve(5, null, undefined), "push");
  assert.equal(resolve(5, live(5), 5), "same");
  assert.equal(resolve(5, live(5), undefined), "same");
  // edits on top of what was last seen
  assert.equal(resolve(9, live(5), 5), "push");
  assert.equal(resolve(3, live(5), 5), "push", "even when this device's clock runs behind");
  // nothing new here: follow the cloud
  assert.equal(resolve(5, live(9), 5), "pull");
  assert.equal(resolve(5, live(2), 5), "pull", "even when the other device's clock runs behind");
  // both changed
  assert.equal(resolve(9, live(7), 5), "push-keep-theirs");
  assert.equal(resolve(7, live(9), 5), "pull-keep-mine");
  assert.equal(resolve(9, live(7), undefined), "push-keep-theirs");
  assert.equal(resolve(7, live(9), undefined), "pull-keep-mine");
  // deleted elsewhere
  assert.equal(resolve(5, gone(9), 5), "remove");
  assert.equal(resolve(5, gone(2), 5), "remove", "an unchanged project follows the delete whatever the clocks say");
  assert.equal(resolve(7, gone(9), 5), "remove");
  assert.equal(resolve(9, gone(7), 5), "push", "edited after the delete: the work comes back");
});

test("planSync: sorts every project into exactly one bucket", () => {
  const plan = planSync(
    [
      { id: "new-here", updatedAt: 10 },
      { id: "edited-here", updatedAt: 20 },
      { id: "edited-there", updatedAt: 5 },
      { id: "both-mine-later", updatedAt: 30 },
      { id: "both-theirs-later", updatedAt: 30 },
      { id: "deleted-there", updatedAt: 5 },
      { id: "identical", updatedAt: 5 },
    ],
    [
      { id: "edited-here", updatedMs: 5, deleted: false },
      { id: "edited-there", updatedMs: 25, deleted: false },
      { id: "both-mine-later", updatedMs: 25, deleted: false },
      { id: "both-theirs-later", updatedMs: 35, deleted: false },
      { id: "deleted-there", updatedMs: 40, deleted: true },
      { id: "identical", updatedMs: 5, deleted: false },
      { id: "new-there", updatedMs: 50, deleted: false },
      { id: "deleted-and-unknown", updatedMs: 50, deleted: true },
      { id: "new-there", updatedMs: 99, deleted: true }, // a duplicate row is ignored
    ],
    { "edited-here": 5, "edited-there": 5, "both-mine-later": 5, "both-theirs-later": 5, "deleted-there": 5, identical: 5 },
  );
  assert.deepEqual(plan.push.sort(), ["both-mine-later", "edited-here", "new-here"]);
  assert.deepEqual(plan.pull.sort(), ["both-theirs-later", "edited-there", "new-there"]);
  assert.deepEqual(plan.keepCopy, ["both-theirs-later"]);
  assert.deepEqual(plan.removeLocal, ["deleted-there"]);
  assert.deepEqual(plan.same, ["identical"]);
  assert.equal(planIsEmpty(plan), false);
  assert.equal(planIsEmpty(planSync([{ id: "x", updatedAt: 1 }], [{ id: "x", updatedMs: 1, deleted: false }], {})), true);
});

test("copyName: tags once and stays inside the 60 character name limit", () => {
  assert.equal(copyName("Night Drive", "this device"), "Night Drive (this device)");
  assert.equal(copyName("Night Drive (this device)", "this device"), "Night Drive (this device)");
  const long = copyName("x".repeat(80), "other device");
  assert.equal(long.length, 60);
  assert.ok(long.endsWith(" (other device)"));
});

test("a second device receives everything the first one made", async () => {
  const { cloud, a, b } = world();
  a.create("song-1", "beat");
  a.create("song-2", "vocals");
  const first = await syncAll(cloud, a);
  assert.deepEqual([first.pushed, first.pulled, first.failed], [2, 0, 0]);
  const second = await syncAll(cloud, b);
  assert.deepEqual([second.pushed, second.pulled, second.copies], [0, 2, 0]);
  assert.deepEqual(b.bodies(), ["beat", "vocals"]);
  // nothing left to do on either side
  const again = await syncAll(cloud, a);
  assert.deepEqual([again.pushed, again.pulled, again.removed, again.copies], [0, 0, 0, 0]);
});

test("an edit travels to the other device without leaving copies behind", async () => {
  const { cloud, a, b } = world();
  a.create("song", "v1");
  await syncAll(cloud, a);
  await syncAll(cloud, b);
  a.edit("song", "v2");
  assert.equal((await pushOne(cloud, a, a.get("song")!)).status, "pushed");
  const res = await syncAll(cloud, b);
  assert.deepEqual([res.pulled, res.copies], [1, 0]);
  assert.equal(b.get("song")!.body, "v2");
  assert.equal(b.docs.length, 1);
});

test("both devices edited offline: the later edit keeps the project, the other version survives as a copy", async () => {
  const { cloud, a, b } = world();
  a.create("song", "v1");
  await syncAll(cloud, a);
  await syncAll(cloud, b);
  a.edit("song", "from a");
  b.edit("song", "from b"); // later
  await syncAll(cloud, a); // a uploads first
  const res = await syncAll(cloud, b); // b is later: it keeps the id, a's version is kept beside it
  assert.equal(res.copies, 1);
  assert.equal(b.get("song")!.body, "from b");
  assert.deepEqual(b.bodies(), ["from a", "from b"]);
  assert.equal(b.docs.find((d) => d.body === "from a")!.name, "song (other device)");
  // and a ends up with both as well
  await syncAll(cloud, a);
  assert.deepEqual(a.bodies(), ["from a", "from b"]);
  assert.equal(a.get("song")!.body, "from b");
});

test("both devices edited offline, the earlier one syncs last: its version is kept as a copy on this device", async () => {
  const { cloud, a, b } = world();
  a.create("song", "v1");
  await syncAll(cloud, a);
  await syncAll(cloud, b);
  a.edit("song", "from a"); // earlier
  b.edit("song", "from b"); // later
  await syncAll(cloud, b); // b uploads first
  const res = await syncAll(cloud, a);
  assert.deepEqual([res.pulled, res.copies], [1, 1]);
  assert.equal(a.get("song")!.body, "from b");
  assert.equal(a.docs.find((d) => d.body === "from a")!.name, "song (this device)");
  // the spare copy went up too, so b gets it
  await syncAll(cloud, b);
  assert.deepEqual(b.bodies(), ["from a", "from b"]);
});

test("a song other people are working on is never overwritten by a device that fell behind", async () => {
  const { cloud, a, b } = world();
  a.create("song", "v1");
  await syncAll(cloud, a);
  await syncAll(cloud, b);
  cloud.shared.add("song");
  // a collaborator saved to the shared song (through b here) ...
  b.edit("song", "from a collaborator");
  await syncAll(cloud, b);
  // ... while the owner's other device edited the old version offline, later by the clock
  a.edit("song", "owner, offline");
  assert.equal(resolve(a.get("song")!.updatedAt, await cloud.info("song"), a.synced.song), "pull-keep-mine");
  const push = await pushOne(cloud, a, a.get("song")!); // leaving the studio
  assert.equal(push.status, "stale");
  assert.equal((await cloud.get("song"))!.body, "from a collaborator", "the shared song is untouched");
  const res = await syncAll(cloud, a);
  assert.deepEqual([res.pulled, res.copies], [1, 1]);
  assert.equal(a.get("song")!.body, "from a collaborator");
  assert.equal(a.docs.find((d) => d.body === "owner, offline")!.name, "song (this device)", "the offline work is kept beside it");
  // edits on top of the version the device last saw still go straight up
  a.edit("song", "owner, online");
  assert.equal((await pushOne(cloud, a, a.get("song")!)).status, "pushed");
  assert.equal((await cloud.get("song"))!.body, "owner, online");
});

test("a device that is merely behind never overwrites newer work", async () => {
  const { cloud, a, b } = world();
  a.create("song", "v1");
  await syncAll(cloud, a);
  await syncAll(cloud, b);
  a.edit("song", "v2");
  await syncAll(cloud, a);
  // b still holds v1 and has not edited it: leaving the studio triggers an upload attempt
  const res = await pushOne(cloud, b, b.get("song")!);
  assert.equal(res.status, "stale");
  assert.equal((await cloud.get("song"))!.body, "v2");
  assert.equal(b.docs.length, 1, "no copy for a version that has nothing new in it");
});

test("uploading over a change this device never saw keeps that change as a copy first", async () => {
  const { cloud, a, b } = world();
  a.create("song", "v1");
  await syncAll(cloud, a);
  await syncAll(cloud, b);
  a.edit("song", "from a");
  await pushOne(cloud, a, a.get("song")!);
  b.edit("song", "from b"); // b is in the studio and never pulled a's change
  const res = await pushOne(cloud, b, b.get("song")!);
  assert.equal(res.status, "pushed");
  assert.equal(res.copy!.body, "from a");
  assert.deepEqual(b.bodies(), ["from a", "from b"]);
  assert.equal((await cloud.get("song"))!.body, "from b");
});

test("a project that is open in the editor is never swapped or removed", async () => {
  const { cloud, a, b } = world();
  a.create("song", "v1");
  a.create("other", "x");
  await syncAll(cloud, a);
  await syncAll(cloud, b);
  a.edit("song", "v2");
  await syncAll(cloud, a);
  b.open = "song";
  const res = await syncAll(cloud, b);
  assert.equal(res.deferred, 1);
  assert.equal(b.get("song")!.body, "v1");
  // deleted elsewhere while open here
  await pushDelete(cloud, a, "song");
  await a.remove("song");
  assert.equal((await syncAll(cloud, b)).deferred, 1);
  assert.ok(b.get("song"));
  b.open = null;
  assert.equal((await syncAll(cloud, b)).removed, 1);
  assert.equal(b.get("song"), undefined);
  assert.ok(b.get("other"));
});

test("deleting on one device removes it on the other; a later edit brings it back", async () => {
  const { cloud, a, b } = world();
  a.create("keep", "k");
  a.create("drop", "d");
  a.create("revive", "r1");
  await syncAll(cloud, a);
  await syncAll(cloud, b);
  await a.remove("drop");
  await pushDelete(cloud, a, "drop");
  await a.remove("revive");
  await pushDelete(cloud, a, "revive");
  b.edit("revive", "r2"); // after the delete
  const res = await syncAll(cloud, b);
  assert.equal(res.removed, 1);
  assert.deepEqual(b.bodies(), ["k", "r2"]);
  await syncAll(cloud, a);
  assert.deepEqual(a.bodies(), ["k", "r2"], "the edited project comes back on the device that deleted it");
  // a deleted project never returns by itself
  assert.equal((await syncAll(cloud, b)).pulled, 0);
});

test("lost bookkeeping costs a spare copy, never the work", async () => {
  const { cloud, a, b } = world();
  a.create("song", "v1");
  await syncAll(cloud, a);
  await syncAll(cloud, b);
  b.edit("song", "from b");
  await syncAll(cloud, b);
  a.synced = {}; // the device forgot what it had seen
  a.edit("song", "from a");
  await syncAll(cloud, a);
  assert.deepEqual(a.bodies(), ["from a", "from b"]);
});

test("a project deleted here while its newer version was downloading stays deleted", async () => {
  const { cloud, a, b } = world();
  a.create("song", "v1");
  await syncAll(cloud, a);
  await syncAll(cloud, b);
  a.edit("song", "v2");
  await syncAll(cloud, a);
  const slow: CloudRemote<Doc> = {
    list: () => cloud.list(),
    info: (id) => cloud.info(id),
    get: async (id) => {
      const doc = await cloud.get(id);
      await b.remove("song"); // the person deletes it mid-download
      return doc;
    },
    put: (p) => cloud.put(p),
    tombstone: (id, at) => cloud.tombstone(id, at),
  };
  const res = await syncAll(slow, b);
  assert.equal(res.pulled, 0);
  assert.equal(b.get("song"), undefined);
});

test("a project edited here while its newer version was downloading is not overwritten", async () => {
  const { cloud, a, b } = world();
  a.create("song", "v1");
  await syncAll(cloud, a);
  await syncAll(cloud, b);
  a.edit("song", "from a");
  await syncAll(cloud, a);
  const slow: CloudRemote<Doc> = {
    list: () => cloud.list(),
    info: (id) => cloud.info(id),
    get: async (id) => {
      const doc = await cloud.get(id);
      if (b.get("song")!.body === "v1") b.edit("song", "from b"); // typed during the download
      return doc;
    },
    put: (p) => cloud.put(p),
    tombstone: (id, at) => cloud.tombstone(id, at),
  };
  await syncAll(slow, b);
  assert.equal(b.get("song")!.body, "from b");
  await syncAll(cloud, b);
  assert.deepEqual(b.bodies(), ["from a", "from b"]);
});

test("cloud failures are counted and leave the device untouched", async () => {
  const { cloud, a, b } = world();
  a.create("song", "v1");
  cloud.down.add("put");
  const failed = await syncAll(cloud, a);
  assert.deepEqual([failed.pushed, failed.failed], [0, 1]);
  assert.deepEqual(a.synced, {});
  cloud.down.clear();
  assert.equal((await syncAll(cloud, a)).pushed, 1);
  await syncAll(cloud, b);
  a.edit("song", "v2");
  await syncAll(cloud, a);
  cloud.down.add("get");
  const res = await syncAll(cloud, b);
  assert.equal(res.failed, 1);
  assert.equal(b.get("song")!.body, "v1");
  cloud.down.clear();
  cloud.down.add("list");
  await assert.rejects(syncAll(cloud, b));
  cloud.down.clear();
  await syncAll(cloud, b);
  assert.equal(b.get("song")!.body, "v2");
});

test("pushing the same version twice uploads it once", async () => {
  const { cloud, a } = world();
  a.create("song", "v1");
  assert.equal((await pushOne(cloud, a, a.get("song")!)).status, "pushed");
  assert.equal((await pushOne(cloud, a, a.get("song")!)).status, "same");
  assert.equal(cloud.puts, 1);
});

test("three devices converge on the same set of projects", async () => {
  const cloud = new FakeCloud();
  const devices = [new FakeDevice("a"), new FakeDevice("b"), new FakeDevice("c")];
  devices[0].create("one", "1");
  devices[1].create("two", "2");
  devices[2].create("three", "3");
  for (let round = 0; round < 2; round++) for (const d of devices) await syncAll(cloud, d);
  devices[0].edit("two", "2a");
  devices[2].edit("two", "2c");
  devices[1].edit("three", "3b");
  for (let round = 0; round < 3; round++) for (const d of devices) await syncAll(cloud, d);
  const sets = devices.map((d) => d.bodies().join("|"));
  assert.equal(sets[0], sets[1]);
  assert.equal(sets[1], sets[2]);
  for (const body of ["1", "2a", "2c", "3b"]) assert.ok(devices[0].bodies().includes(body), `${body} survived`);
});

test("only a missing table switches sync off; no answer is treated as being offline", () => {
  assert.equal(classifyProbe(false, 200, ""), "on");
  assert.equal(classifyProbe(true, 404, "PGRST205"), "off");
  assert.equal(classifyProbe(true, 404, ""), "off");
  assert.equal(classifyProbe(true, 400, "42P01"), "off");
  assert.equal(classifyProbe(true, 0, ""), "unreachable", "fetch failed");
  assert.equal(classifyProbe(true, 503, ""), "unreachable");
  assert.equal(classifyProbe(true, 401, "PGRST301"), "unreachable", "an expired session is not a missing table");
});
