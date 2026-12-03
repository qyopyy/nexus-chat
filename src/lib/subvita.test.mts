import test from "node:test";
import assert from "node:assert/strict";
import { isDirectVideo, tvCmd, videoLink } from "./subvita.ts";

test("a custom link must be a plain http address", () => {
  assert.equal(videoLink("https://cdn.example.com/clip.mp4"), "https://cdn.example.com/clip.mp4");
  assert.equal(videoLink("javascript:alert(1)"), null);
  assert.equal(videoLink("https://user:pass@evil.example/a.mp4"), null);
  assert.equal(isDirectVideo("https://cdn.example.com/clip.mp4"), true);
  assert.equal(isDirectVideo("https://example.com/watch"), false);
});

test("the phone remote only sends known buttons", () => {
  assert.equal(tvCmd("select"), "select");
  assert.equal(tvCmd("hack"), null);
});
