import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanFileName, ensureExtension, isIosLike, mimeForName, saveResultMessage, saveStrategy } from "./saveFile.ts";
import { buildWallpaperPrompt, validWallpaperRequest, WALLPAPER_STYLES } from "./wallpaperAi.ts";

test("filenames are cleaned and never empty", () => {
  assert.equal(cleanFileName("a/b\\c:d*e.jpg"), "a_b_c_d_e.jpg");
  assert.equal(cleanFileName(""), "nexus-file");
  assert.equal(cleanFileName("..."), "nexus-file");
  assert.ok(cleanFileName("x".repeat(300)).length <= 120);
});

test("extension is added/corrected from MIME so iOS knows the type", () => {
  assert.equal(ensureExtension("photo", "image/jpeg"), "photo.jpg");
  assert.equal(ensureExtension("photo.jpeg", "image/jpeg"), "photo.jpeg");
  assert.equal(ensureExtension("photo.png", "image/jpeg"), "photo.jpg");
  assert.equal(ensureExtension("track", "audio/mpeg"), "track.mp3");
  assert.equal(ensureExtension("movie", "video/mp4"), "movie.mp4");
  assert.equal(ensureExtension("notes.txt", "text/plain"), "notes.txt");
  assert.equal(ensureExtension("mystery", "application/x-unknown"), "mystery");
});

test("mime guessed from filename", () => {
  assert.equal(mimeForName("a.MP3"), "audio/mpeg");
  assert.equal(mimeForName("a.gif"), "image/gif");
  assert.equal(mimeForName("noext"), "application/octet-stream");
});

test("iOS detection incl. iPad desktop UA", () => {
  assert.equal(isIosLike("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)"), true);
  assert.equal(isIosLike("Mozilla/5.0 (Macintosh; Intel Mac OS X)", "MacIntel", 5), true);
  assert.equal(isIosLike("Mozilla/5.0 (Macintosh; Intel Mac OS X)", "MacIntel", 0), false);
  assert.equal(isIosLike("Mozilla/5.0 (Linux; Android 14)"), false);
});

test("strategy: iOS shares, desktop downloads, huge files open", () => {
  assert.equal(saveStrategy({ ios: true, canShareFiles: true, bytes: 1000, hasUrl: true }), "share");
  assert.equal(saveStrategy({ ios: true, canShareFiles: false, bytes: 1000, hasUrl: true }), "download");
  assert.equal(saveStrategy({ ios: false, canShareFiles: true, bytes: 1000, hasUrl: true }), "download");
  assert.equal(saveStrategy({ ios: true, canShareFiles: true, bytes: 200 * 1024 * 1024, hasUrl: true }), "open");
  assert.equal(saveStrategy({ ios: false, canShareFiles: false, bytes: 200 * 1024 * 1024, hasUrl: false }), "download");
});

test("save result messages explain the iOS second tap", () => {
  assert.match(saveResultMessage("ready"), /tap Save once more/);
  assert.match(saveResultMessage("saved", true), /Photos/);
});

test("wallpaper prompt: style, custom, readability guardrails", () => {
  assert.ok(WALLPAPER_STYLES.some((s) => s.id === "newyear"));
  assert.ok(!WALLPAPER_STYLES.some((s) => s.id === "christmas"), "the Christmas style went with the Christmas update");
  const styled = buildWallpaperPrompt("", "newyear");
  assert.match(styled, /fireworks/);
  assert.match(styled, /no text/);
  assert.match(styled, /readable/);
  const custom = buildWallpaperPrompt("snowy cabin", "neon");
  assert.match(custom, /snowy cabin/);
  assert.match(custom, /neon/);
  assert.equal(validWallpaperRequest("", "newyear"), true);
  assert.equal(validWallpaperRequest("", "christmas"), false);
  assert.equal(validWallpaperRequest("a beach", null), true);
  assert.equal(validWallpaperRequest("", "nope"), false);
  assert.equal(validWallpaperRequest(null, null), false);
});
