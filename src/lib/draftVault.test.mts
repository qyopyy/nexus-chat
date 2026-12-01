import assert from "node:assert/strict";
import test from "node:test";
import { keepDraft, removeDraft, searchDrafts, togglePinned } from "./draftVault.ts";

test("kept drafts reject blanks, collapse duplicates, and pin to the top of search", () => {
  assert.equal(keepDraft([], { chatId: "", chatTitle: "A", text: "hi" }, 1).length, 0);
  const once = keepDraft([], { chatId: "c1", chatTitle: "Ada", text: "  see you at 9  " }, 2);
  const again = keepDraft(once, { chatId: "c1", chatTitle: "Ada", text: "see you at 9" }, 3);
  assert.equal(again.length, 1);
  const pinned = togglePinned(again, again[0]!.id);
  const withOther = keepDraft(pinned, { chatId: "c2", chatTitle: "Bea", text: "later" }, 4);
  const found = searchDrafts(withOther, "see");
  assert.equal(found[0]?.pinned, true);
  assert.equal(removeDraft(withOther, withOther[0]!.id).length, 1);
});
