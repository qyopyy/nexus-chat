import assert from "node:assert/strict";
import test from "node:test";
import { nicknameFor, noteFor, sanitizeEntry, useFriendNotes } from "./friendNotes.ts";

test("sanitizeEntry trims, caps and drops empties", () => {
  assert.deepEqual(sanitizeEntry({ nickname: "  Ana  ", note: " likes beats " }), { nickname: "Ana", note: "likes beats" });
  assert.equal(sanitizeEntry({ nickname: "x".repeat(100) })?.nickname?.length, 32);
  assert.equal(sanitizeEntry({ note: "y".repeat(900) })?.note?.length, 500);
  assert.equal(sanitizeEntry({ nickname: "   ", note: "" }), null);
  assert.equal(sanitizeEntry(null), null);
  assert.equal(sanitizeEntry("junk"), null);
  assert.deepEqual(sanitizeEntry({ nickname: 42 }), null);
});

test("nicknameFor / noteFor read entries", () => {
  const byUser = { u1: { nickname: "Boss", note: "met at the studio" }, u2: { note: "only note" } };
  assert.equal(nicknameFor(byUser, "u1"), "Boss");
  assert.equal(noteFor(byUser, "u1"), "met at the studio");
  assert.equal(nicknameFor(byUser, "u2"), null);
  assert.equal(nicknameFor(byUser, "ghost"), null);
  assert.equal(noteFor(byUser, "ghost"), null);
});

test("store setEntry sanitizes and clearEntry removes", () => {
  useFriendNotes.setState({ byUser: {} });
  useFriendNotes.getState().setEntry("u1", { nickname: "  Boss " });
  assert.equal(useFriendNotes.getState().byUser.u1.nickname, "Boss");
  useFriendNotes.getState().setEntry("u1", { nickname: "", note: "" });
  assert.equal(useFriendNotes.getState().byUser.u1, undefined);
  useFriendNotes.getState().setEntry("u2", { note: "hi" });
  useFriendNotes.getState().clearEntry("u2");
  assert.deepEqual(useFriendNotes.getState().byUser, {});
});
