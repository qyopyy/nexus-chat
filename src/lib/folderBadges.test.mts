import { test } from "node:test";
import assert from "node:assert/strict";
import { badgeLabel, folderUnread, folderUnreadMap } from "./folderBadges.ts";

const folder = { id: "f1", conversationIds: ["a", "b", "c"] };
const unread = { a: 2, b: 0, c: 5, z: 9 };

test("folder unread totals only its own conversations", () => {
  assert.equal(folderUnread(folder, unread), 7);
  assert.equal(folderUnread({ id: "f2", conversationIds: [] }, unread), 0);
  assert.equal(folderUnread(folder, {}), 0);
});

test("muted conversations are excluded", () => {
  assert.equal(folderUnread(folder, unread, new Set(["c"])), 2);
});

test("map only carries folders with something waiting", () => {
  const m = folderUnreadMap([folder, { id: "f2", conversationIds: ["z"] }, { id: "f3", conversationIds: ["b"] }], unread);
  assert.equal(m.get("f1"), 7);
  assert.equal(m.get("f2"), 9);
  assert.equal(m.has("f3"), false);
});

test("badge labels cap at 99+", () => {
  assert.equal(badgeLabel(3), "3");
  assert.equal(badgeLabel(99), "99");
  assert.equal(badgeLabel(140), "99+");
  assert.equal(badgeLabel(-2), "0");
});
