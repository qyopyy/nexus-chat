import assert from "node:assert/strict";
import test from "node:test";
import { MAX_SHIFT_NOTES, addShiftNote, parseShiftNotes, shiftNotesDigest } from "./shiftNotes.ts";

test("shift notes parse defensively and cap the list", () => {
  assert.deepEqual(parseShiftNotes(null), []);
  assert.deepEqual(parseShiftNotes("junk"), []);
  const many = Array.from({ length: MAX_SHIFT_NOTES + 10 }, (_, i) => ({ id: String(i), at: i, author: "a", text: `n${i}` }));
  assert.equal(parseShiftNotes(JSON.stringify(many)).length, MAX_SHIFT_NOTES);
  const added = addShiftNote(parseShiftNotes(JSON.stringify(many)), { id: "x", at: 99999, author: "a", text: "new" });
  assert.equal(added.length, MAX_SHIFT_NOTES);
  assert.equal(added[0]!.text, "new");
});

test("digest includes only recent notes, oldest first", () => {
  const now = Date.parse("2026-12-22T12:00:00Z");
  const notes = [
    { id: "1", at: now - 2 * 3600000, author: "mod1", text: "watching #general" },
    { id: "2", at: now - 30 * 3600000, author: "mod1", text: "old news" },
    { id: "3", at: now - 1 * 3600000, author: "admin", text: "banned a spammer" },
  ];
  const digest = shiftNotesDigest(notes, now);
  assert.match(digest, /watching #general/);
  assert.match(digest, /banned a spammer/);
  assert.doesNotMatch(digest, /old news/);
  assert.ok(digest.indexOf("watching") < digest.indexOf("banned"));
  assert.equal(shiftNotesDigest([], now), "");
});
