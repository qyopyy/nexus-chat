import assert from "node:assert/strict";
import test from "node:test";
import { id3LyricsText, id3TextFrames, loadLyricsCache, lrcSidecarFor, lyricsFromText, matchKey, parseTrackIdentity, sanitizeLyricsCache } from "./driveLyrics.ts";
import { parseId3v2 } from "./mp3Cover.ts";

/* ── identity ───────────────────────────────────────────────────────── */

test("identity: stored metadata wins over the filename", () => {
  assert.deepEqual(parseTrackIdentity({ title: "Moon", artist: "Martin", name: "whatever-file.mp3" }), { title: "Moon", artist: "Martin" });
  assert.deepEqual(parseTrackIdentity({ title: "Moon", artist: null, name: "x.mp3" }), { title: "Moon", artist: "" });
});

test("identity: filename 'Artist - Title' parsing with the usual mess stripped", () => {
  assert.deepEqual(parseTrackIdentity({ name: "2txiggerrxvo - Moon.mp3" }), { artist: "2txiggerrxvo", title: "Moon" });
  assert.deepEqual(parseTrackIdentity({ name: "03. Martin - City Lights (Official Audio).flac" }), { artist: "Martin", title: "City Lights" });
  assert.deepEqual(parseTrackIdentity({ name: "Martin_Carpe_Diem.mp3" }), { artist: "", title: "Martin Carpe Diem" });
  assert.deepEqual(parseTrackIdentity({ name: "Untitled demo.wav" }), { artist: "", title: "Untitled demo" });
});

test("matchKey ignores case, punctuation and feat. credits", () => {
  assert.equal(matchKey("Moon (feat. Someone)"), matchKey("moon"));
  assert.equal(matchKey("City Lights!"), matchKey("city  lights"));
});

/* ── sidecars ───────────────────────────────────────────────────────── */

const FILES = [
  { name: "Martin - Moon.mp3", folder: "Music" },
  { name: "Martin - Moon.lrc", folder: "Music" },
  { name: "Other - Song.lrc", folder: "Music" },
  { name: "Martin - Moon.lrc", folder: "Backups" },
  { name: "loose.lrc", folder: "" },
];

test("sidecar: same folder + same base name wins; other folders never match", () => {
  const audio = FILES[0]!;
  const hit = lrcSidecarFor(FILES, audio, parseTrackIdentity(audio));
  assert.equal(hit?.folder, "Music");
  assert.equal(lrcSidecarFor(FILES, { name: "Nope - Nada.mp3", folder: "Music" }, { title: "Nada", artist: "Nope" }), null);
  // the "Artist - Title.lrc" naming also matches when the file itself is bare
  const bare = { name: "track07.mp3", folder: "Music" };
  assert.equal(lrcSidecarFor(FILES, bare, { title: "Moon", artist: "Martin" })?.name, "Martin - Moon.lrc");
});

/* ── ID3 frames ─────────────────────────────────────────────────────── */

function frame(id: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(10 + body.length);
  out.set(new TextEncoder().encode(id), 0);
  new DataView(out.buffer).setUint32(4, body.length);
  out.set(body, 10);
  return out;
}
function textFrame(id: string, text: string): Uint8Array {
  const body = new Uint8Array(1 + text.length);
  body[0] = 3; // utf-8
  body.set(new TextEncoder().encode(text), 1);
  return frame(id, body);
}
function usltFrame(text: string): Uint8Array {
  const desc = new TextEncoder().encode("eng");
  const lyrics = new TextEncoder().encode(text);
  const body = new Uint8Array(1 + 3 + 1 + lyrics.length);
  body[0] = 3;
  body.set(desc, 1);
  body[4] = 0; // empty descriptor, null-terminated
  body.set(lyrics, 5);
  // language bytes must be "eng": positions 1..3
  return frame("USLT", body);
}
function tag(...frames: Uint8Array[]): Uint8Array {
  const bodyLen = frames.reduce((n, f) => n + f.length, 0);
  const out = new Uint8Array(10 + bodyLen);
  out.set(new TextEncoder().encode("ID3"), 0);
  out[3] = 3; // v2.3
  out[6] = (bodyLen >>> 21) & 0x7f;
  out[7] = (bodyLen >>> 14) & 0x7f;
  out[8] = (bodyLen >>> 7) & 0x7f;
  out[9] = bodyLen & 0x7f;
  let p = 10;
  for (const f of frames) {
    out.set(f, p);
    p += f.length;
  }
  return out;
}

test("id3: TIT2/TPE1 text frames decode; USLT lyrics extract", () => {
  const buf = tag(textFrame("TIT2", "Moon"), textFrame("TPE1", "Martin"), usltFrame("first line\nsecond line"));
  const parsed = parseId3v2(buf);
  assert.ok(parsed);
  assert.deepEqual(id3TextFrames(parsed), { title: "Moon", artist: "Martin" });
  assert.equal(id3LyricsText(parsed), "first line\nsecond line");
  assert.equal(id3LyricsText(parseId3v2(tag(textFrame("TIT2", "Moon")))), null);
  assert.deepEqual(id3TextFrames(null), { title: "", artist: "" });
});

/* ── text → lines ───────────────────────────────────────────────────── */

test("lyricsFromText: LRC parses synced, plain text stays plain", () => {
  const synced = lyricsFromText("[00:01.00]hello\n[00:03.50]world");
  assert.equal(synced.synced, true);
  assert.equal(synced.lines.length, 2);
  assert.equal(synced.lines[0]!.t, 1);
  const plain = lyricsFromText("just some words\nanother line");
  assert.equal(plain.synced, false);
  assert.equal(plain.lines.length, 2);
  assert.equal(plain.lines[0]!.t, null);
  assert.deepEqual(lyricsFromText("  "), { lines: [], synced: false });
});

/* ── cache sanitising ───────────────────────────────────────────────── */

test("cache: untrusted entries are clamped, bad ones dropped", () => {
  const clean = sanitizeLyricsCache({
    good: { lines: [{ t: 1.234, text: "hi" }, { t: null, text: "yo" }, { t: -2, text: "neg→null" }, { nope: 1 }], source: "lrc", at: 5 },
    bad: { lines: "nope" },
    alsobad: null,
  });
  assert.deepEqual(Object.keys(clean), ["good"]);
  assert.equal(clean.good!.lines.length, 3);
  assert.equal(clean.good!.lines[0]!.t, 1.23);
  assert.equal(clean.good!.lines[2]!.t, null);
  assert.equal(clean.good!.source, "lrc");
  assert.deepEqual(loadLyricsCache(), {}); // no localStorage in node → empty, never throws
});
