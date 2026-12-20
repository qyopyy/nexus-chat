import test from "node:test";
import assert from "node:assert/strict";
import {
  ago,
  captionHasHashtag,
  coverPath,
  extractHashtags,
  feedPageDone,
  feedRequestBefore,
  fmt,
  insertGrantBlocked,
  isMemoryOnLocalDay,
  mediaKind,
  mergeUniqueById,
  oldestCreatedAt,
} from "./gramCore.ts";

test("hashtags are unique, lowercased, and exact", () => {
  assert.deepEqual(extractHashtags("New #Phonk drop #phonk #Night_Drive"), ["phonk", "night_drive"]);
  assert.equal(captionHasHashtag("listen to #pop tonight", "pop"), true);
  assert.equal(captionHasHashtag("listen to #popular tonight", "pop"), false);
  assert.equal(captionHasHashtag("no tags", "pop"), false);
});

test("mediaKind uses MIME type, then the file name", () => {
  assert.equal(mediaKind({ type: "video/mp4", name: "clip.bin" }), "video");
  assert.equal(mediaKind({ type: "", name: "IMG_1001.HEIC" }), "image");
  assert.equal(mediaKind({ type: "", name: "story.MOV" }), "video");
  assert.equal(mediaKind({ type: "application/pdf", name: "notes.pdf" }), null);
});

test("coverPath prefers a video poster and falls back to the file", () => {
  assert.equal(coverPath({ type: "video", path: "a/v.mp4", poster: "a/p.jpg" }), "a/p.jpg");
  assert.equal(coverPath({ type: "video", path: "a/v.mp4", poster: null }), "a/v.mp4");
  assert.equal(coverPath({ type: "image", path: "a/p.jpg" }), "a/p.jpg");
  assert.equal(coverPath(null), "");
});

test("discover feed pages use a created_at cursor instead of a null first page", () => {
  const now = Date.parse("2026-12-20T12:00:00.000Z");
  assert.equal(feedRequestBefore("following", null, now), null);
  assert.equal(feedRequestBefore("discover", null, now), "2026-12-21T12:00:00.000Z");
  assert.equal(feedRequestBefore("discover", "2026-12-19T00:00:00.000Z", now), "2026-12-19T00:00:00.000Z");
});

test("pagination helpers keep unique posts and the oldest cursor", () => {
  const merged = mergeUniqueById([{ id: "a" }, { id: "b" }], [{ id: "b" }, { id: "c" }]);
  assert.deepEqual(merged.map((r) => r.id), ["a", "b", "c"]);
  assert.equal(
    oldestCreatedAt([
      { created_at: "2026-12-20T10:00:00.000Z" },
      { created_at: "2026-12-18T10:00:00.000Z" },
      { created_at: "2026-12-19T10:00:00.000Z" },
    ]),
    "2026-12-18T10:00:00.000Z",
  );
  assert.equal(feedPageDone(14, 15), true);
  assert.equal(feedPageDone(15, 15), false);
});

test("memories use the viewer's local calendar day", () => {
  const now = new Date(2026, 11, 20, 21, 0, 0);
  assert.equal(isMemoryOnLocalDay(new Date(2024, 11, 20, 8, 0, 0).toISOString(), now), true);
  assert.equal(isMemoryOnLocalDay(new Date(2024, 11, 19, 8, 0, 0).toISOString(), now), false);
  assert.equal(isMemoryOnLocalDay(new Date(2026, 11, 20, 8, 0, 0).toISOString(), now), false);
});

test("insert grant errors retry without optional post columns", () => {
  assert.equal(insertGrantBlocked("permission denied for column mood of table gram_posts"), true);
  assert.equal(insertGrantBlocked("Could not find the 'genre' column"), true);
  assert.equal(insertGrantBlocked("new row violates row-level security policy"), false);
});

test("fmt and ago stay compact", () => {
  assert.equal(fmt(999), "999");
  assert.equal(fmt(1500), "1.5K");
  assert.equal(ago("2026-12-20T12:00:00.000Z", Date.parse("2026-12-20T12:00:20.000Z")), "now");
});
