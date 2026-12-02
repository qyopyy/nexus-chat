import test from "node:test";
import assert from "node:assert/strict";
import { PROJECT_NOTES, noteCount } from "./projectNotes.ts";

test("release notes are present and titled", () => {
  assert.equal(noteCount(), PROJECT_NOTES.length);
  assert.ok(PROJECT_NOTES.every((item) => item.title && item.body));
});
