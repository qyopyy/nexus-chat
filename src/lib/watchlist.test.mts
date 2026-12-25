import { test } from "node:test";
import assert from "node:assert/strict";
import { addWatch, isWatched, parseWatchlist, removeWatch } from "./watchlist.ts";

test("watchlist (1.98.0): parse tolerates junk and clamps fields", () => {
  assert.deepEqual(parseWatchlist(null), []);
  assert.deepEqual(parseWatchlist("nope"), []);
  assert.deepEqual(parseWatchlist('{"a":1}'), []);
  const rows = parseWatchlist(JSON.stringify([{ userId: "u1", note: "watch", at: 5 }, { userId: "", note: "x", at: 1 }, { nope: true }, { userId: "u2" }]));
  assert.equal(rows.length, 2);
  assert.equal(rows[0]!.userId, "u1");
  assert.equal(rows[1]!.note, "");
  assert.equal(rows[1]!.at, 0);
});

test("watchlist (1.98.0): add dedupes + newest first, remove works", () => {
  let list = addWatch([], { userId: "a", note: "", at: 1 });
  list = addWatch(list, { userId: "b", note: "", at: 2 });
  list = addWatch(list, { userId: "a", note: "again", at: 3 });
  assert.deepEqual(list.map((w) => w.userId), ["a", "b"]);
  assert.equal(list[0]!.note, "again");
  assert.ok(isWatched(list, "b"));
  list = removeWatch(list, "a");
  assert.deepEqual(list.map((w) => w.userId), ["b"]);
});
