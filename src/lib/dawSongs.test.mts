import { test } from "node:test";
import assert from "node:assert/strict";
import { SONG_SORTS, fileSavedLine, fileSizeLine, fileState, filterSongs, markFileSaved, parseFileSaved, parseSongSort, sortSongs, type SongLike } from "./dawSongs.ts";

const NOW = Date.parse("2026-12-27T20:00:00Z");
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const song = (id: string, o: Partial<SongLike> = {}): SongLike => ({ id, name: id, bpm: 120, createdAt: NOW - 10 * DAY, updatedAt: NOW - HOUR, ...o });

test("songs sort every offered way, and ties fall back to the name", () => {
  const songs = [
    song("a", { name: "Verse 10", bpm: 140, updatedAt: NOW - 3 * HOUR, createdAt: NOW - 2 * DAY }),
    song("b", { name: "verse 2", bpm: 90, updatedAt: NOW - HOUR, createdAt: NOW - 9 * DAY }),
    song("c", { name: "Anthem", bpm: 140, updatedAt: NOW - 3 * HOUR, createdAt: NOW - 5 * DAY }),
  ];
  const ids = (sort: Parameters<typeof sortSongs>[1]) => sortSongs(songs, sort).map((s) => s.id).join("");
  assert.equal(ids("recent"), "bca", "newest change first; the two changed at the same moment go by name");
  assert.equal(ids("name"), "cba", "any case, and 2 before 10");
  assert.equal(ids("oldest"), "bca");
  assert.equal(ids("tempo"), "bca", "slow to fast; equal tempos by name");
  assert.equal(songs[0].id, "a", "the list handed in is not changed");
  assert.deepEqual(SONG_SORTS.map((s) => s.id), ["recent", "name", "oldest", "tempo"]);
  assert.equal(parseSongSort("tempo"), "tempo");
  assert.equal(parseSongSort("vibes"), "recent");
  assert.equal(parseSongSort(null), "recent");
});

test("search finds a song by name or by tempo", () => {
  const songs = [song("a", { name: "Night drive", bpm: 140 }), song("b", { name: "Morning 140", bpm: 92 }), song("c", { name: "Late bus", bpm: 139.6 })];
  const ids = (q: string) => filterSongs(songs, q).map((s) => s.id).join("");
  assert.equal(ids(""), "abc");
  assert.equal(ids("  NIGHT "), "a");
  assert.equal(ids("140"), "abc", "the name of one, the tempo of two (139.6 rounds to 140)");
  assert.equal(ids("92"), "b");
  assert.equal(ids("zzz"), "");
});

test("a song's menu says whether its last project file is still current", () => {
  const s = song("a", { updatedAt: NOW - HOUR });
  assert.equal(fileState(s, undefined), "never");
  assert.equal(fileSavedLine(s, undefined, NOW), "Not saved as a project file yet.");
  const fresh = { at: NOW - 30 * MIN, updatedAt: NOW - HOUR };
  assert.equal(fileState(s, fresh), "current");
  assert.equal(fileSavedLine(s, fresh, NOW), "Saved as a file 30 min ago. Nothing has changed since.");
  const stale = { at: NOW - 3 * DAY, updatedAt: NOW - 3 * DAY };
  assert.equal(fileState(s, stale), "changed");
  assert.equal(fileSavedLine(s, stale, NOW), "Saved as a file 3 days ago. The song has changed since.");
  assert.equal(fileSavedLine(s, { at: NOW - 20_000, updatedAt: NOW }, NOW), "Saved as a file just now. Nothing has changed since.");
  assert.equal(fileSavedLine(s, { at: NOW - 5 * HOUR, updatedAt: NOW }, NOW), "Saved as a file 5 h ago. Nothing has changed since.");
  assert.equal(fileSavedLine(s, { at: NOW - 30 * HOUR, updatedAt: NOW }, NOW), "Saved as a file yesterday. Nothing has changed since.");
});

test("remembering saved files: marks the songs saved, forgets songs that are gone, survives junk", () => {
  const a = song("a", { updatedAt: 500 });
  const b = song("b", { updatedAt: 700 });
  let map = markFileSaved({}, [a], 1000);
  assert.deepEqual(map, { a: { at: 1000, updatedAt: 500 } });
  map = markFileSaved(map, [a, b], 2000, ["a", "b"]);
  assert.deepEqual(map, { a: { at: 2000, updatedAt: 500 }, b: { at: 2000, updatedAt: 700 } });
  map = markFileSaved(map, [b], 3000, ["b"]);
  assert.deepEqual(map, { b: { at: 3000, updatedAt: 700 } }, "a song that no longer exists is dropped");
  assert.deepEqual(parseFileSaved({ a: { at: 1, updatedAt: 2 }, b: { at: "x", updatedAt: 2 }, c: null, d: { at: 1 } }), { a: { at: 1, updatedAt: 2 } });
  for (const junk of [null, 5, "x", [1]]) assert.deepEqual(parseFileSaved(junk), {});
});

test("the size line before saving or sharing a project file", () => {
  const fmt = (n: number) => `${Math.round(n / 1e6)} MB`;
  assert.equal(fileSizeLine(0, 0, 0, fmt), "No recordings.");
  assert.equal(fileSizeLine(1, 4e6, 0, fmt), "1 recording, about 4 MB.");
  assert.equal(fileSizeLine(3, 12e6, 2, fmt), "3 recordings, about 12 MB. 2 not on this device.");
  assert.equal(fileSizeLine(3, 12e6, 2, fmt, true), "3 recordings, about 12 MB. 2 more from your account.", "with an account they are fetched when the file is made");
});
