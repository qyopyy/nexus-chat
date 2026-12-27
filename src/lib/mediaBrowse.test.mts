// The browsing helpers behind Music's tool shelf, the Videos tab and NexusGram's feed filter.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanIds, findTools, noteUse, shelfOrder, togglePin } from "./toolShelf.ts";
import { VIDEO_LENGTHS, VIDEO_SORTS, byLength, nextOf, pickOne, resumable, sortVideos, watchedShare, withProgress } from "./videoBrowse.ts";
import { FEED_KINDS, kindOf, ofKind } from "./feedKinds.ts";

const TOOLS = [
  { id: "isrc", label: "ISRC generator", sub: "Official codes" },
  { id: "upc", label: "UPC / EAN generator", sub: "GS1 barcodes for releases" },
  { id: "master", label: "Quick master", sub: "Loud, clean, streaming-ready" },
  { id: "beats", label: "Beat maker", sub: "16-step drums + 808" },
];

test("the tool finder matches every word against the name and the description", () => {
  assert.deepEqual(findTools(TOOLS, "").map((t) => t.id), ["isrc", "upc", "master", "beats"]);
  assert.deepEqual(findTools(TOOLS, "generator").map((t) => t.id), ["isrc", "upc"]);
  assert.deepEqual(findTools(TOOLS, "  GENERATOR  barcodes ").map((t) => t.id), ["upc"]);
  assert.deepEqual(findTools(TOOLS, "808").map((t) => t.id), ["beats"]);
  assert.deepEqual(findTools(TOOLS, "nothing like this"), []);
});

test("pinned tools come first in the order they were pinned, and at most six are kept", () => {
  assert.deepEqual(shelfOrder(TOOLS, ["beats", "upc"]).map((t) => t.id), ["beats", "upc", "isrc", "master"]);
  assert.deepEqual(shelfOrder(TOOLS, ["gone", "master"]).map((t) => t.id), ["master", "isrc", "upc", "beats"], "a pin for a tool that no longer exists is passed over");
  assert.deepEqual(togglePin([], "upc"), ["upc"]);
  assert.deepEqual(togglePin(["upc", "beats"], "upc"), ["beats"]);
  assert.deepEqual(togglePin(["a", "b", "c", "d", "e", "f"], "g"), ["b", "c", "d", "e", "f", "g"], "the oldest pin makes room");
});

test("recent tools: newest first, each once, the last three", () => {
  let r: string[] = [];
  for (const id of ["isrc", "upc", "isrc", "master", "beats"]) r = noteUse(r, id);
  assert.deepEqual(r, ["beats", "master", "isrc"]);
  assert.deepEqual(cleanIds(["upc", "upc", 7, "nope", "isrc"], ["isrc", "upc"], 6), ["upc", "isrc"]);
  assert.deepEqual(cleanIds("upc", ["upc"], 6), []);
  assert.deepEqual(cleanIds(["isrc", "upc", "master"], ["isrc", "upc", "master"], 2), ["isrc", "upc"]);
});

const V = (id: string, views: number, duration: number | null, day: number, published?: number) => ({ id, views, duration, created_at: `2026-12-${String(day).padStart(2, "0")}T10:00:00Z`, published_at: published ? `2026-12-${String(published).padStart(2, "0")}T10:00:00Z` : null });
const LIST = [V("a", 10, 100, 1), V("b", 500, null, 5), V("c", 500, 1500, 3), V("d", 2, 300, 2, 20)];

test("videos sort by newest, views or length, and ties keep the order they came in", () => {
  assert.deepEqual(sortVideos(LIST, "new").map((v) => v.id), ["d", "b", "c", "a"], "the day it was published counts before the day it was made");
  assert.deepEqual(sortVideos(LIST, "views").map((v) => v.id), ["b", "c", "a", "d"]);
  assert.deepEqual(sortVideos(LIST, "long").map((v) => v.id), ["c", "d", "a", "b"], "unknown length last");
  assert.deepEqual(sortVideos(LIST, "short").map((v) => v.id), ["a", "d", "c", "b"], "and last here too");
  assert.deepEqual(LIST.map((v) => v.id), ["a", "b", "c", "d"], "the list it was given is untouched");
});

test("the length filter has three bands, and a video of unknown length shows under any length alone", () => {
  assert.deepEqual(byLength(LIST, "any").map((v) => v.id), ["a", "b", "c", "d"]);
  assert.deepEqual(byLength(LIST, "short").map((v) => v.id), ["a"]);
  assert.deepEqual(byLength(LIST, "mid").map((v) => v.id), ["d"]);
  assert.deepEqual(byLength(LIST, "long").map((v) => v.id), ["c"]);
  assert.deepEqual(byLength([V("x", 0, 240, 1), V("y", 0, 1200, 1), V("z", 0, 239, 1)], "mid").map((v) => v.id), ["x", "y"], "four and twenty minutes are both in the middle band");
  assert.equal(nextOf(VIDEO_SORTS, "new"), "views");
  assert.equal(nextOf(VIDEO_SORTS, "short"), "new", "round to the first again");
  assert.equal(nextOf(VIDEO_LENGTHS, "any"), "short");
});

test("continue watching lists what was started and not nearly finished, newest first", () => {
  const hist = [
    { id: "barely", at: 9, t: 4, d: 600 },
    { id: "mid", at: 5, t: 120, d: 600 },
    { id: "nearly", at: 8, t: 590, d: 600 },
    { id: "old-style", at: 7, t: 0 },
    { id: "long", at: 6, t: 3000, d: 3600 },
    { id: "last-bit", at: 4, t: 3500, d: 3600 },
  ];
  assert.deepEqual(resumable(hist).map((h) => h.id), ["long", "mid"]);
  assert.deepEqual(resumable(hist, 1).map((h) => h.id), ["long"]);
  assert.equal(watchedShare({ id: "x", at: 0, t: 150, d: 600 }), 0.25);
  assert.equal(watchedShare({ id: "x", at: 0, t: 5 }), 0);
  const next = withProgress(hist, "mid", 200.9, 600.4, 99);
  assert.deepEqual(next[0], { id: "mid", at: 99, t: 200, d: 600 });
  assert.equal(next.filter((h) => h.id === "mid").length, 1, "one entry per video");
  assert.equal(next.length, hist.length);
  assert.deepEqual(withProgress([], "live", 30, NaN, 1)[0], { id: "live", at: 1, t: 30 }, "no length known, none stored");
});

test("surprise me picks one of the list and nothing from an empty one", () => {
  assert.equal(pickOne([], () => 0.5), null);
  assert.equal(pickOne(["a", "b", "c"], () => 0), "a");
  assert.equal(pickOne(["a", "b", "c"], () => 0.5), "b");
  assert.equal(pickOne(["a", "b", "c"], () => 0.9999), "c");
  assert.equal(pickOne(["a", "b", "c"], () => 1), "c", "a generator that returns 1 still lands inside the list");
});

test("the feed filter sorts posts into photos, videos and words", () => {
  const rows = [
    { id: "1", kind: "post" as const, media: [] },
    { id: "2", kind: "post" as const, media: [{ type: "image" as const }, { type: "image" as const }] },
    { id: "3", kind: "post" as const, media: [{ type: "image" as const }, { type: "video" as const }] },
    { id: "4", kind: "short" as const, media: [{ type: "video" as const }] },
    { id: "5", kind: "short" as const, media: [] },
  ];
  assert.deepEqual(rows.map(kindOf), ["words", "photos", "videos", "videos", "videos"]);
  assert.deepEqual(ofKind(rows, "all").map((r) => r.id), ["1", "2", "3", "4", "5"]);
  assert.deepEqual(ofKind(rows, "photos").map((r) => r.id), ["2"]);
  assert.deepEqual(ofKind(rows, "videos").map((r) => r.id), ["3", "4", "5"]);
  assert.deepEqual(ofKind(rows, "words").map((r) => r.id), ["1"]);
  assert.deepEqual(FEED_KINDS.map((k) => k.id), ["all", "photos", "videos", "words"]);
});
