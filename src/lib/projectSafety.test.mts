import test from "node:test";
import assert from "node:assert/strict";
import { linkWarning } from "./projectSafety.ts";

test("https links on a normal host pass and shorteners do not", () => {
  assert.equal(linkWarning("https://nexusproject.cc/project"), null);
  assert.match(linkWarning("http://nexusproject.cc") || "", /https/);
  assert.match(linkWarning("https://bit.ly/abc") || "", /hides/);
  assert.match(linkWarning("not a link") || "", /full link/);
});
