import assert from "node:assert/strict";
import test from "node:test";
import { chatAttachmentBlock, chatAttachmentCap, useResumableUpload } from "./attachmentLimit.ts";

test("members stop at 1 GB and admins do not", () => {
  const gb = 1024 * 1024 * 1024;
  assert.equal(chatAttachmentCap(0), gb);
  assert.equal(chatAttachmentCap(2), gb);
  assert.equal(chatAttachmentCap(3), null);
  assert.equal(chatAttachmentCap(4), null);
  assert.equal(chatAttachmentBlock(gb, 0), null);
  assert.match(chatAttachmentBlock(gb + 1, 1) ?? "", /1 GB/);
  assert.equal(chatAttachmentBlock(gb * 8, 3), null);
  assert.equal(chatAttachmentBlock(0, 4), "That file is empty.");
});

test("files of 6 MB and up use a resumable upload", () => {
  assert.equal(useResumableUpload(6 * 1024 * 1024 - 1), false);
  assert.equal(useResumableUpload(6 * 1024 * 1024), true);
});
