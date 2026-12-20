import test from "node:test";
import assert from "node:assert/strict";
import { extractMentions, mergeGramActivity, threadComments } from "./gramSocialCore.ts";

test("mentions are unique and lowercased", () => {
  assert.deepEqual(extractMentions("Hi @Qyopy and @kicsiden, again @qyopy"), ["qyopy", "kicsiden"]);
  assert.deepEqual(extractMentions("no mentions here"), []);
});

test("activity is newest first", () => {
  const rows = mergeGramActivity([
    { id: "a", kind: "like", actorId: "1", postId: "p", text: "liked", createdAt: "2026-12-19T10:00:00Z" },
    { id: "b", kind: "follow", actorId: "2", postId: null, text: "followed", createdAt: "2026-12-19T12:00:00Z" },
  ]);
  assert.equal(rows[0]?.id, "b");
});

test("replies stay under the comment they answer", () => {
  const threaded = threadComments([
    { id: 1, parent_id: null },
    { id: 2, parent_id: 1 },
    { id: 3, parent_id: null },
    { id: 4, parent_id: 99 },
  ]);
  assert.deepEqual(
    threaded.map((r) => [r.comment.id, r.depth]),
    [
      [1, 0],
      [2, 1],
      [3, 0],
      [4, 0],
    ],
  );
});
