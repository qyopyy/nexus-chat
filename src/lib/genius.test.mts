import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EMPTY_GENIUS,
  GENIUS_TOKEN_RE,
  activeLineIndex,
  activeWordIndex,
  buildGeniusLineToken,
  buildGeniusSavePayload,
  countSyncedLines,
  effectiveGeniusStyle,
  formatLrcTime,
  GENIUS_BAR_COLORS,
  GENIUS_BAR_MATCH,
  DEFAULT_GENIUS_BAR,
  geniusBarColorCss,
  geniusFromAppearance,
  geniusLineOpacity,
  isGeniusBarColorId,
  sanitizeGeniusBar,
  geniusPayloadTooBig,
  geniusPulse,
  geniusStyle,
  hasGeniusContent,
  insertLineAfter,
  isGeniusSongFile,
  nudgeLine,
  parseGeniusLineToken,
  parseLrc,
  parseLrcDocument,
  parseManualTime,
  plainLyricsToLines,
  releaseCountdownState,
  resyncFrom,
  sanitizeGenius,
  sanitizeReleaseCountdown,
  setLineTime,
  shiftLyrics,
  splitDisplayWords,
  splitLineWords,
  stampLine,
  stampWord,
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

test("spin style (1.91.0): registered, survives sanitize, collapses under reduced motion", () => {
  const spin = geniusStyle("spin");
  assert.equal(spin.id, "spin");
  assert.equal(spin.name, "Spin");
  assert.equal(spin.stageClass, "genius-stage-spin");
  assert.equal(spin.activeClass, "genius-line-spin");
  assert.equal(sanitizeGenius({ ...EMPTY_GENIUS, style: "spin" }).style, "spin");
  // Same rule as every style: reduced motion / Data Saver → static Minimal
  // (the CSS additionally degrades the spin-in to a plain fade for the OS
  // setting, where the style itself still applies).
  assert.equal(effectiveGeniusStyle("spin", {}).id, "spin");
  assert.equal(effectiveGeniusStyle("spin", { reduceMotion: true }).id, "minimal");
  assert.equal(effectiveGeniusStyle("spin", { dataSaver: true }).id, "minimal");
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

test("enhanced LRC: word tags parse, emit and round-trip", () => {
  const lines = parseLrc("[00:10.00]<00:10.00>hello <00:10.50>brave <00:11.25>world\n[00:20]plain synced");
  assert.equal(lines[0].text, "hello brave world");
  assert.deepEqual(lines[0].words, [
    { t: 10, w: "hello" },
    { t: 10.5, w: "brave" },
    { t: 11.25, w: "world" },
  ]);
  assert.equal(lines[1].words, undefined);
  const lrc = toLrc(lines);
  assert.match(lrc, /\[00:10\.00\]<00:10\.00>hello <00:10\.50>brave <00:11\.25>world/);
  assert.deepEqual(parseLrc(lrc), lines);
  // plain lines stay plain (no word tags emitted)
  assert.equal(toLrc([{ t: 5, text: "just words" }]), "[00:05.00]just words");
});

test("word helpers: split, stamp keeps order/sortedness, active word follows time", () => {
  assert.deepEqual(splitLineWords("one  two three"), [
    { t: null, w: "one" },
    { t: null, w: "two" },
    { t: null, w: "three" },
  ]);
  let lines = [{ t: 10, text: "one two three" }];
  lines = stampWord(lines, 0, 0, 10);
  lines = stampWord(lines, 0, 2, 12);
  lines = stampWord(lines, 0, 1, 99); // clamped to next stamped word
  assert.deepEqual(lines[0].words?.map((w) => w.t), [10, 12, 12]);
  assert.deepEqual(lines[0].words?.map((w) => w.w), ["one", "two", "three"]);
  assert.equal(activeWordIndex(lines[0], 9), -1);
  assert.equal(activeWordIndex(lines[0], 10), 0);
  assert.equal(activeWordIndex(lines[0], 11.5), 0);
  assert.equal(activeWordIndex(lines[0], 12), 2);
  assert.equal(activeWordIndex({ t: null, text: "x" }, 5), -1);
});

test("shift / nudge / resync-from move lines and words, clamped at 0", () => {
  const lines = parseLrc("[00:10]<00:10.00>aa <00:11.00>bb\n[00:20]second\n[00:30]third\nloose");
  const shifted = shiftLyrics(lines, -15);
  assert.deepEqual(shifted.map((l) => l.t), [0, 5, 15, null]);
  assert.deepEqual(shifted[0].words?.map((w) => w.t), [0, 0]);
  const nudged = nudgeLine(lines, 1, 0.1);
  assert.deepEqual(nudged.map((l) => l.t), [10, 20.1, 30, null]);
  const resynced = resyncFrom(lines, 1, 25);
  assert.deepEqual(resynced.map((l) => l.t), [10, 25, 35, null]);
  const stampedLoose = resyncFrom(lines, 3, 40);
  assert.equal(stampedLoose[3].t, 40);
  assert.equal(stampedLoose[0].t, 10);
});

test("sanitize clamps words and alt text", () => {
  const p = sanitizeGenius({
    lines: [
      {
        t: 3,
        text: "hey",
        alt: "a".repeat(300),
        words: [
          { t: 5, w: "hey" },
          { t: 4, w: "you" }, // out of order → clamped up to stay sorted
          { t: -1, w: "neg" },
          { t: 6, w: "" },
          "junk",
        ],
      },
    ],
  });
  assert.equal(p.lines[0].alt?.length, 200);
  assert.deepEqual(p.lines[0].words, [
    { t: 5, w: "hey" },
    { t: 5, w: "you" },
    { t: null, w: "neg" },
  ]);
});

test("share token round-trips, sanitizes and rejects junk", () => {
  const token = buildGeniusLineToken({ text: "midnight drive", alt: "éjféli út", songTitle: "Tape", songArtist: "Martin", style: "rage" });
  assert.match(token, GENIUS_TOKEN_RE);
  const parsed = parseGeniusLineToken(`look: ${token} 🔥`);
  assert.deepEqual(parsed, { text: "midnight drive", alt: "éjféli út", songTitle: "Tape", songArtist: "Martin", style: "rage" });
  const bogus = buildGeniusLineToken({ text: "x", songTitle: "", songArtist: "", style: "bogus" as never });
  assert.equal(parseGeniusLineToken(bogus)?.style, "neon");
  assert.equal(parseGeniusLineToken("[[genius:!!!]]"), null);
  assert.equal(parseGeniusLineToken("no token here"), null);
  assert.equal(parseGeniusLineToken("[[genius:aGVsbG8]]"), null); // "hello" is not JSON share data
});

test("new styles + genius frame exist; style fallback is minimal by id", () => {
  assert.equal(geniusStyle("sigilx").name, "Sigil Glitch X");
  assert.equal(geniusStyle("angel").stageClass, "genius-stage-angel");
  assert.equal(geniusStyle("rage").activeClass, "genius-line-rage");
  assert.equal(geniusStyle("bogus").id, "minimal");
  const p = sanitizeGenius({ frame: "genius", style: "angel" });
  assert.equal(p.frame, "genius");
  assert.equal(p.style, "angel");
});

test("sanitizeGenius: showcase, credits, claim and releases survive, clamped and cleaned (1.76.0)", () => {
  const p = sanitizeGenius({
    showcase: [
      { id: "a", title: "Song A", artist: "qyopy", coverUrl: "https://cdn.example/a.jpg", audioUrl: "https://cdn.example/a.mp3", releaseId: "r1", storeUrl: "https://open.spotify.com/track/1" },
      { id: "b", title: "", artist: "x" }, // dropped: no title
      { id: "c", title: "Song C", artist: "qyopy", coverUrl: "javascript:alert(1)", audioUrl: "http://insecure.example/x.mp3" },
    ],
    aboutSong: "  written in one night  ",
    credits: [
      { name: "Martin", role: "Producer" },
      { name: "", role: "Ghost" }, // dropped: no name
    ],
    claim: { artistName: "qyopy", releaseId: "r1", claimedAt: "2026-12-24" },
    releases: [
      { id: "r1", title: "Rel", artist: "qyopy", type: "Single", date: "2026-01-01", status: "live", artworkUrl: "https://img.example/r.jpg", storeLinks: { spotify: "https://open.spotify.com/album/1", bad: "notaurl" } },
    ],
  });
  assert.equal(p.showcase.length, 2);
  assert.equal(p.showcase[0].title, "Song A");
  assert.equal(p.showcase[1].coverUrl, null); // non-https dropped
  assert.equal(p.showcase[1].audioUrl, null);
  assert.equal(p.aboutSong, "written in one night");
  assert.deepEqual(p.credits, [{ name: "Martin", role: "Producer" }]);
  assert.deepEqual(p.claim, { artistName: "qyopy", releaseId: "r1", claimedAt: "2026-12-24" });
  assert.equal(p.releases.length, 1);
  assert.deepEqual(p.releases[0].storeLinks, { spotify: "https://open.spotify.com/album/1" });
  assert.equal(hasGeniusContent(p), true);
});

test("sanitizeGenius: empty-state payload has no showcase, claim or releases", () => {
  const p = sanitizeGenius(null);
  assert.deepEqual(p.showcase, []);
  assert.deepEqual(p.credits, []);
  assert.deepEqual(p.releases, []);
  assert.equal(p.claim, null);
  assert.equal(p.aboutSong, "");
  assert.equal(hasGeniusContent(sanitizeGenius({ showcase: [{ title: "Only Showcase" }] })), true);
  assert.equal(hasGeniusContent(EMPTY_GENIUS), false);
});

test("LRC headers: [ti:]/[ar:]/[length:] parse as metadata, never as lyric lines", () => {
  const doc = parseLrcDocument("[ti:Everything on the Line]\n[ar:Martin]\n[length:02:37]\n[by:someone]\n[offset:250]\n[00:02.16]Yeah\n[00:35.68]I put everything on the line");
  assert.equal(doc.meta.title, "Everything on the Line");
  assert.equal(doc.meta.artist, "Martin");
  assert.equal(doc.meta.lengthSec, 157);
  assert.deepEqual(
    doc.lines.map((l) => [l.t, l.text]),
    [
      [2.16, "Yeah"],
      [35.68, "I put everything on the line"],
    ],
  );
  // parseLrc agrees: headers never leak into the line list
  assert.equal(parseLrc("[ti:X]\n[ar:Y]\n[00:01.00]only line").length, 1);
  // a bracketed section label without a colon is a lyric line, not metadata
  assert.deepEqual(parseLrc("[Chorus]\nplain").map((l) => l.text), ["[Chorus]", "plain"]);
});

test("LRC headers: a real 56-line file loads as exactly 56 synced lines + metadata", () => {
  const body = Array.from({ length: 56 }, (_, i) => {
    const t = 2 + i * 2.75;
    const mm = String(Math.floor(t / 60)).padStart(2, "0");
    const ss = (t % 60).toFixed(2).padStart(5, "0");
    return `[${mm}:${ss}]line ${i + 1}`;
  }).join("\n");
  const doc = parseLrcDocument(`[ti:Everything on the Line]\n[ar:Martin]\n[length:02:37]\n${body}`);
  assert.equal(doc.lines.length, 56);
  assert.equal(countSyncedLines(doc.lines), 56);
  assert.equal(doc.meta.title, "Everything on the Line");
  assert.equal(doc.meta.artist, "Martin");
  assert.equal(doc.meta.lengthSec, 157);
  assert.equal(doc.lines[0].t, 2);
  assert.equal(doc.lines[55].text, "line 56");
});

test("LRC export with headers re-imports identically (round-trip)", () => {
  const lines = parseLrc("[00:02.16]Yeah\n[00:35.68]hook line\nloose tail");
  const lrc = toLrc(lines, { title: "Everything on the Line", artist: "Martin", lengthSec: 157 });
  assert.match(lrc, /^\[ti:Everything on the Line\]\n\[ar:Martin\]\n\[length:02:37\.00\]\n/);
  const back = parseLrcDocument(lrc);
  assert.deepEqual(back.lines, lines);
  assert.equal(back.meta.title, "Everything on the Line");
  assert.equal(back.meta.artist, "Martin");
  assert.equal(back.meta.lengthSec, 157);
  // no meta → no headers, exactly the old behaviour
  assert.equal(toLrc([{ t: 5, text: "x" }]), "[00:05.00]x");
});

test("setLineTime: sets, re-sorts and CLEARS a line's time", () => {
  const lines = parseLrc("[00:10]a\n[00:20]b\nplain");
  const moved = setLineTime(lines, 1, 5);
  assert.deepEqual(moved.map((l) => [l.t, l.text]), [[5, "b"], [10, "a"], [null, "plain"]]);
  const cleared = setLineTime(lines, 0, null);
  assert.deepEqual(cleared.map((l) => [l.t, l.text]), [[20, "b"], [null, "a"], [null, "plain"]]);
  assert.equal(countSyncedLines(cleared), 1);
});

test("buildGeniusSavePayload: one payload carries the whole tab, incl. un-loaded lyrics text", () => {
  const draft = sanitizeGenius({ songUrl: "https://cdn.example/s.mp3", style: "rage", frame: "gold", lines: [] });
  // lyrics typed in the box but never "loaded" are folded in on Save, headers prefill empty fields
  const saved = buildGeniusSavePayload(draft, "[ti:My Song]\n[ar:Me]\n[00:01.00]first\nsecond");
  assert.equal(saved.songTitle, "My Song");
  assert.equal(saved.songArtist, "Me");
  assert.equal(saved.style, "rage");
  assert.equal(saved.frame, "gold");
  assert.equal(saved.songUrl, "https://cdn.example/s.mp3");
  assert.deepEqual(saved.lines.map((l) => [l.t, l.text]), [[1, "first"], [null, "second"]]);
  // an existing title is never overwritten by a header
  const titled = buildGeniusSavePayload({ ...draft, songTitle: "Keep Me" }, "[ti:Other]\n[00:01.00]first");
  assert.equal(titled.songTitle, "Keep Me");
  // untouched box (exact serialization of the list) → payload is the draft, unchanged
  const synced = sanitizeGenius({ lines: [{ t: 3, text: "hey" }], songTitle: "T" });
  assert.deepEqual(buildGeniusSavePayload(synced, toLrc(synced.lines, { title: "T" })), synced);
  // an emptied box never wipes the synced list
  assert.deepEqual(buildGeniusSavePayload(synced, "   ").lines, synced.lines);
  // plain (tagless) box text loads as unsynced lines
  const plain = buildGeniusSavePayload(synced, "brand new\nlyrics here");
  assert.deepEqual(plain.lines.map((l) => [l.t, l.text]), [[null, "brand new"], [null, "lyrics here"]]);
});

test("preview snapshot: the payload the Genius preview renders is the save payload, frozen against later edits", () => {
  const draft = sanitizeGenius({ songUrl: "https://cdn.example/s.mp3", style: "neon", frame: "ice", lines: [] });
  // The preview is fed buildGeniusSavePayload(draft, lyricsText) — the very
  // payload Save writes — so what Martin sees (song, style, frame, folded
  // paste-box lines with their sync times) is what he gets.
  const preview = buildGeniusSavePayload(draft, "[00:02.00]one\n[00:04.00]two");
  assert.equal(preview.songUrl, "https://cdn.example/s.mp3");
  assert.equal(preview.style, "neon");
  assert.equal(preview.frame, "ice");
  assert.equal(countSyncedLines(preview.lines), 2);
  assert.ok(hasGeniusContent(preview));
  // Later edits go through the immutable line helpers (new arrays), so an
  // already-frozen preview snapshot never moves under the viewer.
  const edited = setLineTime(preview.lines, 0, 9);
  assert.equal(preview.lines[0].t, 2);
  assert.equal(edited.find((l) => l.text === "one")?.t, 9);
});

test("sanitizeGenius: a claim without a backing release id is dropped", () => {
  assert.equal(sanitizeGenius({ claim: { artistName: "qyopy", releaseId: "" } }).claim, null);
  assert.equal(sanitizeGenius({ claim: { artistName: "", releaseId: "r1" } }).claim, null);
  assert.equal(sanitizeGenius({ claim: "qyopy" }).claim, null);
});

test("highlight bar (1.92.0): absent on older pages → the default pill, match frame", () => {
  // A pre-1.92.0 payload has no highlightBar key at all.
  const old = sanitizeGenius({ songTitle: "Song", lines: [{ t: 1, text: "la" }] });
  assert.deepEqual(old.highlightBar, DEFAULT_GENIUS_BAR);
  assert.equal(old.highlightBar.style, "pill");
  assert.equal(old.highlightBar.color, GENIUS_BAR_MATCH);
  assert.deepEqual(sanitizeGenius(null).highlightBar, DEFAULT_GENIUS_BAR);
  assert.deepEqual(EMPTY_GENIUS.highlightBar, DEFAULT_GENIUS_BAR);
});

test("highlight bar (1.92.0): sanitize keeps valid choices, drops junk field-by-field", () => {
  assert.deepEqual(sanitizeGeniusBar({ style: "glow", color: "red" }), { style: "glow", color: "red" });
  assert.deepEqual(sanitizeGeniusBar({ style: "bar", color: "match" }), { style: "bar", color: "match" });
  assert.deepEqual(sanitizeGeniusBar({ style: "sparkle", color: "red" }), { style: "pill", color: "red" });
  assert.deepEqual(sanitizeGeniusBar({ style: "none", color: "chartreuse" }), { style: "none", color: "match" });
  assert.deepEqual(sanitizeGeniusBar("pill"), DEFAULT_GENIUS_BAR);
  assert.deepEqual(sanitizeGeniusBar(undefined), DEFAULT_GENIUS_BAR);
  assert.ok(GENIUS_BAR_COLORS.every((c) => isGeniusBarColorId(c.id)));
  assert.ok(isGeniusBarColorId("match"));
  assert.ok(!isGeniusBarColorId("chartreuse"));
});

test("highlight bar (1.92.0): colour resolves — match follows the frame, palette wins otherwise", () => {
  assert.equal(geniusBarColorCss({ style: "pill", color: "match" }, "blood"), "#dc2626");
  assert.equal(geniusBarColorCss({ style: "pill", color: "match" }, "genius"), "#ffff64");
  assert.equal(geniusBarColorCss({ style: "pill", color: "match" }, "none"), "#8b5cf6");
  assert.equal(geniusBarColorCss({ style: "bar", color: "cyan" }, "blood"), "#22d3ee");
  assert.equal(geniusBarColorCss({ style: "glow", color: "gold" }, "neon"), "#f4c542");
});

test("highlight bar (1.92.0): round-trips through appearance JSON and the save payload", () => {
  const draft = sanitizeGenius({
    songTitle: "T",
    highlightBar: { style: "bar", color: "pink" },
    lines: [{ t: 0, text: "first" }],
  });
  const viaAppearance = geniusFromAppearance({ genius: JSON.parse(JSON.stringify(draft)) as unknown });
  assert.deepEqual(viaAppearance.highlightBar, { style: "bar", color: "pink" });
  const saved = buildGeniusSavePayload(draft, "");
  assert.deepEqual(saved.highlightBar, { style: "bar", color: "pink" });
  // …and the rest of the page is untouched by the new field.
  assert.equal(saved.songTitle, "T");
  assert.equal(saved.lines.length, 1);
});

test("geniusLineOpacity (1.92.0): Musixmatch depth fade by distance from the active line", () => {
  assert.equal(geniusLineOpacity(0), 1);
  assert.ok(geniusLineOpacity(1) < geniusLineOpacity(0));
  assert.ok(geniusLineOpacity(2) < geniusLineOpacity(1));
  assert.ok(geniusLineOpacity(3) < geniusLineOpacity(2));
  assert.equal(geniusLineOpacity(9), geniusLineOpacity(4));
  assert.equal(geniusLineOpacity(-2), geniusLineOpacity(2));
  // Nothing active (unsynced / before the first line): calm reading opacity.
  assert.equal(geniusLineOpacity(null), 0.85);
});

/* ── Deep pass (1.93.0) ─────────────────────────────────────────────── */

test("deep-pass styles (1.93.0): wave/flicker/pop/gradient register, sanitize, collapse", () => {
  for (const id of ["wave", "flicker", "pop", "gradient"] as const) {
    assert.equal(geniusStyle(id).id, id);
    assert.equal(sanitizeGenius({ ...EMPTY_GENIUS, style: id }).style, id, `sanitize ${id}`);
    // Reduced motion / Data Saver collapse every style to Minimal, new ones included.
    assert.equal(effectiveGeniusStyle(id, { reduceMotion: true }).id, "minimal");
    assert.equal(effectiveGeniusStyle(id, { dataSaver: true }).id, "minimal");
    assert.equal(effectiveGeniusStyle(id, {}).id, id);
    // …and they round-trip through appearance + the save payload.
    const viaAppearance = geniusFromAppearance({ genius: JSON.parse(JSON.stringify({ ...EMPTY_GENIUS, style: id })) });
    assert.equal(viaAppearance.style, id);
    assert.equal(buildGeniusSavePayload({ ...EMPTY_GENIUS, style: id }, "").style, id);
  }
  assert.equal(sanitizeGenius({ ...EMPTY_GENIUS, style: "laser" }).style, "neon"); // junk → default
});

test("insertLineAfter (1.93.0): fresh unsynced line below, order and times preserved", () => {
  const lines = [
    { t: 1, text: "one" },
    { t: 5, text: "two" },
    { t: null, text: "tail" },
  ];
  const next = insertLineAfter(lines, 0);
  assert.equal(next.length, 4);
  assert.deepEqual(next[1], { t: null, text: "" });
  assert.equal(next[0]!.text, "one");
  assert.equal(next[2]!.text, "two");
  assert.equal(next[2]!.t, 5);
  // Original array untouched.
  assert.equal(lines.length, 3);
  // Out-of-range appends at the end; empty list gets a single line.
  assert.equal(insertLineAfter(lines, 99).length, 4);
  assert.deepEqual(insertLineAfter([], 0), [{ t: null, text: "" }]);
});

test("splitDisplayWords (1.93.0): word spans for Wave / Pop", () => {
  assert.deepEqual(splitDisplayWords("put everything on the line"), ["put", "everything", "on", "the", "line"]);
  assert.deepEqual(splitDisplayWords("  spaced   out "), ["spaced", "out"]);
  assert.deepEqual(splitDisplayWords(""), []);
});

test("release countdown (1.98.0): sanitize keeps a titled ISO date, drops junk", () => {
  assert.deepEqual(sanitizeReleaseCountdown({ title: "Midnight Tape", date: "2027-01-15" }), { title: "Midnight Tape", date: "2027-01-15" });
  assert.equal(sanitizeReleaseCountdown({ title: "", date: "2027-01-15" }), null);
  assert.equal(sanitizeReleaseCountdown({ title: "X", date: "next friday" }), null);
  assert.equal(sanitizeReleaseCountdown({ title: "X", date: "2027-13-40" }), null);
  assert.equal(sanitizeReleaseCountdown(null), null);
  assert.equal(sanitizeReleaseCountdown("2027-01-15"), null);
});

test("release countdown (1.98.0): state counts down, flips to Out now, then hides", () => {
  const rc = { title: "Midnight Tape", date: "2027-01-15T20:00:00.000Z" };
  const before = Date.parse("2027-01-13T15:30:00.000Z");
  const st = releaseCountdownState(rc, before);
  assert.equal(st?.kind, "upcoming");
  if (st?.kind === "upcoming") {
    assert.equal(st.days, 2);
    assert.equal(st.hours, 4);
    assert.equal(st.label, "2d 04h");
  }
  assert.deepEqual(releaseCountdownState(rc, Date.parse("2027-01-15T21:00:00.000Z")), { kind: "outnow", label: "Out now" });
  assert.equal(releaseCountdownState(rc, Date.parse("2027-01-20T00:00:00.000Z")), null);
  assert.equal(releaseCountdownState(null), null);
});

test("release countdown (1.98.0): sanitizeGenius round-trips the countdown and defaults to null", () => {
  const withRc = sanitizeGenius({ releaseCountdown: { title: "Tape", date: "2027-02-01" } });
  assert.deepEqual(withRc.releaseCountdown, { title: "Tape", date: "2027-02-01" });
  assert.equal(sanitizeGenius({}).releaseCountdown, null);
  assert.equal(EMPTY_GENIUS.releaseCountdown, null);
});
