import assert from "node:assert/strict";
import test from "node:test";
import { previewLine } from "./hundred.ts";

test("chat previews never show encrypted ciphertext", () => {
  assert.equal(previewLine({ content: "nx1:abc123ciphertext" }), "Encrypted message");
  assert.equal(previewLine({ content: "hello" }), "hello");
  assert.equal(previewLine({ content: "nx1:secret", deleted_at: "2026-01-01" }), "Message deleted");
});
