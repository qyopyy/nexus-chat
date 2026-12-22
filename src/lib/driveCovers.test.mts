import assert from "node:assert/strict";
import test from "node:test";
import { buildCoverMap, coverNameFor, coverTargetId, isCoverFile, isHiddenDriveFile } from "./driveCovers.ts";
import type { VaultFile } from "./protect.ts";

const ID = "3f6b8f2e-9c1a-4e5d-b8a7-1234567890ab";
const row = (partial: Partial<VaultFile>): VaultFile =>
  ({
    id: "00000000-0000-4000-8000-000000000000",
    owner_id: "u",
    path: "u/x",
    name: "file",
    mime: null,
    bytes: 1,
    folder: "",
    note: null,
    created_at: "2026-01-01T00:00:00Z",
    ...partial,
  }) as VaultFile;

test("cover names are keyed by the audio file id and parse back", () => {
  assert.equal(coverNameFor(ID), `${ID}.cover.jpg`);
  assert.equal(coverTargetId(coverNameFor(ID)), ID);
  assert.equal(coverTargetId(`${ID}.cover.png`), ID);
  assert.equal(coverTargetId("holiday.jpg"), null);
  assert.equal(coverTargetId(`${ID}.jpg`), null);
});

test("sidecars are hidden; ordinary files are not", () => {
  const cover = row({ folder: ".covers", name: coverNameFor(ID) });
  assert.equal(isCoverFile(cover), true);
  assert.equal(isHiddenDriveFile(cover), true);
  assert.equal(isHiddenDriveFile(row({ folder: ".covers", name: "stray.txt" })), true);
  assert.equal(isCoverFile(row({ folder: "Music", name: coverNameFor(ID) })), false);
  assert.equal(isHiddenDriveFile(row({ folder: "Music", name: "song.mp3" })), false);
});

test("buildCoverMap maps audio ids to their sidecar rows", () => {
  const cover = row({ id: "cover-row", folder: ".covers", name: coverNameFor(ID) });
  const map = buildCoverMap([row({ name: "song.mp3" }), cover, row({ folder: ".covers", name: "not-a-cover.txt" })]);
  assert.equal(map.size, 1);
  assert.equal(map.get(ID)?.id, "cover-row");
});
