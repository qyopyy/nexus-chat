import assert from "node:assert/strict";
import test from "node:test";
import { UNLIMITED_SENTINEL, blockedSummary, effectiveLimit, planUploads, quotaMeter } from "./driveQuota.ts";

const GB = 1024 ** 3; // the byte formatter is binary (GiB), like protect.fmtBytes

test("effectiveLimit normalises the unlimited sentinel", () => {
  assert.equal(effectiveLimit(UNLIMITED_SENTINEL), null);
  assert.equal(effectiveLimit(null), null);
  assert.equal(effectiveLimit(undefined), null);
  assert.equal(effectiveLimit(5 * GB, true), null);
  assert.equal(effectiveLimit(5 * GB), 5 * GB);
  assert.equal(effectiveLimit(5 * GB, false), 5 * GB);
});

test("meter label: finite quotas read 'X of Y used', unlimited stays unlimited", () => {
  const m = quotaMeter(2.5 * GB, 5 * GB);
  assert.equal(m.unlimited, false);
  assert.equal(m.label, "2.5 GB of 5.0 GB used");
  assert.equal(m.ratio, 0.5);
  const u = quotaMeter(2.5 * GB, null);
  assert.equal(u.unlimited, true);
  assert.match(u.label, /Unlimited storage/);
  assert.equal(u.ratio, 0);
});

test("meter counts pending bytes and clamps the bar", () => {
  const m = quotaMeter(4 * GB, 5 * GB, 2 * GB);
  assert.equal(m.projected, 6 * GB);
  assert.equal(m.ratio, 1);
});

test("planner accepts in order, counting used + pending + earlier files", () => {
  const v = planUploads(4 * GB, 5 * GB, 0, [
    { name: "a.wav", size: 0.6 * GB },
    { name: "b.wav", size: 0.6 * GB },
  ]);
  assert.equal(v[0]!.ok, true);
  assert.equal(v[1]!.ok, false);
  assert.match(v[1]!.reason!, /Not enough Drive storage/);
  // pending queue bytes count too
  const v2 = planUploads(0, 5 * GB, 4.8 * GB, [{ name: "c.wav", size: 0.5 * GB }]);
  assert.equal(v2[0]!.ok, false);
  // exactly at the limit fits
  const v3 = planUploads(0, 5 * GB, 0, [{ name: "d.wav", size: 5 * GB }]);
  assert.equal(v3[0]!.ok, true);
});

test("unlimited quotas accept everything; summary only when blocked", () => {
  const v = planUploads(999 * GB, null, 0, [{ name: "huge.zip", size: 500 * GB }]);
  assert.equal(v[0]!.ok, true);
  assert.equal(blockedSummary(v), null);
  const blocked = planUploads(0, GB, 0, [
    { name: "x.bin", size: 2 * GB },
    { name: "y.bin", size: 3 * GB },
  ]);
  assert.match(blockedSummary(blocked)!, /2 files don't fit/);
  const one = planUploads(0, GB, 0, [{ name: "x.bin", size: 2 * GB }]);
  assert.match(blockedSummary(one)!, /“x\.bin”/);
});
