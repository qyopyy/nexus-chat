import { test } from "node:test";
import assert from "node:assert/strict";
import {
  analyzeDraft,
  claimBackingRelease,
  claimableArtistNames,
  countSyllables,
  lineSyllables,
  lyricsCardModel,
  rhymeKey,
  searchGeniusProfiles,
  snapshotReleases,
} from "./geniusTools.ts";
import { EMPTY_GENIUS, sanitizeGenius, type GeniusPayload } from "./genius.ts";

test("countSyllables: heuristic estimates for common words", () => {
  assert.equal(countSyllables("cat"), 1);
  assert.equal(countSyllables("hello"), 2);
  assert.equal(countSyllables("beautiful"), 3);
  assert.equal(countSyllables("table"), 2);
  assert.equal(countSyllables(""), 0);
  assert.equal(countSyllables("123"), 0);
  assert.equal(lineSyllables("hello world"), 3);
});

test("rhymeKey: rhyming words share a key, others do not", () => {
  assert.equal(rhymeKey("night"), rhymeKey("light"));
  assert.equal(rhymeKey("day"), rhymeKey("way"));
  assert.equal(rhymeKey("love"), rhymeKey("above"));
  assert.notEqual(rhymeKey("night"), rhymeKey("day"));
  assert.equal(rhymeKey(""), "");
});

test("analyzeDraft: syllables + ABAB scheme", () => {
  const out = analyzeDraft("walking through the night\nchasing the light of day\neverything turns to light\nand slowly fades away");
  assert.equal(out.length, 4);
  assert.deepEqual(out.map((l) => l.scheme), ["A", "B", "A", "B"]);
  assert.ok(out.every((l) => l.syllables > 0));
  assert.equal(out[0].endWord, "night");
});

test("analyzeDraft: empty input yields no lines", () => {
  assert.deepEqual(analyzeDraft(""), []);
  assert.deepEqual(analyzeDraft("\n\n  \n"), []);
});

test("lyricsCardModel: picks chosen lines, falls back to the first four", () => {
  const p: GeniusPayload = {
    ...EMPTY_GENIUS,
    songTitle: "Midnight",
    songArtist: "qyopy",
    lines: [0, 1, 2, 3, 4].map((i) => ({ t: i, text: `line ${i}` })),
  };
  const chosen = lyricsCardModel(p, [3, 1]);
  assert.deepEqual(chosen.lines, ["line 3", "line 1"]);
  assert.equal(chosen.title, "Midnight");
  const fallback = lyricsCardModel(p);
  assert.deepEqual(fallback.lines, ["line 0", "line 1", "line 2", "line 3"]);
  const empty = lyricsCardModel(EMPTY_GENIUS);
  assert.equal(empty.title, "Untitled");
});

test("searchGeniusProfiles: matches songs, showcase entries and lyric lines in loaded profiles", () => {
  const mk = (appearance: unknown) => ({ id: Math.random().toString(36).slice(2), appearance: appearance as Record<string, unknown> });
  const profiles = [
    { id: "u1", appearance: { genius: sanitizeGenius({ songTitle: "Neon Rain", songArtist: "A", lines: [{ t: 0, text: "dancing in the neon rain" }] }) } },
    { id: "u2", appearance: { genius: sanitizeGenius({ showcase: [{ id: "s1", title: "Rain Check", artist: "B" }] }) } },
    { id: "u3", appearance: { genius: sanitizeGenius({ songTitle: "Other", songArtist: "C" }) } },
  ];
  void mk;
  const byTitle = searchGeniusProfiles(profiles, "neon rain");
  assert.equal(byTitle[0]?.userId, "u1");
  assert.equal(byTitle[0]?.kind, "song");
  const byShowcase = searchGeniusProfiles(profiles, "rain check");
  assert.equal(byShowcase[0]?.userId, "u2");
  assert.equal(byShowcase[0]?.kind, "showcase");
  const byLyric = searchGeniusProfiles(profiles, "dancing in the");
  assert.equal(byLyric[0]?.userId, "u1");
  assert.equal(byLyric[0]?.kind, "lyric");
  assert.deepEqual(searchGeniusProfiles(profiles, "x"), []); // too short
  assert.deepEqual(searchGeniusProfiles([], "neon"), []);
});

test("claim helpers: only the account's own releases back a claim", () => {
  const releases = [
    { id: "r1", title: "One", primary_artist_name: "qyopy", release_type: "Single", release_date: "2026-01-01", status: "live" },
    { id: "r2", title: "Two", primary_artist_name: "qyopy", release_type: "EP", release_date: "2026-06-01", status: "live" },
    { id: "r3", title: "Three", primary_artist_name: "Someone Else", release_type: "Single", release_date: "2026-03-01", status: "draft" },
  ];
  assert.equal(claimBackingRelease(releases, "QYOPY")?.id, "r1"); // case-insensitive
  assert.equal(claimBackingRelease(releases, "Not Mine"), null);
  assert.equal(claimBackingRelease(releases, ""), null);
  assert.deepEqual(claimableArtistNames(releases), ["qyopy", "Someone Else"]);
});

test("snapshotReleases: only the claimed artist's releases, newest first, capped", () => {
  const releases = [
    { id: "r1", title: "Old", primary_artist_name: "qyopy", release_type: "Single", release_date: "2025-01-01", status: "live", store_links: { spotify: "https://open.spotify.com/album/1" } },
    { id: "r2", title: "New", primary_artist_name: "qyopy", release_type: "Album", release_date: "2026-06-01", status: "live" },
    { id: "r3", title: "Other", primary_artist_name: "Nope", release_type: "Single", release_date: "2026-07-01", status: "live" },
  ];
  const snaps = snapshotReleases(releases, "qyopy", { r2: "https://img.example/new.jpg" });
  assert.deepEqual(snaps.map((s) => s.id), ["r2", "r1"]);
  assert.equal(snaps[0].artworkUrl, "https://img.example/new.jpg");
  assert.equal(snaps[1].storeLinks.spotify, "https://open.spotify.com/album/1");
  assert.deepEqual(snapshotReleases([], "qyopy"), []);
});
