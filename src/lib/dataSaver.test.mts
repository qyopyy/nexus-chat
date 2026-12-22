import assert from "node:assert/strict";
import test from "node:test";
import {
  addUsage,
  effectiveDataSaver,
  emptyUsage,
  entryBytes,
  formatBytes,
  parseUsage,
  saverImageWidth,
  saverPollMs,
  saverUploadEdge,
  versionPollMs,
} from "./dataSaver.ts";

test("explicit choice wins over hints", () => {
  assert.equal(effectiveDataSaver(false, { saveData: true, effectiveType: "2g" }), false);
  assert.equal(effectiveDataSaver(true, { saveData: false, effectiveType: "4g" }), true);
});

test("no choice: Save-Data or slow connection turns it on", () => {
  assert.equal(effectiveDataSaver(null, { saveData: true }), true);
  assert.equal(effectiveDataSaver(null, { effectiveType: "slow-2g" }), true);
  assert.equal(effectiveDataSaver(null, { effectiveType: "2g" }), true);
  assert.equal(effectiveDataSaver(null, { effectiveType: "3g" }), false);
  assert.equal(effectiveDataSaver(undefined, null), false);
});

test("saver caps polling, images and uploads", () => {
  assert.equal(saverPollMs(90_000, false), 90_000);
  assert.equal(saverPollMs(90_000, true), 360_000);
  assert.equal(saverPollMs(1_000, true), 300_000);
  assert.equal(saverImageWidth(1200, true), 480);
  assert.equal(saverImageWidth(320, true), 320);
  assert.equal(saverUploadEdge(2560, true), 1280);
});

test("version poll backs off harder under Data Saver (1.43.0 ping pass)", () => {
  assert.equal(versionPollMs(90_000, false), 90_000);
  assert.equal(versionPollMs(45_000, false), 45_000);
  assert.equal(versionPollMs(90_000, true), 900_000, "web: 15 minutes");
  assert.equal(versionPollMs(45_000, true), 900_000, "native: floored at 15 minutes too");
});

test("usage accumulates and rolls over at midnight", () => {
  const d1 = new Date(2026, 11, 21, 23, 59);
  const d2 = new Date(2026, 11, 22, 0, 1);
  let u = emptyUsage(d1);
  u = addUsage(u, 1_000_000, d1);
  u = addUsage(u, 500_000, d1);
  assert.equal(u.todayBytes, 1_500_000);
  assert.equal(u.totalBytes, 1_500_000);
  u = addUsage(u, 250_000, d2);
  assert.equal(u.todayBytes, 250_000);
  assert.equal(u.totalBytes, 1_750_000);
  assert.equal(addUsage(u, -5, d2).totalBytes, 1_750_000);
});

test("parseUsage tolerates junk and old days", () => {
  assert.equal(parseUsage(null).totalBytes, 0);
  assert.equal(parseUsage("{nope").totalBytes, 0);
  const old = parseUsage(JSON.stringify({ day: "2020-01-01", todayBytes: 9, totalBytes: 99 }), new Date(2026, 11, 21));
  assert.equal(old.todayBytes, 0);
  assert.equal(old.totalBytes, 99);
});

test("entryBytes prefers transferSize, falls back to encodedBodySize", () => {
  assert.equal(entryBytes({ transferSize: 123, encodedBodySize: 100 }), 123);
  assert.equal(entryBytes({ transferSize: 0, encodedBodySize: 100 }), 100);
  assert.equal(entryBytes({}), 0);
});

test("formatBytes shows MB like Martin asked", () => {
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(2048), "2.0 KB");
  assert.equal(formatBytes(5 * 1024 * 1024), "5.00 MB");
  assert.equal(formatBytes(250 * 1024 * 1024), "250.0 MB");
  assert.equal(formatBytes(2 * 1024 * 1024 * 1024), "2.00 GB");
});
