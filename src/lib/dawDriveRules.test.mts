import assert from "node:assert/strict";
import test from "node:test";
import {
  DRIVE_FILE_MAX,
  DRIVE_FOLDER,
  DRIVE_KIND,
  type DriveEntry,
  copiesOf,
  copyLine,
  copyState,
  driveEntry,
  driveLink,
  drivePath,
  fitsInDrive,
  freeDriveName,
  openable,
  readDriveLink,
  readSongNote,
  songNote,
  studioOpens,
  tooLargeText,
  wavBytes,
} from "./dawDriveRules.ts";
import { encodeWav } from "./daw.ts";

const file = (over: Partial<DriveEntry>): DriveEntry => ({ id: "f", name: "Song.wav", folder: "", bytes: 10, mime: null, path: "u/f/x", note: null, at: 0, durationMs: null, ...over });

test("every folder fits the column and lies under the studio's own", () => {
  for (const f of Object.values(DRIVE_FOLDER)) {
    assert.ok(f.startsWith("999 Studio/"));
    assert.ok(f.length <= 100);
  }
  const allowed = new Set(["file", "master", "stem", "demo", "mix", "artwork", "contract", "video"]);
  for (const k of Object.values(DRIVE_KIND)) assert.ok(allowed.has(k));
});

test("a song's copy is found by its id, whatever it is called", () => {
  const id = "prj_k3x9-A1";
  assert.deepEqual(readSongNote(songNote(id, 1766875000123)), { songId: id, version: 1766875000123 });
  assert.equal(readSongNote("my own note"), null);
  assert.equal(readSongNote("999 Studio song x y, version 3"), null);
  assert.equal(readSongNote(null), null);
  const files = [
    file({ id: "old", at: 1, note: songNote(id, 1), name: "First name.999studio" }),
    file({ id: "new", at: 5, note: songNote(id, 2), name: "New name.999studio" }),
    file({ id: "other", at: 9, note: songNote("prj_zzz", 2) }),
    file({ id: "plain", at: 9 }),
  ];
  assert.deepEqual(
    copiesOf(files, id).map((f) => f.id),
    ["new", "old"],
  );
});

test("a copy is up to date only when it holds this very version", () => {
  const copy = file({ at: 1_000_000, note: songNote("s", 500) });
  assert.equal(copyState(null, 500), "none");
  assert.equal(copyState(copy, 500), "current");
  assert.equal(copyState(copy, 501), "changed");
  assert.equal(copyState(copy, 499), "changed"); // saved from another device that is further along
  assert.match(copyLine(copy, 500, 1_000_000 + 600_000), /since 10 min ago, up to date/);
  assert.match(copyLine(copy, 501, 1_000_000 + 600_000), /10 min ago\. The song is different here now/);
  assert.match(copyLine(null, 1, 1), /^Not in/);
});

test("exports get a free name; upper and lower case are the same name", () => {
  const files = [
    { name: "Night.wav", folder: "999 Studio/Exports" },
    { name: "night 2.WAV", folder: "999 studio/exports/" },
    { name: "Night 3.wav", folder: "Elsewhere" },
  ];
  assert.equal(freeDriveName("Night.wav", files, "999 Studio/Exports"), "Night 3.wav");
  assert.equal(freeDriveName("Night.mp3", files, "999 Studio/Exports"), "Night.mp3");
  assert.equal(freeDriveName("noext", [{ name: "NoExt", folder: "a" }], "a"), "noext 2");
});

test("storage keys stay in the owner's folder and hold plain characters only", () => {
  const p = drivePath("11111111-1111-4111-8111-111111111111", "aaaa", "../Éjjeli út / 100% (végső).999studio");
  assert.match(p, /^11111111-1111-4111-8111-111111111111\/aaaa\/[A-Za-z0-9._-]+$/);
  assert.ok(p.endsWith(".999studio"));
  assert.ok(!p.includes(".."));
  assert.match(drivePath("u", "i", "夜.wav"), /^u\/i\/wav$|^u\/i\/[A-Za-z0-9._-]+$/);
  assert.equal(drivePath("u", "i", "夜"), "u/i/file");
});

test("a WAV's size is known before it is rendered", () => {
  for (const bits of [16, 24] as const) assert.equal(wavBytes(1000 / 44100, bits), encodeWav([new Float32Array(1000), new Float32Array(1000)], 44100, bits).length);
});

test("too long for a WAV in Drive: the same quality as FLAC is offered, then something that fits", () => {
  assert.equal(fitsInDrive("wav16", 60).fits, true);
  assert.equal(fitsInDrive("wav24", 180).fits, true); // 47.6 MB
  assert.deepEqual({ ...fitsInDrive("wav24", 240), about: 0 }, { fits: false, about: 0, instead: "flac24" });
  assert.deepEqual({ ...fitsInDrive("wav16", 330), about: 0 }, { fits: false, about: 0, instead: "flac16" });
  assert.equal(fitsInDrive("flac24", 240).fits, true); // the music decides: not refused beforehand
  assert.equal(fitsInDrive("wav24", 1200).instead, "mp3"); // twenty minutes: only MP3 fits
  assert.deepEqual(fitsInDrive("mp3", 3600), { fits: false, about: 144_000_000, instead: null });
});

test("a file that is too large says what to do about it", () => {
  for (const what of ["project", "backup", "stems", "mix", "midi", "picture"] as const) {
    const t = tooLargeText("Song.wav", DRIVE_FILE_MAX * 2, what);
    assert.match(t, /^Song\.wav is 100 MB, and one file in Nexus Drive can be up to 50 MB\. \S/);
  }
});

test("what the studio opens from Drive", () => {
  assert.equal(studioOpens("Night.999studio"), "project");
  assert.equal(studioOpens("Night.999studio.zip"), "project");
  assert.equal(studioOpens("All songs.999BACKUP"), "backup");
  assert.equal(studioOpens("beat.WAV"), "audio");
  assert.equal(studioOpens("memo", "audio/mp4"), "audio");
  assert.equal(studioOpens("song.mid", "audio/midi"), null);
  assert.equal(studioOpens("list.m3u8", "audio/mpegurl"), null);
  assert.equal(studioOpens("photo.jpg", "image/jpeg"), null);
  assert.equal(studioOpens("stems.zip"), null);
  const files = [file({ id: "a", name: "a.wav", at: 1 }), file({ id: "b", name: "b.999studio", at: 3, folder: "999 Studio/Projects" }), file({ id: "c", name: "c.pdf", at: 9 }), file({ id: "d", name: "d.mp3", at: 2 })];
  assert.deepEqual(
    openable(files).map((x) => x.file.id),
    ["b", "d", "a"],
  );
  assert.deepEqual(
    openable(files, "", "audio").map((x) => x.file.id),
    ["d", "a"],
  );
  assert.deepEqual(
    openable(files, "projects").map((x) => x.file.id),
    ["b"],
  );
});

test("links from the Drive app", () => {
  const id = "0b2f6c3e-1a2b-4c3d-8e4f-5a6b7c8d9e0f";
  assert.equal(readDriveLink(driveLink(id).split("/daw/app")[1]), id);
  assert.equal(readDriveLink("?drive=../../etc"), null);
  assert.equal(readDriveLink("?preset=x"), null);
});

test("rows from the database are checked, not trusted", () => {
  assert.equal(driveEntry(null), null);
  assert.equal(driveEntry({ id: "1", name: "x" }), null);
  const e = driveEntry({ id: "1", name: "x.wav", path: "u/1/x", bytes: "123", folder: null, created_at: "2026-12-27T10:00:00Z", duration_ms: 5 });
  assert.deepEqual(e, { id: "1", name: "x.wav", folder: "", bytes: 123, mime: null, path: "u/1/x", note: null, at: Date.UTC(2026, 11, 27, 10), durationMs: 5 });
});
