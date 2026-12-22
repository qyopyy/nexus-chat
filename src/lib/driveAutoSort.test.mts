import assert from "node:assert/strict";
import test from "node:test";
import { AUTO_FOLDER, classifyUpload, folderSummary, folderSummaryText, planRootSort, routeUploadFolder } from "./driveAutoSort.ts";

test("audio goes to Music by extension or MIME", () => {
  assert.equal(classifyUpload({ name: "track.mp3" }), "Music");
  assert.equal(classifyUpload({ name: "master.wav", mime: "" }), "Music");
  assert.equal(classifyUpload({ name: "noext", mime: "audio/mpeg" }), "Music");
  assert.equal(classifyUpload({ name: "take.m4a", mime: "audio/mp4" }), "Music");
  assert.equal(classifyUpload({ name: "loop.flac" }), "Music");
});

test("stem signals win over Music", () => {
  assert.equal(classifyUpload({ name: "kick.wav", kind: "stem" }), "Stems");
  assert.equal(classifyUpload({ name: "kick.wav", relPath: "Album/Stems/kick.wav" }), "Stems");
  assert.equal(classifyUpload({ name: "Song (Stems).zip" }), "Stems");
  assert.equal(classifyUpload({ name: "song_stems.wav" }), "Stems");
  assert.equal(classifyUpload({ name: "vox - STEM.mp3" }), "Stems");
  // a song merely about bass is not a stem
  assert.equal(classifyUpload({ name: "Bassline Dreams.mp3" }), "Music");
  assert.equal(classifyUpload({ name: "Drum&Bass Mix.mp3" }), "Music");
});

test("images go to Photos, video to Media", () => {
  assert.equal(classifyUpload({ name: "cover.png" }), "Photos");
  assert.equal(classifyUpload({ name: "shot.heic", mime: "image/heic" }), "Photos");
  assert.equal(classifyUpload({ name: "art.jpg", kind: "artwork" }), "Photos");
  assert.equal(classifyUpload({ name: "clip.mp4" }), "Media");
  assert.equal(classifyUpload({ name: "show.mov", mime: "video/quicktime" }), "Media");
  assert.equal(classifyUpload({ name: "raw", kind: "video" }), "Media");
});

test("documents and archives go to Docs", () => {
  assert.equal(classifyUpload({ name: "contract.pdf" }), "Docs");
  assert.equal(classifyUpload({ name: "lease.docx" }), "Docs");
  assert.equal(classifyUpload({ name: "notes.txt" }), "Docs");
  assert.equal(classifyUpload({ name: "splits.csv" }), "Docs");
  assert.equal(classifyUpload({ name: "backup.zip" }), "Docs");
  assert.equal(classifyUpload({ name: "pack.7z", mime: "application/x-7z-compressed" }), "Docs");
  assert.equal(classifyUpload({ name: "anything", kind: "contract" }), "Docs");
  assert.equal(classifyUpload({ name: "anything", mime: "application/pdf" }), "Docs");
});

test("unknown types stay put (null)", () => {
  assert.equal(classifyUpload({ name: "project.als" }), null);
  assert.equal(classifyUpload({ name: "preset.fxp", mime: "application/octet-stream" }), null);
  assert.equal(classifyUpload({ name: "data.json", mime: "application/json" }), null);
});

test("routing: explicit folder always wins, root + auto-sort routes by type", () => {
  const mp3 = { name: "song.mp3" };
  assert.equal(routeUploadFolder(mp3, { targetFolder: "Projects/EP", autoSort: true }), "Projects/EP");
  assert.equal(routeUploadFolder(mp3, { targetFolder: "Projects/EP", autoSort: false }), "Projects/EP");
  assert.equal(routeUploadFolder(mp3, { targetFolder: "", autoSort: true }), "Music");
  assert.equal(routeUploadFolder(mp3, { targetFolder: "", autoSort: false }), "");
  assert.equal(routeUploadFolder({ name: "x.als" }, { targetFolder: "", autoSort: true }), "");
  assert.equal(routeUploadFolder({ name: "a.png" }, { targetFolder: " / ", autoSort: true }), "Photos");
});

test("planRootSort only proposes root files with a known type", () => {
  const moves = planRootSort([
    { id: "1", name: "song.mp3", folder: "" },
    { id: "2", name: "cover.png", folder: "" },
    { id: "3", name: "old.wav", folder: "Music" }, // already filed — untouched
    { id: "4", name: "mystery.als", folder: "" }, // unknown type — stays
    { id: "5", name: "kick.wav", kind: "stem", folder: "" },
    { id: "6", name: "doc.pdf", folder: " " },
  ]);
  assert.deepEqual(
    moves.map((m) => [m.id, m.to]),
    [
      ["6", "Docs"],
      ["1", "Music"],
      ["2", "Photos"],
      ["5", "Stems"],
    ],
  );
  assert.equal(AUTO_FOLDER.music, "Music");
});

test("folderSummary groups and labels the root", () => {
  const entries = [{ folder: "Music" }, { folder: "Music" }, { folder: "Photos" }, { folder: "" }, { folder: "Music/" }];
  assert.deepEqual(folderSummary(entries), [
    { folder: "Music", label: "Music", count: 3 },
    { folder: "", label: "Drive root", count: 1 },
    { folder: "Photos", label: "Photos", count: 1 },
  ]);
  assert.equal(folderSummaryText(entries), "3 → Music · 1 → Drive root · 1 → Photos");
  assert.equal(folderSummaryText([]), "");
});
