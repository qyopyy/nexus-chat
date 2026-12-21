import assert from "node:assert/strict";
import test from "node:test";
import { applyMention, filterMentionCandidates, mentionQueryAt, mentionedUsernames } from "./mentions.ts";

test("mention query starts at a word-boundary @ and stops at whitespace", () => {
  assert.deepEqual(mentionQueryAt("hey @mar", 8), { start: 4, query: "mar" });
  assert.deepEqual(mentionQueryAt("@q", 2), { start: 0, query: "q" });
  assert.equal(mentionQueryAt("mail a@b", 8), null);
  assert.equal(mentionQueryAt("hey @mar tin", 13), null);
  assert.equal(mentionQueryAt("no at here", 10), null);
});

test("candidates rank username prefix before substring matches", () => {
  const list = [
    { id: "1", username: "xmartin", displayName: "X Martin" },
    { id: "2", username: "martin", displayName: "Martin" },
    { id: "3", username: "kicsiden", displayName: "Martian Fan" },
    { id: "4", username: "zoe", displayName: "Zoe" },
  ];
  const out = filterMentionCandidates(list, "mar");
  assert.deepEqual(out.map((c) => c.id), ["2", "3", "1"]);
  assert.equal(filterMentionCandidates(list, "", 2).length, 2);
});

test("applyMention swaps the partial query for @username", () => {
  const out = applyMention("hey @mar check this", 8, "martin");
  assert.equal(out?.text, "hey @martin check this");
  assert.equal(out?.caret, 12);
  assert.equal(applyMention("plain", 5, "martin"), null);
});

test("mentionedUsernames extracts unique lowercase handles", () => {
  assert.deepEqual(mentionedUsernames("yo @Martin and @kicsiden, cc a@b.com @martin"), ["martin", "kicsiden"]);
});
