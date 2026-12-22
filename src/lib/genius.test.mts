import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EMPTY_GENIUS,
  activeLineIndex,
  effectiveGeniusStyle,
  formatLrcTime,
  geniusFromAppearance,
  geniusPayloadTooBig,
  geniusPulse,
  hasGeniusContent,
  isGeniusSongFile,
  parseLrc,
  parseManualTime,
  plainLyricsToLines,
  sanitizeGenius,
  stampLine,
  toLrc,
} from "./genius.ts";

test("LRC parse: tags, fractions, multi-tag lines, plain lines", () => {
  const lines = parseLrc("[00:12.50]first line\n[01:05]second\nplain chorus\n[00:30.5][00:40]repeated");
  assert.deepEqual(
    lines.map((l) => [l.t, l.text]),
    [
      [12.5, "first line"],
      [30.5, "repeated"],
      [40, "repeated"],
      [65, "second"],
      [null, "plain chorus"],
    ],
  );
});

test("LRC round-trip and time formatting", () => {
  assert.equal(formatLrcTime(65.25), "[01:05.25]");
  assert.equal(formatLrcTime(0), "[00:00.00]");
  const lines = parseLrc("[00:12.50]hello\nworld");
  const lrc = toLrc(lines);
  assert.match(lrc, /\[00:12\.50\]hello/);
  assert.match(lrc, /\nworld$/);
  assert.deepEqual(parseLrc(lrc), lines);
});

test("manual time parsing accepts mm:ss and rejects junk", () => {
  assert.equal(parseManualTime("1:05"), 65);
  assert.equal(parseManualTime("0:07.5"), 7.5);
  assert.equal(parseManualTime("42"), 42);
  assert.equal(parseManualTime("1:75"), null);
  assert.equal(parseManualTime("abc"), null);
  assert.equal(parseManualTime(""), null);
});

test("active line follows playback; tap-to-sync stamps and re-sorts", () => {
  const lines = parseLrc("[00:10]a\n[00:20]b\n[00:30]c");
  assert.equal(activeLineIndex(lines, 0), -1);
  assert.equal(activeLineIndex(lines, 10), 0);
  assert.equal(activeLineIndex(lines, 25), 1);
  assert.equal(activeLineIndex(lines, 99), 2);
  const plain = plainLyricsToLines("one\ntwo");
  const stamped = stampLine(plain, 1, 15);
  assert.equal(stamped[0].text, "two");
  assert.equal(stamped[0].t, 15);
  assert.equal(stamped[1].t, null);
});

test("sanitize clamps everything and drops junk", () => {
  const p = sanitizeGenius({
    songUrl: "javascript:alert(1)",
    songTitle: "x".repeat(500),
    style: "bogus",
    frame: "bogus",
    lines: [{ t: -3, text: "neg" }, { t: 5, text: "ok" }, { t: "no", text: "str" }, "junk", { text: "" }],
    statusSong: "y".repeat(200),
    featuredBadges: ["a", "b", "c", "d"],
    aboutCards: [
      { label: "DAW", value: "FL Studio" },
      { label: "", value: "x" },
      { label: "City", value: "Budapest" },
      { label: "Label", value: "Audia" },
      { label: "Extra", value: "dropped" },
    ],
  });
  assert.equal(p.songUrl, null);
  assert.equal(p.songTitle.length, 120);
  assert.equal(p.style, "neon");
  assert.equal(p.frame, "none");
  assert.deepEqual(p.lines, [
    { t: 5, text: "ok" },
    { t: null, text: "neg" },
    { t: null, text: "str" },
  ]);
  assert.equal(p.statusSong.length, 90);
  assert.deepEqual(p.featuredBadges, ["a", "b", "c"]);
  assert.deepEqual(p.aboutCards, [
    { label: "DAW", value: "FL Studio" },
    { label: "City", value: "Budapest" },
    { label: "Label", value: "Audia" },
  ]);
  assert.deepEqual(sanitizeGenius(null), EMPTY_GENIUS);
  assert.deepEqual(sanitizeGenius("nope"), EMPTY_GENIUS);
});

test("appearance accessor, size guard, song file rules", () => {
  const p = geniusFromAppearance({ genius: { songUrl: "https://cdn.example.com/s.mp3", lines: [{ t: 1, text: "hi" }] } });
  assert.equal(p.songUrl, "https://cdn.example.com/s.mp3");
  assert.equal(hasGeniusContent(p), true);
  assert.equal(hasGeniusContent(EMPTY_GENIUS), false);
  assert.equal(geniusFromAppearance(null).songUrl, null);
  assert.equal(geniusPayloadTooBig(EMPTY_GENIUS), false);
  assert.equal(isGeniusSongFile("track.mp3", 1000).ok, true);
  assert.equal(isGeniusSongFile("track.flac", 1000).ok, false);
  assert.equal(isGeniusSongFile("track.wav", 13 * 1024 * 1024).ok, false);
});

test("styles collapse to minimal under reduced motion / data saver; pulse decays", () => {
  assert.equal(effectiveGeniusStyle("luci4", {}).id, "luci4");
  assert.equal(effectiveGeniusStyle("luci4", { reduceMotion: true }).id, "minimal");
  assert.equal(effectiveGeniusStyle("neon", { dataSaver: true }).id, "minimal");
  assert.equal(geniusPulse({ sinceLineChangeMs: 0 }), 1);
  assert.equal(geniusPulse({ sinceLineChangeMs: 900 }), 0);
  assert.equal(geniusPulse({ sinceLineChangeMs: 0, analyserLevel: 0.4 }), 0.4);
  assert.equal(geniusPulse({ sinceLineChangeMs: 0, analyserLevel: 7 }), 1);
});
