import test from "node:test";
import assert from "node:assert/strict";
import { clipField, copyrightLine, originalsTab, safeNext, ytPrivacy } from "./originalsCore.ts";
import { parseRelease } from "./spotifyParse.ts";

test("originals opens the tab the user just left", () => {
  assert.equal(originalsTab(""), "youtube");
  assert.equal(originalsTab("?tab=listen"), "listen");
  assert.equal(originalsTab("?tab=soundcloud"), "soundcloud");
  assert.equal(originalsTab("?tab=listen&spotify=connected"), "listen");
  assert.equal(originalsTab("?spotify=connected"), "listen");
  assert.equal(originalsTab("?spotify=denied"), "listen");
  assert.equal(originalsTab("?yt=linked"), "youtube");
  assert.equal(originalsTab("?sc=connected"), "soundcloud");
  assert.equal(originalsTab("?sc=denied"), "soundcloud");
  assert.equal(originalsTab("?tab=nope"), "youtube");
});

test("return paths stay on this site", () => {
  assert.equal(safeNext("/originals", "/acetate/app"), "/originals");
  assert.equal(safeNext("//evil.example", "/acetate/app"), "/acetate/app");
  assert.equal(safeNext("https://evil.example", "/acetate/app"), "/acetate/app");
  assert.equal(safeNext("", "/acetate/app"), "/acetate/app");
});

test("titles and privacy", () => {
  assert.equal(clipField("  Hello   there  ", 5), "Hello");
  assert.equal(ytPrivacy("public"), "public");
  assert.equal(ytPrivacy("nope"), "private");
});

test("copyright line prefers the sound recording, then the composition", () => {
  assert.equal(copyrightLine([{ type: "C", text: "2026 Songs" }, { type: "P", text: "2026 Recordings" }]), "℗ 2026 Recordings · © 2026 Songs");
  assert.equal(copyrightLine([{ type: "P", text: "℗ already marked" }]), "℗ already marked");
});

test("Spotify album metadata keeps the label, date, and copyright line", () => {
  const release = parseRelease(
    { album: { name: "From track" } },
    { name: "Night", label: "Nexus", release_date: "2026-01-02", copyrights: [{ type: "P", text: "2026 Nexus" }, { type: "C", text: "2026 Words" }] },
  );
  assert.equal(release.album, "Night");
  assert.equal(release.label, "Nexus");
  assert.equal(release.releaseDate, "2026-01-02");
  assert.equal(release.copyright, "℗ 2026 Nexus · © 2026 Words");
});
