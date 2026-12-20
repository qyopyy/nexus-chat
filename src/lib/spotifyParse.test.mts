import test from "node:test";
import assert from "node:assert/strict";
import { classifyError, fmtMs, keepPlayerError, libraryTracks, parsePlaylist, parseState, parseTrack, parseTrackEntries, pickPlaybackDevice, playBody, playbackBlocked, playedMs, playlistAddTarget, queueFrom, shuffleUris } from "./spotifyParse.ts";

const track = { id: "t1", uri: "spotify:track:t1", name: "Song", duration_ms: 185000, explicit: true, artists: [{ name: "A" }, { name: "B" }], album: { name: "Alb", images: [{ url: "big", width: 640 }, { url: "mid", width: 300 }, { url: "small", width: 64 }] } };

test("track parsing", () => {
  const t = parseTrack(track)!;
  assert.equal(t.artists, "A, B");
  assert.equal(t.image, "mid");
  assert.equal(t.explicit, true);
  assert.equal(parseTrack({ ...track, type: "episode" }), null);
  assert.equal(parseTrack(null), null);
  assert.equal(parseTrack({ ...track, is_local: true })!.playable, false);
});
test("entries accept track, item and bare shapes; skip nulls/episodes", () => {
  const page = { total: 5, next: "x", items: [{ track }, { item: { ...track, id: "t2", uri: "spotify:track:t2" } }, { track: null }, { item: { ...track, type: "episode" } }, { ...track, id: "t3", uri: "spotify:track:t3" }] };
  const r = parseTrackEntries(page);
  assert.deepEqual(r.tracks.map((t) => t.id), ["t1", "t2", "t3"]);
  assert.equal(r.total, 5);
  assert.equal(r.next, true);
  assert.deepEqual(parseTrackEntries(undefined), { tracks: [], total: 0, next: false });
});
test("playlist parsing: old and new total field, ownership", () => {
  const a = parsePlaylist({ id: "p", name: "Mix", owner: { id: "me", display_name: "Me" }, tracks: { total: 12 }, images: [{ url: "i", width: null }] }, "me")!;
  assert.equal(a.total, 12);
  assert.equal(a.mine, true);
  const b = parsePlaylist({ id: "q", name: "Other", owner: { id: "x" }, items: { total: 3 } }, "me")!;
  assert.equal(b.total, 3);
  assert.equal(b.mine, false);
  assert.equal(b.uri, "spotify:playlist:q");
  assert.equal(parsePlaylist({}, null), null);
});
test("state", () => {
  assert.equal(parseState(null), null);
  const s = parseState({ is_playing: true, progress_ms: 1000, item: track, device: { id: "d", name: "Phone", type: "Smartphone", is_active: true, volume_percent: 40 }, shuffle_state: true, context: { uri: "spotify:playlist:p" } })!;
  assert.equal(s.playing, true);
  assert.equal(s.device!.name, "Phone");
  assert.equal(s.repeat, "off");
  assert.equal(s.contextUri, "spotify:playlist:p");
  assert.equal(parseState({ is_playing: false, device: { id: "d" }, repeat_state: "track" })!.repeat, "track");
});
test("errors are classified", () => {
  assert.equal(classifyError(403, { error: { status: 403, message: "Player command failed: Premium required", reason: "PREMIUM_REQUIRED" } }), "premium");
  assert.equal(classifyError(404, { error: { message: "Player command failed: No active device found", reason: "NO_ACTIVE_DEVICE" } }), "nodevice");
  assert.equal(classifyError(403, { error: { message: "Insufficient client scope" } }), "scope");
  assert.equal(classifyError(403, { error: { message: "User not registered in the Developer Dashboard" } }), "dev");
  assert.equal(classifyError(401, {}), "auth");
  assert.equal(classifyError(429, {}), "limit");
  assert.equal(classifyError(500, null), "other");
});
test("play queue starts at the chosen song and stops at 100", () => {
  const tracks = Array.from({ length: 150 }, (_, i) => ({ uri: `spotify:track:${i}`, playable: i !== 3 }));
  const from = queueFrom(tracks, "spotify:track:10");
  assert.equal(from[0], "spotify:track:10");
  assert.equal(from.length, 100);
  assert.equal(from.at(-1), "spotify:track:109");
  assert.equal(from.includes("spotify:track:3"), false);
  assert.equal(queueFrom(tracks, "spotify:track:3")[0], "spotify:track:0");
  assert.deepEqual(queueFrom([{ uri: "spotify:track:x", playable: false }], "spotify:track:x"), []);
});

test("shuffle keeps every uri and can be deterministic", () => {
  const uris = ["a", "b", "c", "d"];
  const shuffled = shuffleUris(uris, () => 0);
  assert.equal(shuffled.length, 4);
  assert.deepEqual([...shuffled].sort(), [...uris].sort());
  assert.notDeepEqual(shuffled, uris);
  assert.deepEqual(uris, ["a", "b", "c", "d"]);
  assert.equal(shuffleUris(Array.from({ length: 140 }, (_, i) => String(i))).length, 100);
});

test("device pick prefers the browser, then the active phone, then the only phone", () => {
  const phone = { id: "phone", active: true };
  const speaker = { id: "speaker", active: false };
  assert.equal(pickPlaybackDevice([phone, speaker], "web", true), "phone");
  assert.equal(pickPlaybackDevice([phone, speaker], "web", false), "web");
  assert.equal(pickPlaybackDevice([speaker, { id: "other", active: false }], null), null);
  assert.equal(pickPlaybackDevice([{ id: "phone", active: false, restricted: true }, { id: "speaker", active: false }], null), "speaker");
  assert.equal(pickPlaybackDevice([], null), null);
});

test("only a known free product blocks playback", () => {
  assert.equal(playbackBlocked("free"), true);
  assert.equal(playbackBlocked(" Open "), true);
  assert.equal(playbackBlocked("premium"), false);
  assert.equal(playbackBlocked(null), false);
  assert.equal(playbackBlocked(undefined), false);
});

test("add target is a playlist the user owns", () => {
  const lists = [
    { id: "theirs", mine: false },
    { id: "mine", mine: true },
    { id: "other", mine: true },
  ];
  assert.equal(playlistAddTarget(lists, null)?.id, "mine");
  assert.equal(playlistAddTarget(lists, "other")?.id, "other");
  assert.equal(playlistAddTarget(lists, "theirs")?.id, "mine");
  assert.equal(playlistAddTarget([{ id: "theirs", mine: false }], "theirs"), null);
});

test("library rows skip gaps and episodes and read the item field", () => {
  const rows = libraryTracks({
    items: [
      { track: { id: "t1", name: "Song", duration_ms: 1000, external_urls: { spotify: "https://open.spotify.com/track/t1" }, artists: [{ id: "a", name: "A" }], album: { name: "Alb", images: [{ url: "art" }] } } },
      { track: null },
      { item: { id: "t2", name: "New shape", type: "track", artists: [], album: null } },
      { track: { id: "ep", name: "Show", type: "episode" } },
    ],
  });
  assert.deepEqual(rows.map((t) => t.id), ["t1", "t2"]);
  assert.equal(rows[1].album.images.length, 0);
  assert.equal(rows[1].external_urls.spotify, "https://open.spotify.com/track/t2");
  assert.deepEqual(libraryTracks(null), []);
});

test("a failed play stays visible until something is actually playing", () => {
  assert.deepEqual(keepPlayerError({ err: "nodevice", errText: "No device" }, null), { err: "nodevice", errText: "No device" });
  assert.deepEqual(keepPlayerError({ err: "premium", errText: "Premium" }, { playing: true }), { err: null, errText: null });
  assert.deepEqual(keepPlayerError({ err: null, errText: null }, null), { err: null, errText: null });
});

test("progress advances only while playing", () => {
  assert.equal(playedMs(1000, false, 0, 5000), 1000);
  assert.equal(playedMs(1000, true, 4000, 5500), 2500);
  assert.equal(playedMs(-10, true, 0, 1000), 0);
});

test("play body and time", () => {
  assert.deepEqual(playBody({ context: "spotify:playlist:p", offsetUri: "spotify:track:t1" }), { context_uri: "spotify:playlist:p", offset: { uri: "spotify:track:t1" } });
  assert.deepEqual(playBody({ uris: ["a", "b"], offsetUri: "zzz" }), { uris: ["a", "b"] });
  assert.deepEqual(playBody({ uris: ["a", "b"], offsetUri: "b" }), { uris: ["a", "b"], offset: { uri: "b" } });
  assert.equal(playBody({ uris: Array(300).fill("x") }).uris instanceof Array, true);
  assert.equal(fmtMs(185000), "3:05");
  assert.equal(fmtMs(-5), "0:00");
});
