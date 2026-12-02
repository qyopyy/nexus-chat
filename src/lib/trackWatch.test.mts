import test from "node:test";
import assert from "node:assert/strict";
import { malwareDownloadHint, spotifyTrackLink } from "./trackWatch.ts";

test("a pasted Spotify track becomes the public track page", () => {
  assert.equal(spotifyTrackLink("https://open.spotify.com/track/6rqhFgbbKwnb9MLmUQDhG6?si=abc"), "https://open.spotify.com/track/6rqhFgbbKwnb9MLmUQDhG6");
  assert.equal(spotifyTrackLink("spotify:track:6rqhFgbbKwnb9MLmUQDhG6"), "https://open.spotify.com/track/6rqhFgbbKwnb9MLmUQDhG6");
  assert.equal(spotifyTrackLink("https://evil-spotify.com/track/6rqhFgbbKwnb9MLmUQDhG6"), null);
  assert.equal(spotifyTrackLink("https://open.spotify.com/album/6rqhFgbbKwnb9MLmUQDhG6"), null);
});

test("installer links are called out before the network scan", () => {
  assert.match(malwareDownloadHint("https://example.com/app.apk") || "", /installer/);
  assert.equal(malwareDownloadHint("https://open.spotify.com/track/6rqhFgbbKwnb9MLmUQDhG6"), null);
  assert.match(malwareDownloadHint("not a link") || "", /full link/);
});
