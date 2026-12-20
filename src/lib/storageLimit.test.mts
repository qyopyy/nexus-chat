import assert from "node:assert/strict";
import test from "node:test";
import {
  LIVE_STORAGE_OBJECT_MAX,
  STORAGE_PART_MAX,
  formatStorageSize,
  friendlyUploadError,
  overLiveStorageCap,
  storageCapMessage,
} from "./storageLimit.ts";
import { SHIELD_OBJECT_MAX } from "./shieldVault.ts";

test("the live object cap is the Free-plan 50 MiB limit", () => {
  assert.equal(LIVE_STORAGE_OBJECT_MAX, 52_428_800);
  assert.equal(STORAGE_PART_MAX, 48 * 1024 * 1024);
  assert.equal(SHIELD_OBJECT_MAX, STORAGE_PART_MAX);
  assert.equal(overLiveStorageCap(59_019_082), true);
  assert.equal(overLiveStorageCap(48_974_848), false);
});

test("a 413 tus error becomes a message that names the allowed size", () => {
  const raw =
    "tus: unexpected response while creating upload, originated from request (method: POST, url: https://example.storage.supabase.co/storage/v1/upload/resumable, response code: 413, response text: Maximum size exceeded , request id: n/a)";
  assert.equal(
    friendlyUploadError(new Error(raw), 59_019_082),
    "This file is 56 MB. Uploads can be up to 50 MB on the current storage plan.",
  );
  assert.match(storageCapMessage(), /50 MB/);
  assert.equal(formatStorageSize(59019082), "56 MB");
});

test("other tus failures stay readable", () => {
  assert.equal(friendlyUploadError(new Error("tus: failed to upload chunk")), "Upload failed. Check your connection and try again.");
  assert.equal(friendlyUploadError(new Error("Sign in again to upload")), "Sign in again to upload");
});
