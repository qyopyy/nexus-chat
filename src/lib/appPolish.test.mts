import test from "node:test";
import assert from "node:assert/strict";
import { transcodePlan } from "./transcodePlan.ts";
import { catalogHealth, STALE_DRAFT_MS } from "./catalogHealth.ts";
import { nextLesson } from "./lessonNext.ts";
import { pauseActive, pauseMinutesLeft, pauseUntilFrom } from "./sharePause.ts";
import { moveToPlayNext } from "./queueOrder.ts";
import { clampReaderScale, stepReaderScale } from "./readerScale.ts";
import { sortAcetateTracks } from "./acetateSort.ts";
import { linkListText } from "./linkListText.ts";

test("transcode plan renames MOV and MKV and leaves MP4 alone", () => {
  assert.deepEqual(transcodePlan("Clip.MOV", ""), { needs: true, outputName: "Clip.mp4" });
  assert.deepEqual(transcodePlan("film.mkv", "video/x-matroska"), { needs: true, outputName: "film.mp4" });
  assert.equal(transcodePlan("ready.mp4", "video/mp4").needs, false);
  assert.equal(transcodePlan("", "video/quicktime").outputName, "video.mp4");
});

test("catalog health flags missing UPC on submitted rows, missing art, and stale drafts", () => {
  const now = Date.parse("2026-11-30T12:00:00Z");
  const health = catalogHealth(
    [
      { id: "1", title: "Live", status: "live", upc: "", artwork_path: "a.jpg", updated_at: "2026-11-29T00:00:00Z" },
      { id: "2", title: "Draft", status: "draft", upc: null, artwork_path: null, updated_at: "2026-11-01T00:00:00Z" },
      { id: "3", title: "Fresh", status: "draft", upc: null, artwork_path: "b.jpg", updated_at: "2026-11-28T00:00:00Z" },
    ],
    now,
  );
  assert.deepEqual(health.missingUpc.map((row) => row.id), ["1"]);
  assert.deepEqual(health.missingArt.map((row) => row.id), ["2"]);
  assert.deepEqual(health.staleDrafts.map((row) => row.id), ["2"]);
  assert.ok(now - Date.parse("2026-11-01T00:00:00Z") > STALE_DRAFT_MS);
});

test("next lesson prefers the one in progress, then the following one, and skips cancelled", () => {
  const lessons = [
    { id: "a", subject: "Math", start: "2026-11-30T08:00:00Z", end: "2026-11-30T08:45:00Z", room: "12", cancelled: false },
    { id: "b", subject: "Art", start: "2026-11-30T09:00:00Z", end: "2026-11-30T09:45:00Z", room: "", cancelled: true },
    { id: "c", subject: "PE", start: "2026-11-30T10:00:00Z", end: "2026-11-30T10:45:00Z", room: "Gym", cancelled: false },
  ];
  assert.equal(nextLesson(lessons, Date.parse("2026-11-30T08:10:00Z"))?.id, "a");
  assert.equal(nextLesson(lessons, Date.parse("2026-11-30T08:10:00Z"))?.state, "now");
  assert.equal(nextLesson(lessons, Date.parse("2026-11-30T09:10:00Z"))?.id, "c");
  assert.equal(nextLesson(lessons, Date.parse("2026-11-30T11:00:00Z")), null);
});

test("a share pause blocks publishing until the hour ends", () => {
  const now = 1_000_000;
  const until = pauseUntilFrom(now);
  assert.equal(pauseActive(until, now + 1000), true);
  assert.equal(pauseActive(until, until), false);
  assert.equal(pauseMinutesLeft(until, now), 60);
  assert.equal(pauseMinutesLeft(null, now), null);
});

test("play next inserts after the current row and keeps the playhead", () => {
  assert.deepEqual(moveToPlayNext(["a", "b", "c", "d"], 0, 3), { queue: ["a", "d", "b", "c"], index: 0 });
  assert.deepEqual(moveToPlayNext(["a", "b", "c"], 2, 0), { queue: ["b", "c", "a"], index: 1 });
  assert.equal(moveToPlayNext(["a", "b"], 0, 0), null);
  assert.equal(moveToPlayNext(["a", "b"], 0, 1), null);
});

test("reader scale stays on the allowed steps", () => {
  assert.equal(clampReaderScale(1.2), 1.15);
  assert.equal(clampReaderScale(Number.NaN), 1);
  assert.equal(stepReaderScale(1.5, 1), 1.5);
  assert.equal(stepReaderScale(1, -1), 0.9);
});

test("acetate sort orders title, bpm, and newest", () => {
  const rows = [
    { title: "Beta", updated_at: "2026-11-02", bpm: 90 },
    { title: "Alpha", updated_at: "2026-11-03", bpm: null },
    { title: "Gamma", updated_at: "2026-11-01", bpm: 70 },
  ];
  assert.deepEqual(sortAcetateTracks(rows, "title").map((row) => row.title), ["Alpha", "Beta", "Gamma"]);
  assert.deepEqual(sortAcetateTracks(rows, "bpm").map((row) => row.title), ["Gamma", "Beta", "Alpha"]);
  assert.deepEqual(sortAcetateTracks(rows, "new").map((row) => row.title), ["Alpha", "Beta", "Gamma"]);
});

test("link list text skips empty urls and blank labels", () => {
  assert.equal(linkListText([{ label: "Bandcamp", url: "https://bc.example" }, { label: "", url: "https://site.example" }, { url: "  " }]), "Bandcamp\nhttps://bc.example\n\nhttps://site.example");
});
