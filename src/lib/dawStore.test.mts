import { test } from "node:test";
import assert from "node:assert/strict";
import { createAudioRegion, createProject, createTrack } from "./daw.ts";
import { GUEST_ID, cleanSettings, defaultSettings, loadSettings, planWipe, rowOwner, visibleTo } from "./dawStore.ts";

test("stored projects belong to the account that saved them", () => {
  assert.equal(rowOwner({ id: "p", owner: "user-a" }), "user-a");
  assert.equal(rowOwner({ id: "p" }), null);
  assert.equal(rowOwner({ id: "p", owner: "" }), null);
  assert.equal(rowOwner({ id: "p", owner: 42 }), null);
  assert.equal(rowOwner(null), null);
});

test("an account sees its own projects and the ones 1.x left without an owner, never someone else's", () => {
  assert.equal(visibleTo({ id: "p", owner: "user-a" }, "user-a"), true);
  assert.equal(visibleTo({ id: "p", owner: "user-a" }, "user-b"), false);
  assert.equal(visibleTo({ id: "p" }, "user-b"), true);
});

test("settings fall back to defaults when the browser has no storage", () => {
  assert.deepEqual(loadSettings(), defaultSettings());
  assert.equal(defaultSettings().recQuantize, "1/16");
});

const song = (id: string, owner: string | undefined, clips: string[]) => {
  const p = createProject(id, 120, 9, "minor");
  const t = createTrack("audio", 0, "Vocals");
  t.regions = clips.map((c, i) => createAudioRegion(i * 16, c, 2, c));
  p.tracks = [t];
  return { ...p, id, ...(owner ? { owner } : {}) };
};

test("deleting an account's data from the device leaves everyone else's alone", () => {
  const rows = [song("a1", "user-a", ["c1", "c2"]), song("b1", "user-b", ["c2", "c3"]), song("old", undefined, ["c4"]), song("g1", GUEST_ID, ["c5"])];
  const plan = planWipe(rows, [], ["c1", "c2", "c3", "c4", "c5", "lost"], "user-a");
  assert.deepEqual(plan.songs, ["a1", "old"]);
  // c2 is in user-b's song too; "lost" is in no song at all and goes as well
  assert.deepEqual(plan.clips, ["c1", "c4", "lost"]);
  assert.deepEqual(planWipe(rows, [], ["c1", "c2", "c3", "c4", "c5"], GUEST_ID).clips, ["c4", "c5"]);
});

test("work waiting for someone else's song keeps its recordings unless it is this account's", () => {
  const waiting = [
    { owner: "user-b", doc: song("s", "x", ["w1"]) },
    { owner: "user-a", doc: song("s", "x", ["w2"]) },
  ];
  assert.deepEqual(planWipe([], waiting, ["w1", "w2"], "user-a").clips, ["w2"]);
});

test("with a song it cannot read on the device, only recordings known to be this account's go", () => {
  const rows = [song("a1", "user-a", ["c1"]), { owner: "user-b", tracks: "damaged" }];
  assert.deepEqual(planWipe(rows, [], ["c1", "maybe-theirs"], "user-a").clips, ["c1"]);
});

test("settings are read back safely, whatever is stored", () => {
  assert.deepEqual(cleanSettings(null), defaultSettings());
  assert.deepEqual(cleanSettings("x"), defaultSettings());
  const s = cleanSettings({ zoom: 900, micDb: 80.4, micId: 5, hearOk: "yes", latencyMs: Number.NaN, loopTakes: false, grid: "1/8" });
  assert.deepEqual([s.zoom, s.micDb, s.micId, s.hearOk, s.latencyMs, s.loopTakes, s.grid], [64, 30, "", false, 0, false, "1/8"]);
});

test("a timing trim set before 1.112.0 loses the 16 ms the studio adds itself now, once", () => {
  assert.equal(cleanSettings({ latencyMs: 60 }).latencyMs, 45);
  assert.equal(cleanSettings({ latencyMs: 15 }).latencyMs, 0);
  assert.equal(cleanSettings({ latencyMs: 0 }).latencyMs, 0, "none was set: takes land better by themselves");
  const once = cleanSettings({ latencyMs: 60 });
  assert.equal(cleanSettings(JSON.parse(JSON.stringify(once))).latencyMs, 45, "not again the next time");
  assert.equal(cleanSettings({ latencyMs: -95 }).latencyMs, -100);
});
