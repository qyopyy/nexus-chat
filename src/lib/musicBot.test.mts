import assert from "node:assert/strict";
import test from "node:test";
import { isBotTrack, parseMusicCommand, parseMusicLink, trackSource } from "./musicBot.ts";

test("parseMusicLink finds YouTube links in chat text", () => {
  assert.equal(parseMusicLink("https://www.youtube.com/watch?v=dQw4w9WgXcQ")?.source, "youtube");
  assert.equal(parseMusicLink("yo play this https://youtu.be/dQw4w9WgXcQ please")?.source, "youtube");
  assert.equal(parseMusicLink("https://www.youtube.com/shorts/dQw4w9WgXcQ")?.source, "youtube");
  assert.equal(parseMusicLink("https://music.youtube.com/watch?v=dQw4w9WgXcQ")?.source, "youtube");
  assert.equal(parseMusicLink("(https://youtu.be/dQw4w9WgXcQ)")?.source, "youtube");
});

test("parseMusicLink finds SoundCloud track links and rejects non-tracks", () => {
  assert.equal(parseMusicLink("https://soundcloud.com/artistname/track-name")?.source, "soundcloud");
  assert.equal(parseMusicLink("listen: https://soundcloud.com/artistname/track-name.")?.source, "soundcloud");
  assert.equal(parseMusicLink("https://soundcloud.com/artistname/sets/a-mix"), null); // sets are not tracks
  assert.equal(parseMusicLink("https://soundcloud.com/artistname"), null); // profiles are not tracks
  assert.equal(parseMusicLink("https://soundcloud.com/discover"), null);
});

test("parseMusicLink ignores ordinary text and other links", () => {
  assert.equal(parseMusicLink("hello there"), null);
  assert.equal(parseMusicLink("https://example.com/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(parseMusicLink(""), null);
});

test("parseMusicCommand handles the play command", () => {
  const cmd = parseMusicCommand("/play https://youtu.be/dQw4w9WgXcQ");
  assert.equal(cmd?.name, "play");
  assert.equal(cmd && cmd.name === "play" ? cmd.url.includes("youtube.com/watch") : false, true); // youtu.be normalises to the watch URL
  assert.equal(parseMusicCommand("/play https://soundcloud.com/a/b")?.name, "play");
  // /play with no usable link falls through to the bots edge function,
  // which answers with usage help — it is not swallowed here.
  assert.equal(parseMusicCommand("/play"), null);
  assert.equal(parseMusicCommand("/play some words"), null);
});

test("parseMusicCommand handles queue controls and aliases", () => {
  assert.equal(parseMusicCommand("/np")?.name, "np");
  assert.equal(parseMusicCommand("/nowplaying")?.name, "np");
  assert.equal(parseMusicCommand("/queue")?.name, "queue");
  assert.equal(parseMusicCommand("/q")?.name, "queue");
  assert.equal(parseMusicCommand("/skip")?.name, "skip");
  assert.equal(parseMusicCommand("/next")?.name, "skip");
  assert.equal(parseMusicCommand("/stop")?.name, "stop");
  assert.equal(parseMusicCommand("  /SKIP ")?.name, "skip");
});

test("parseMusicCommand leaves other bots' commands alone", () => {
  assert.equal(parseMusicCommand("/roll 20"), null);
  assert.equal(parseMusicCommand("/poll Best song?"), null);
  assert.equal(parseMusicCommand("/ai hello"), null);
  assert.equal(parseMusicCommand("play https://youtu.be/dQw4w9WgXcQ"), null); // no slash, no command
  assert.equal(parseMusicCommand(""), null);
});

test("trackSource derives the badge from the bot prefix in the track url", () => {
  assert.equal(trackSource("sb://space-music/space1/bot/bot-yt-123.mp3"), "youtube");
  assert.equal(trackSource("sb://space-music/space1/bot/bot-sc-123.flac"), "soundcloud");
  assert.equal(trackSource("sb://space-music/space1/plain-upload.mp3"), null);
  assert.equal(trackSource("https://open.spotify.com/track/xyz"), null);
  assert.equal(trackSource(null), null);
  assert.equal(trackSource(""), null);
  assert.equal(isBotTrack("sb://space-music/space1/bot/bot-yt-123.mp3"), true);
  assert.equal(isBotTrack("sb://space-music/space1/plain-upload.mp3"), false);
});
