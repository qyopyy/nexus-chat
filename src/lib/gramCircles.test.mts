import assert from "node:assert/strict";
import test from "node:test";
import { cleanHighlightTitle, highlightCover, type Highlight } from "./gramCirclesCore.ts";

test("highlight titles are trimmed, collapsed and capped", () => {
  assert.equal(cleanHighlightTitle("  my   best  moments  "), "my best moments");
  assert.equal(cleanHighlightTitle("x".repeat(40)).length, 30);
  assert.equal(cleanHighlightTitle("   "), "");
});

test("highlight cover is the newest item's media or null", () => {
  const empty: Highlight = { id: "1", user_id: "u", title: "t", created_at: "", items: [] };
  assert.equal(highlightCover(empty), null);
  const media = { path: "u/story.jpg", type: "image" } as Highlight["items"][number]["media"];
  const full: Highlight = { ...empty, items: [{ id: "i1", highlight_id: "1", media, caption: "", story_created_at: "" }] };
  assert.equal(highlightCover(full), media);
});
