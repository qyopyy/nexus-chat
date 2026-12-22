import assert from "node:assert/strict";
import test from "node:test";
import { bulkCopyText, isSelected, selectable, toggleSelected } from "./messageSelect.ts";
import type { Message } from "./types.ts";

const msg = (over: Partial<Message>): Message => ({
  id: "m1",
  conversation_id: "c1",
  author_id: "u1",
  content: "hello",
  reply_to_id: null,
  attachment_url: null,
  attachment_name: null,
  attachment_type: null,
  edited_at: null,
  deleted_at: null,
  created_at: new Date(2026, 0, 2, 14, 5).toISOString(),
  ...over,
});

test("toggleSelected adds, removes, never duplicates", () => {
  let ids = toggleSelected([], "a");
  ids = toggleSelected(ids, "b");
  assert.deepEqual(ids, ["a", "b"]);
  ids = toggleSelected(ids, "a");
  assert.deepEqual(ids, ["b"]);
  assert.equal(isSelected(ids, "b"), true);
  assert.equal(isSelected(ids, "a"), false);
});

test("selectable excludes deleted and pending", () => {
  assert.equal(selectable(msg({})), true);
  assert.equal(selectable(msg({ deleted_at: new Date().toISOString() })), false);
  assert.equal(selectable(msg({ pending: true })), false);
});

test("bulkCopyText formats name, time and text blocks", () => {
  const out = bulkCopyText(
    [msg({ content: "first" }), msg({ id: "m2", author_id: "u2", content: "second", created_at: new Date(2026, 0, 2, 9, 7).toISOString() })],
    (id) => (id === "u1" ? "Ana" : "Bo"),
  );
  assert.equal(out, "Ana · 14:05\nfirst\n\nBo · 09:07\nsecond");
});

test("bulkCopyText renders attachments as [file name]", () => {
  const out = bulkCopyText([msg({ content: "", attachment_url: "x", attachment_name: "beat.mp3" })], () => "Ana");
  assert.equal(out, "Ana · 14:05\n[beat.mp3]");
  const both = bulkCopyText([msg({ content: "listen", attachment_url: "x", attachment_name: "beat.mp3" })], () => "Ana");
  assert.equal(both, "Ana · 14:05\nlisten\n[beat.mp3]");
});
