import assert from "node:assert/strict";
import test from "node:test";
import { shortenMiddle, shortenUrlForDisplay } from "./linkDisplay.ts";

test("short links render without the scheme and stay whole", () => {
  assert.equal(shortenUrlForDisplay("https://example.com/a/b"), "example.com/a/b");
  assert.equal(shortenUrlForDisplay("https://nexusproject.cc/v/abc"), "nexusproject.cc/v/abc");
});

test("a long Google Drive link fits an iPhone bubble and keeps domain + tail", () => {
  const url = "https://drive.google.com/file/d/1d4KCHydMRTGRq9uBVF6NM3ndL_XMp6JS/view?usp=sharing";
  const label = shortenUrlForDisplay(url);
  assert.ok(label.length <= 48, `label too long: ${label} (${label.length})`);
  assert.ok(label.startsWith("drive.google.com"), label);
  assert.ok(label.includes("/view"), label);
  assert.ok(label.includes("…"), label);
  assert.ok(!label.includes("1d4KCHydMRTGRq9uBVF6NM3ndL"), label);
});

test("a long file segment keeps its extension", () => {
  const url = "https://cdn.example.com/uploads/2026/master-final-version-szed-up-mix.wav";
  const label = shortenUrlForDisplay(url);
  assert.ok(label.length <= 48, `label too long: ${label} (${label.length})`);
  assert.ok(label.startsWith("cdn.example.com"), label);
  assert.ok(label.endsWith(".wav"), label);
});

test("shortenMiddle keeps head and tail within budget", () => {
  const out = shortenMiddle("abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJ", 20);
  assert.equal(out.length, 20);
  assert.ok(out.startsWith("abcdefghijk"), out);
  assert.ok(out.endsWith("EFGHIJ"), out);
  assert.ok(out.includes("…"), out);
  assert.equal(shortenMiddle("short", 20), "short");
});

test("non-URL strings fall back to middle ellipsis", () => {
  const out = shortenUrlForDisplay("someverylongunbrokenwordthatwillnotfitinabubbleatall");
  assert.ok(out.length <= 48, out);
  assert.ok(out.includes("…"), out);
});

test("a long query string is dropped before the path tail", () => {
  const url = "https://example.com/watch/video-title-here?token=abcdef0123456789abcdef0123456789&utm_source=share";
  const label = shortenUrlForDisplay(url);
  assert.ok(label.length <= 48, label);
  assert.ok(!label.includes("token="), label);
});
