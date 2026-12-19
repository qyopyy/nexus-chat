import assert from "node:assert/strict";
import test from "node:test";
import { searchSettings } from "./settingsSearch.ts";

test("empty settings search returns nothing", () => {
  assert.deepEqual(searchSettings("  "), []);
});

test("settings search finds Wump location from a keyword", () => {
  const hits = searchSettings("precision");
  assert.equal(hits.some((hit) => hit.section === "privacy" && hit.title === "Wump location"), true);
});

test("settings search matches a page title", () => {
  const hits = searchSettings("voice");
  assert.equal(hits.some((hit) => hit.section === "voice"), true);
});
