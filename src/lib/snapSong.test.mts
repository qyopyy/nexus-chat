import test from "node:test";
import assert from "node:assert/strict";
import { SONG_MAX_BYTES, clampStart, clock, hookStart, isSong, songList, songSpan, songTitle } from "./snapSong.ts";

const f = (over: Record<string, unknown> = {}) => ({ id: "1", name: "Night drive.wav", mime: "audio/wav", folder: "", bytes: 1000, created_at: "2026-12-20T10:00:00Z", ...over }) as Parameters<typeof songList>[0][number];

test("what counts as a song", () => {
  assert.ok(isSong(f()));
  assert.ok(isSong(f({ mime: null, name: "beat.FLAC" })));
  assert.ok(isSong(f({ mime: "application/octet-stream", name: "beat.m4a" })));
  assert.ok(!isSong(f({ mime: "video/mp4", name: "clip.mp4" })));
  assert.ok(!isSong(f({ mime: null, name: "song.999studio" })));
});

test("songs from 999 Studio come first, then the newest; too large ones and other files stay out", () => {
  const list = songList([
    f({ id: "a", created_at: "2026-12-25T10:00:00Z" }),
    f({ id: "b", folder: "999 Studio/Exports", created_at: "2026-12-01T10:00:00Z" }),
    f({ id: "c", folder: "999 Studio", created_at: "2026-12-02T10:00:00Z" }),
    f({ id: "d", bytes: SONG_MAX_BYTES + 1 }),
    f({ id: "e", bytes: 0 }),
    f({ id: "g", name: "photo.jpg", mime: "image/jpeg" }),
  ]);
  assert.deepEqual(list.map((x) => x.id), ["c", "b", "a"]);
  assert.deepEqual(songList([f({ id: "a", artist: "MA Beats" }), f({ id: "b", name: "Other.mp3" })], "ma b").map((x) => x.id), ["a"]);
});

test("a title without its file ending", () => {
  assert.equal(songTitle(f({ name: "Night drive (final).wav" })), "Night drive (final)");
  assert.equal(songTitle(f({ title: " City Lights " })), "City Lights");
  assert.equal(songTitle(f({ name: ".wav" })), ".wav");
});

test("a clip can't start after the song is over", () => {
  assert.equal(clampStart(-4, 100), 0);
  assert.equal(clampStart(50, 100), 50);
  assert.equal(clampStart(99, 100), 97);
  assert.equal(clampStart(5, 2), 0);
  assert.equal(clampStart(NaN, 100), 0);
});

test("the clip starts at the loud part", () => {
  const peaks = new Float32Array(200);
  for (let i = 0; i < 100; i++) {
    const a = i >= 40 && i < 60 ? 0.9 : 0.3;
    peaks[i * 2] = -a;
    peaks[i * 2 + 1] = a;
  }
  assert.equal(hookStart(peaks, 100, 15), 40);
  assert.equal(hookStart(peaks, 100, 180), 40, "also when a video may be longer than the song");
  assert.equal(hookStart(peaks, 24, 15), 0, "a song hardly longer than a clip starts at its beginning");
  assert.equal(hookStart(new Float32Array(200).map((_, i) => (i % 2 ? 0.5 : -0.5)), 100, 15), 0, "the same all the way: from the start");
});

test("times and lengths", () => {
  assert.equal(clock(65.9), "1:05");
  assert.equal(clock(-3), "0:00");
  assert.equal(clock(NaN), "0:00");
  assert.equal(songSpan(10, 200, 60), 62);
  assert.equal(songSpan(190, 200, 60), 10);
});
