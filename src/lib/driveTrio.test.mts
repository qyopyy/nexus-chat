import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applySmartQuery,
  buildStoredZip,
  cleanFileTags,
  cleanRate,
  crc32,
  csvColumnTotals,
  evictPlan,
  filesWithTag,
  folderBreakdown,
  mdTransform,
  nextRate,
  passphraseStrength,
  parseSmartQuery,
  pushRecentOpen,
  shareLinksText,
  smartQueryActive,
  sortCsvRows,
  tagCounts,
  toggleFileTag,
  togglePinnedSearch,
  unseenCounts,
  usageForecast,
  wrappedCardLines,
  zipNameFor,
} from "./driveTrio.ts";
import { parseZipEntries } from "./driveMega.ts";

const NOW = Date.parse("2026-12-24T12:00:00Z");
const vf = (over: Record<string, unknown> = {}) => ({ id: "f1", name: "stem.wav", mime: "audio/wav", bytes: 10, folder: "", created_at: "2026-12-20T10:00:00Z", ...over });

test("tags: toggle, counts, filter", () => {
  let m = toggleFileTag({}, "f1", "Master V2");
  m = toggleFileTag(m, "f1", "client-a");
  m = toggleFileTag(m, "f2", "master-v2");
  assert.deepEqual(tagCounts(m), [{ tag: "master-v2", count: 2 }, { tag: "client-a", count: 1 }]);
  assert.equal(filesWithTag([vf(), vf({ id: "f2" }), vf({ id: "f3" })], m, "master-v2").length, 2);
  m = toggleFileTag(m, "f1", "master-v2");
  assert.deepEqual(m["f1"], ["client-a"]);
  assert.deepEqual(cleanFileTags({ f1: [" A B ", "a-b", ""] }), { f1: ["a-b"] });
});

test("smart query parses kinds, sizes, dates and free text", () => {
  const q = parseSmartQuery("audio >100mb last week final stems", NOW);
  assert.equal(q.kind, "audio");
  assert.equal(q.minBytes, 100 * 1048576);
  assert.equal(q.after, NOW - 7 * 86_400_000);
  assert.equal(q.text, "final stems");
  assert.ok(smartQueryActive(q));
  const q2 = parseSmartQuery("type:pdf before:2026-01-01 contract", NOW);
  assert.equal(q2.kind, "pdf");
  assert.equal(q2.before, Date.parse("2026-01-01"));
  assert.equal(parseSmartQuery("hello world", NOW).text, "hello world");
  const files = [
    vf({ name: "final stems take.wav", bytes: 200 * 1048576, created_at: "2026-12-22T10:00:00Z" }),
    vf({ name: "final stems old.wav", bytes: 200 * 1048576, created_at: "2026-12-01T10:00:00Z" }),
    vf({ name: "final stems small.wav", bytes: 5, created_at: "2026-12-22T10:00:00Z" }),
    vf({ name: "notes.txt", mime: "text/plain", bytes: 200 * 1048576, created_at: "2026-12-22T10:00:00Z" }),
  ];
  assert.deepEqual(applySmartQuery(files, q).map((f) => f.name), ["final stems take.wav"]);
});

test("stored zip round-trips through the existing zip reader", () => {
  const enc = new TextEncoder();
  const zip = buildStoredZip([
    { name: "a.txt", data: enc.encode("hello") },
    { name: "dir/b.bin", data: new Uint8Array([1, 2, 3, 4]) },
  ]);
  assert.equal(zip[0], 0x50); assert.equal(zip[1], 0x4b); // PK
  const entries = parseZipEntries(zip);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].name, "a.txt"); assert.equal(entries[0].size, 5);
  assert.equal(entries[1].name, "dir/b.bin"); assert.equal(entries[1].size, 4);
  assert.equal(crc32(enc.encode("123456789")), 0xcbf43926); // standard CRC-32 check value
  assert.equal(zipNameFor("My Folder", 3), "my-folder-3-files.zip");
});

test("playback rate steps cycle and clean", () => {
  assert.equal(nextRate(1), 1.25);
  assert.equal(nextRate(2), 0.5);
  assert.equal(cleanRate(1.5), 1.5);
  assert.equal(cleanRate(3), 1);
});

test("usage forecast: flat without data, slope with data", () => {
  assert.equal(usageForecast([], 100).trend, "flat");
  const snaps = Array.from({ length: 10 }, (_, i) => ({ day: `d${i}`, used: 1000 + i * 5000 }));
  const f = usageForecast(snaps, 46000);
  assert.equal(f.dailyGrowth, 5000);
  assert.equal(f.projected30, 46000 + 150000);
  assert.equal(f.trend, "up");
});

test("folder breakdown aggregates top-level with Other bucket", () => {
  const files = [
    vf({ folder: "Music", bytes: 60 }), vf({ folder: "Music/Stems", bytes: 40 }),
    vf({ folder: "Docs", bytes: 50 }), vf({ folder: "", bytes: 10 }),
  ];
  const b = folderBreakdown(files, 2);
  assert.equal(b[0].folder, "Music"); assert.equal(b[0].bytes, 100); assert.equal(b[0].pct, 62.5);
  assert.equal(b[1].folder, "Other"); assert.equal(b[1].count, 2);
});

test("share link sheet formats", () => {
  const items = [{ name: "a.wav", url: "https://x/s/1" }];
  assert.equal(shareLinksText(items, "plain"), "a.wav: https://x/s/1");
  assert.equal(shareLinksText(items, "markdown"), "- [a.wav](https://x/s/1)");
  assert.ok(shareLinksText(items, "html").startsWith("<a href="));
});

test("markdown transforms wrap and prefix", () => {
  const b = mdTransform("hello world", 6, 11, "bold");
  assert.equal(b.text, "hello **world**");
  assert.equal(b.selStart, 8); assert.equal(b.selEnd, 13);
  const h = mdTransform("title", 0, 5, "h1");
  assert.equal(h.text, "# title");
  const l = mdTransform("", 0, 0, "link");
  assert.equal(l.text, "[label](https://)");
});

test("csv sort is numeric-aware and totals sum numeric columns", () => {
  const rows = [["b", "10"], ["a", "2"], ["c", "30"]];
  assert.deepEqual(sortCsvRows(rows, 1).map((r) => r[0]), ["a", "b", "c"]);
  assert.deepEqual(sortCsvRows(rows, 0, -1).map((r) => r[0]), ["c", "b", "a"]);
  assert.deepEqual(csvColumnTotals([["x", "1.5", "n/a"], ["y", "2.5", "n/a"]]), [null, 4, null]);
});

test("passphrase strength scoring", () => {
  assert.equal(passphraseStrength("password").score, 0);
  assert.ok(passphraseStrength("short").score <= 1);
  const strong = passphraseStrength("correct horse battery staple 42!");
  assert.ok(strong.score >= 3);
  assert.ok(passphraseStrength("aaaaaaaaaaaa").tips.length > 0);
});

test("recents, unseen badges, pinned searches, eviction", () => {
  let r = pushRecentOpen([], "a", 1);
  r = pushRecentOpen(r, "b", 2);
  r = pushRecentOpen(r, "a", 3);
  assert.deepEqual(r.map((x) => x.id), ["a", "b"]);
  const files = [vf({ folder: "Music", created_at: "2026-12-23T10:00:00Z" }), vf({ folder: "Music", created_at: "2026-12-01T10:00:00Z" }), vf({ folder: "Docs", created_at: "2026-12-23T10:00:00Z" })];
  const u = unseenCounts(files, { Music: Date.parse("2026-12-20T00:00:00Z") });
  assert.equal(u.perFolder["Music"], 1);
  assert.equal(u.perFolder["Docs"], 1); // never visited counts as unseen
  assert.equal(u.total, 2);
  assert.deepEqual(togglePinnedSearch([], " stems "), ["stems"]);
  assert.deepEqual(togglePinnedSearch(["stems"], "stems"), []);
  const plan = evictPlan([{ id: "old", bytes: 60, at: 1 }, { id: "new", bytes: 60, at: 2 }], 100);
  assert.deepEqual(plan, ["old"]);
  assert.deepEqual(evictPlan([{ id: "a", bytes: 10, at: 1 }], 100), []);
});

test("wrapped card lines", () => {
  const out = wrappedCardLines(
    { year: 2026, addedThisYear: 12, totalBytes: 2048, totalFiles: 30, audioCount: 9, topArtists: [{ name: "Martin", count: 4 }], mostShared: { name: "demo.mp3", downloads: 7 } },
    (n) => `${n} B`,
  );
  assert.equal(out.title, "Nexus Drive Wrapped 2026");
  assert.ok(out.lines.some((l) => l.includes("Top artist: Martin")));
  assert.ok(out.lines.some((l) => l.includes("Most shared: demo.mp3")));
});
