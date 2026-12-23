import test from "node:test";
import assert from "node:assert/strict";
import {
  buildActivity, dateBucketMatches, duplicateGroups, isExecutableName, mimeMismatchNote, nextTrackPos,
  offlineCapNote, parseRecentSearches, prevTrackPos, pushRecentSearch, searchDriveFiles, shuffledOrder,
  sizeBucketOf, sortDriveFiles, trashDaysLeft, groupByFolder, NO_FILTERS,
} from "./driveRound2.ts";

const F = (name: string, over: Partial<{ title: string | null; folder: string; mime: string | null; bytes: number; created_at: string; id: string }> = {}) => ({
  id: over.id ?? name, name, title: over.title ?? null, folder: over.folder ?? "", mime: over.mime ?? null,
  bytes: over.bytes ?? 100, created_at: over.created_at ?? "2026-12-20T10:00:00Z",
});

test("search: text, kind, size and date facets combine", () => {
  const now = +new Date("2026-12-23T12:00:00Z");
  const files = [
    F("Master Final.wav", { mime: "audio/wav", bytes: 40_000_000, created_at: "2026-12-23T09:00:00Z" }),
    F("master notes.txt", { mime: "text/plain", bytes: 500, created_at: "2026-12-23T09:00:00Z" }),
    F("Cover.png", { folder: "Photos", mime: "image/png", bytes: 2_000_000, created_at: "2026-11-01T09:00:00Z" }),
  ];
  assert.deepEqual(searchDriveFiles(files, "master", NO_FILTERS, now).map((f) => f.name), ["Master Final.wav", "master notes.txt"]);
  assert.deepEqual(searchDriveFiles(files, "master", { kind: "audio", size: "any", date: "any" }, now).map((f) => f.name), ["Master Final.wav"]);
  assert.deepEqual(searchDriveFiles(files, "", { kind: "any", size: "large", date: "any" }, now).map((f) => f.name), ["Master Final.wav"]);
  assert.deepEqual(searchDriveFiles(files, "", { kind: "any", size: "any", date: "today" }, now).map((f) => f.name), ["Master Final.wav", "master notes.txt"]);
  assert.deepEqual(searchDriveFiles(files, "photos", NO_FILTERS, now).map((f) => f.name), ["Cover.png"]); // folder text matches
  assert.deepEqual(searchDriveFiles([], "x", NO_FILTERS, now), []); // empty state
});

test("size + date buckets", () => {
  assert.equal(sizeBucketOf(10), "small");
  assert.equal(sizeBucketOf(5_000_000), "medium");
  assert.equal(sizeBucketOf(100_000_000), "large");
  assert.equal(sizeBucketOf(500_000_000), "huge");
  const now = +new Date("2026-12-23T12:00:00Z");
  assert.equal(dateBucketMatches(+new Date("2026-12-23T01:00:00Z"), "today", now), true);
  assert.equal(dateBucketMatches(+new Date("2026-12-22T23:00:00Z"), "today", now), false);
  assert.equal(dateBucketMatches(now - 6 * 86_400_000, "week", now), true);
  assert.equal(dateBucketMatches(now - 8 * 86_400_000, "week", now), false);
  assert.equal(dateBucketMatches(now - 400 * 86_400_000, "any", now), true);
});

test("grouping by folder keeps hit order", () => {
  const files = [F("a", { folder: "Music" }), F("b", { folder: "" }), F("c", { folder: "Music/" })];
  const g = groupByFolder(files);
  assert.deepEqual(g.map((x) => x.folder), ["Music", ""]);
  assert.equal(g[0]!.files.length, 2);
});

test("recent searches: parse, push, dedupe, cap", () => {
  assert.deepEqual(parseRecentSearches(null), []);
  assert.deepEqual(parseRecentSearches("not json"), []);
  assert.deepEqual(parseRecentSearches('[" a ", 3, ""]'), ["a"]);
  let list = parseRecentSearches("[]");
  list = pushRecentSearch(list, "masters");
  list = pushRecentSearch(list, "Masters"); // same, case-insensitive
  assert.deepEqual(list, ["Masters"]);
  list = pushRecentSearch(list, "x"); // too short to remember
  assert.deepEqual(list, ["Masters"]);
  for (let i = 0; i < 12; i++) list = pushRecentSearch(list, `q${i} search`);
  assert.equal(list.length, 8);
});

test("sorting: every key, stable on ties by name", () => {
  const files = [
    F("b.mp3", { bytes: 10, created_at: "2026-12-21T00:00:00Z", mime: "audio/mpeg" }),
    F("a.mp3", { bytes: 10, created_at: "2026-12-22T00:00:00Z", mime: "audio/mpeg" }),
    F("c.png", { bytes: 99, created_at: "2026-12-20T00:00:00Z", mime: "image/png" }),
  ];
  assert.deepEqual(sortDriveFiles(files, "new").map((f) => f.name), ["a.mp3", "b.mp3", "c.png"]);
  assert.deepEqual(sortDriveFiles(files, "old").map((f) => f.name), ["c.png", "b.mp3", "a.mp3"]);
  assert.deepEqual(sortDriveFiles(files, "name").map((f) => f.name), ["a.mp3", "b.mp3", "c.png"]);
  assert.deepEqual(sortDriveFiles(files, "nameDesc").map((f) => f.name), ["c.png", "b.mp3", "a.mp3"]);
  assert.deepEqual(sortDriveFiles(files, "size").map((f) => f.name), ["c.png", "a.mp3", "b.mp3"]);
  assert.deepEqual(sortDriveFiles(files, "sizeAsc").map((f) => f.name), ["a.mp3", "b.mp3", "c.png"]);
  assert.deepEqual(sortDriveFiles(files, "type").map((f) => f.name), ["a.mp3", "b.mp3", "c.png"]);
  assert.deepEqual(sortDriveFiles([], "new"), []);
});

test("duplicates: same name + size, oldest kept first, waste counted", () => {
  const files = [
    F("song.wav", { id: "1", bytes: 1000, created_at: "2026-12-01T00:00:00Z" }),
    F("Song.wav", { id: "2", bytes: 1000, created_at: "2026-12-02T00:00:00Z", folder: "Music" }),
    F("song.wav", { id: "3", bytes: 2000 }),
    F("empty.bin", { id: "4", bytes: 0 }),
    F("empty.bin", { id: "5", bytes: 0 }),
    F("unique.mp3", { id: "6", bytes: 5 }),
  ];
  const groups = duplicateGroups(files);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0]!.files.map((f) => f.id), ["1", "2"]);
  assert.equal(groups[0]!.wasted, 1000);
  assert.deepEqual(duplicateGroups([]), []);
});

test("trash days left", () => {
  const now = +new Date("2026-12-23T00:00:00Z");
  assert.equal(trashDaysLeft("2026-12-23T00:00:00Z", now), 30);
  assert.equal(trashDaysLeft("2026-12-03T00:00:00Z", now), 10);
  assert.equal(trashDaysLeft("2026-11-01T00:00:00Z", now) < 0, true);
  assert.equal(trashDaysLeft("garbage", now), 30);
});

test("executable names + mime mismatch", () => {
  for (const n of ["setup.exe", "x.MSI", "run.sh", "app.apk", "tool.jar", "a.bAT"]) assert.equal(isExecutableName(n), true, n);
  for (const n of ["song.mp3", "photo.jpg", "notes.txt", "archive.zip", "noext"]) assert.equal(isExecutableName(n), false, n);
  assert.match(mimeMismatchNote("song.mp3", "image/png")!, /Type mismatch/);
  assert.match(mimeMismatchNote("doc.pdf", "audio/mpeg")!, /Type mismatch/);
  assert.equal(mimeMismatchNote("song.mp3", "audio/mpeg"), null);
  assert.equal(mimeMismatchNote("song.mp3", "application/octet-stream"), null); // generic mime makes no claim
  assert.equal(mimeMismatchNote("song.mp3", null), null);
  assert.equal(mimeMismatchNote("weird.xyz", "image/png"), null); // unknown extension
});

test("offline cap note", () => {
  assert.equal(offlineCapNote(50 * 1024 * 1024), null);
  assert.match(offlineCapNote(150 * 1024 * 1024)!, /100 MB/);
});

test("playlist order: next/prev with repeat modes", () => {
  const order = [0, 1, 2];
  assert.equal(nextTrackPos(order, 0, "off", true), 1);
  assert.equal(nextTrackPos(order, 2, "off", true), -1);
  assert.equal(nextTrackPos(order, 2, "all", true), 0);
  assert.equal(nextTrackPos(order, 1, "one", true), 1);
  assert.equal(nextTrackPos(order, 1, "one", false), 2); // manual skip still advances
  assert.equal(nextTrackPos([], 0, "all", true), -1);
  assert.equal(prevTrackPos(order, 0), 0);
  assert.equal(prevTrackPos(order, 2), 1);
});

test("shuffle is a permutation and honours the injected RNG", () => {
  assert.deepEqual(shuffledOrder(4, () => 0), [1, 2, 3, 0]);
  const o = shuffledOrder(50);
  assert.deepEqual([...o].sort((a, b) => a - b), Array.from({ length: 50 }, (_, i) => i));
  assert.deepEqual(shuffledOrder(0), []);
});

test("activity feed merges, dedupes and sorts newest first", () => {
  const ev = buildActivity([
    { id: "a", kind: "upload", name: "x", at: 100, deviceLocal: false },
    { id: "b", kind: "download", name: "y", at: 300, deviceLocal: true },
    { id: "a", kind: "upload", name: "x", at: 100, deviceLocal: false },
    { id: "c", kind: "share", name: "z", at: 200, deviceLocal: false },
    { id: "bad", kind: "upload", name: "n", at: Number.NaN, deviceLocal: false },
  ]);
  assert.deepEqual(ev.map((e) => e.id), ["b", "c", "a"]);
  assert.deepEqual(buildActivity([]), []);
});
