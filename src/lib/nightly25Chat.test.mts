import assert from "node:assert/strict";
import test from "node:test";
import {
  collectDrafts, draftPreview,
  isDateToken, parseDateFilters, withDateToken, dateFilterMatch, quickDay,
  parsePinHistory, mergePinHistory, pinHistoryFor,
  parseQuickPhrases, addQuickPhrase, removeQuickPhrase, DEFAULT_QUICK_PHRASES,
} from "./nightly25Chat.ts";

test("drafts manager: collects only non-empty nexus.draft.* entries, longest first", () => {
  const rows = collectDrafts([
    ["nexus.draft.abc", "hello world"],
    ["nexus.draft.def", "  "],
    ["nexus.draft.ghi", "a much longer draft text"],
    ["nexus.other", "ignore me"],
    ["nexus.draft.jkl", null],
  ]);
  assert.deepEqual(rows.map((r) => r.conversationId), ["ghi", "abc"]);
  assert.equal(rows[0]!.chars, 24);
  assert.equal(draftPreview("line one\nline   two"), "line one line two");
});

test("date filters: token validation rejects impossible dates", () => {
  assert.equal(isDateToken("2026-12-25"), true);
  assert.equal(isDateToken("2026-02-30"), false);
  assert.equal(isDateToken("25-12-2026"), false);
  assert.equal(isDateToken("2026-1-5"), false);
});

test("date filters: parse, replace and match (on: is an exact day)", () => {
  assert.deepEqual(parseDateFilters("cats after:2026-01-01 before:2026-02-01"), { after: "2026-01-01", before: "2026-02-01" });
  assert.deepEqual(parseDateFilters("on:2026-12-25 stuff"), { on: "2026-12-25" });
  assert.equal(withDateToken("cats after:2026-01-01", "after", "2026-03-04"), "cats after:2026-03-04");
  assert.equal(withDateToken("cats after:2026-01-01", "after", null), "cats");
  assert.equal(dateFilterMatch("2026-12-25T10:00:00Z", { on: "2026-12-25" }), true);
  assert.equal(dateFilterMatch("2026-12-24T23:59:00Z", { on: "2026-12-25" }), false);
  assert.equal(dateFilterMatch("2026-01-15T00:00:00Z", { after: "2026-01-01", before: "2026-02-01" }), true);
  assert.equal(dateFilterMatch("2026-02-01T00:00:00Z", { before: "2026-02-01" }), false);
  assert.equal(quickDay(0, new Date(2026, 11, 25)), "2026-12-25");
  assert.equal(quickDay(-1, new Date(2026, 0, 1)), "2025-12-31");
});

test("pin history: merge keeps first-seen time, dedupes and scopes per chat", () => {
  const first = mergePinHistory([], [{ messageId: "m1", conversationId: "c1", author: "Ana", preview: "hi" }], "2026-12-25T00:00:00Z");
  assert.equal(first.length, 1);
  const again = mergePinHistory(first, [{ messageId: "m1", conversationId: "c1", author: "Ana", preview: "hi" }], "2026-12-26T00:00:00Z");
  assert.equal(again.length, 1);
  assert.equal(again[0]!.pinnedAt, "2026-12-25T00:00:00Z");
  const more = mergePinHistory(again, [{ messageId: "m2", conversationId: "c2", author: "Bo", preview: "yo" }], "2026-12-26T00:00:00Z");
  assert.equal(pinHistoryFor(more, "c1").length, 1);
  assert.equal(pinHistoryFor(more, "c2").length, 1);
  assert.deepEqual(parsePinHistory("not json"), []);
  assert.deepEqual(parsePinHistory(null), []);
});

test("quick phrases: defaults, add/remove and junk tolerance", () => {
  assert.deepEqual(parseQuickPhrases(null), DEFAULT_QUICK_PHRASES);
  assert.deepEqual(parseQuickPhrases("[{\"id\":1}]"), DEFAULT_QUICK_PHRASES);
  const added = addQuickPhrase([], "GG", "good game!", "x1");
  assert.equal(added.length, 1);
  assert.equal(addQuickPhrase([], "  ", "text", "x2").length, 0);
  assert.equal(removeQuickPhrase(added, "x1").length, 0);
  const stored = parseQuickPhrases(JSON.stringify(added));
  assert.equal(stored[0]!.text, "good game!");
});
