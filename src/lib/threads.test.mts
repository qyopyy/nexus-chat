import { test } from "node:test";
import assert from "node:assert/strict";
import { buildThreads, threadMessages, threadRootOf, type ThreadMessage } from "./threads.ts";

const M = (id: string, reply_to_id: string | null, at: string, author = "u1"): ThreadMessage => ({ id, reply_to_id, author_id: author, created_at: at });

test("empty set builds no threads", () => {
  assert.equal(buildThreads([]).size, 0);
  assert.deepEqual(threadMessages([], "x"), []);
});

test("flat replies form one thread on the root", () => {
  const msgs = [M("a", null, "2026-01-01T00:00:00Z"), M("b", "a", "2026-01-01T00:01:00Z", "u2"), M("c", "a", "2026-01-01T00:02:00Z")];
  const t = buildThreads(msgs);
  assert.equal(t.size, 1);
  assert.equal(t.get("a")?.count, 2);
  assert.deepEqual(t.get("a")?.participants, ["u2", "u1"]);
  assert.deepEqual(threadMessages(msgs, "a").map((m) => m.id), ["a", "b", "c"]);
});

test("nested replies join the root thread transitively", () => {
  const msgs = [M("a", null, "2026-01-01T00:00:00Z"), M("b", "a", "2026-01-01T00:01:00Z"), M("c", "b", "2026-01-01T00:02:00Z"), M("d", null, "2026-01-01T00:03:00Z")];
  const t = buildThreads(msgs);
  assert.equal(t.get("a")?.count, 2);
  assert.equal(t.has("d"), false);
  assert.equal(threadRootOf(msgs, "c"), "a");
  assert.equal(threadRootOf(msgs, "d"), "d");
});

test("deleted replies do not count", () => {
  const msgs: ThreadMessage[] = [
    M("a", null, "2026-01-01T00:00:00Z"),
    { ...M("b", "a", "2026-01-01T00:01:00Z"), deleted_at: "2026-01-01T01:00:00Z" },
  ];
  assert.equal(buildThreads(msgs).size, 0);
});

test("orphan replies (parent not loaded) become their own root", () => {
  const msgs = [M("b", "missing", "2026-01-01T00:01:00Z"), M("c", "b", "2026-01-01T00:02:00Z")];
  const t = buildThreads(msgs);
  assert.equal(t.get("b")?.count, 1);
  assert.equal(threadRootOf(msgs, "c"), "b");
});
