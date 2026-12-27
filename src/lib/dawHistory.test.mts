import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_SNAPSHOTS, parseSnapshots, pushSnapshot, snapshotLabel, type DawSnapshot } from "./dawHistory.ts";

const snap = (n: number): DawSnapshot => ({ at: n, name: `P${n}`, project: `{"n":${n}}` });

test("the ring keeps only the newest snapshots", () => {
  let list: DawSnapshot[] = [];
  for (let i = 0; i < MAX_SNAPSHOTS + 3; i++) list = pushSnapshot(list, snap(i));
  assert.equal(list.length, MAX_SNAPSHOTS);
  assert.equal(list[0].name, "P3");
  assert.equal(list[list.length - 1].name, `P${MAX_SNAPSHOTS + 2}`);
});

test("identical consecutive snapshots collapse", () => {
  const a = pushSnapshot([], snap(1));
  const b = pushSnapshot(a, { ...snap(2), project: snap(1).project });
  assert.equal(b.length, 1);
});

test("parse survives junk and trims to the cap", () => {
  assert.deepEqual(parseSnapshots(null), []);
  assert.deepEqual(parseSnapshots("{"), []);
  assert.deepEqual(parseSnapshots("{}"), []);
  const raw = JSON.stringify(Array.from({ length: 14 }, (_, i) => snap(i)));
  assert.equal(parseSnapshots(raw).length, MAX_SNAPSHOTS);
});

test("labels read naturally", () => {
  const now = new Date("2026-12-27T15:00:00").getTime();
  assert.equal(snapshotLabel(new Date("2026-12-27T09:05:00").getTime(), now), "Today 09:05");
  assert.equal(snapshotLabel(new Date("2026-12-26T23:59:00").getTime(), now), "Yesterday 23:59");
  assert.match(snapshotLabel(new Date("2026-12-20T10:00:00").getTime(), now), /Dec 20, 10:00/);
});
