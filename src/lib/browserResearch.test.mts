import assert from "node:assert/strict";
import test from "node:test";
import { clipQuote, searchClips } from "./browserResearch.ts";

test("a clip is kept only when the words are in the article", () => {
  const source = { url: "https://example.com/a", title: "Essay", paragraphs: ["The river was low.", "We waited."] };
  const bad = clipQuote([], source, "The river was high.", "", 1);
  assert.equal(bad.list.length, 0);
  assert.match(bad.error ?? "", /not in the article/);
  const good = clipQuote([], source, "The river was low.", "drought", 2);
  assert.equal(good.list.length, 1);
  assert.equal(searchClips(good.list, "drought").length, 1);
  assert.equal(clipQuote([], { ...source, url: "http://nope" }, "The river was low.", "", 3).error?.includes("https"), true);
});
