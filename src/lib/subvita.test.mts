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

test("SubVito episode sources resolve relative paths and upgrade the published HTTP file", async () => {
  const { episodeSource, subvitoUrl } = await import("./subvita.ts");
  const page = new URL("https://subvito.eu/29-evad/29x01/");
  assert.equal(episodeSource('<video><source src="http://spdl.subvito.eu/episodes/S29/movie.mp4?a=1&amp;b=2"></video>', page),
    "https://spdl.subvito.eu/episodes/S29/movie.mp4?a=1&b=2");
  assert.equal(episodeSource("<video src='/media/test.webm'>", page), "https://subvito.eu/media/test.webm");
  assert.equal(episodeSource('<source src="https://elsewhere.test/v.mp4">', page), null);
  for (const url of ["https://subvito.eu.example/a", "https://subvito.eu:8080/a", "https://u@subvito.eu/a"])
    assert.equal(subvitoUrl(url), null);
});
