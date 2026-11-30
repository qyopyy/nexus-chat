import test from "node:test";
import assert from "node:assert/strict";
import { cleanMailName, formatLetter, letterProblem, markRead, searchLetters, unreadCount, upsertLetter, type Letter } from "./mail.ts";

const row = (over: Partial<Letter>): Letter => ({ id: "1", folder: "inbox", to: "me", from: "ada", subject: "Hello", body: "Hi there", at: 1, read: false, ...over });

test("a letter needs a username, a subject and a message", () => {
  assert.equal(letterProblem("@", "Hi", "Body"), "Write the Nexus username you are sending to.");
  assert.equal(letterProblem("ada", "  ", "Body"), "Add a subject.");
  assert.equal(letterProblem("ada", "Hi", "  "), "Write a message.");
  assert.equal(letterProblem("@Ada", "Hi", "Body"), null);
  assert.equal(cleanMailName("@@Ada<script>"), "Adascript");
});

test("the chat copy keeps the subject on its own line", () => {
  assert.equal(formatLetter("  Hello  ", "See you"), "Hello\n\nSee you");
  assert.equal(formatLetter("", "See you"), "See you");
});

test("search, unread and drafts stay in order", () => {
  const list = [row({}), row({ id: "2", folder: "sent", subject: "Invoice", read: true }), row({ id: "3", folder: "drafts", body: "later", read: true })];
  assert.equal(unreadCount(list), 1);
  assert.deepEqual(searchLetters(list, "invoice").map((l) => l.id), ["2"]);
  assert.equal(markRead(list, "1")[0].read, true);
  const next = upsertLetter(list, row({ id: "9", subject: "New" }));
  assert.equal(next[0].id, "9");
  assert.equal(next.filter((l) => l.id === "1").length, 1);
});
