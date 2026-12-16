import test from "node:test";
import assert from "node:assert/strict";
import { classifyTakedownQuery, explainSpotifyFailure, explainSpotifyMessage, pickTakedownCredentials, takedownTarget, SPOTIFY_PREMIUM_OWNER } from "./spotifyTakedownParse.ts";

const ID = "4cOdK2wGLETKBW3PvgPWqT";
const FRAGMENT = "26dlsi%3D70f330dd3f3d4e1a&~channel=instagram&feature=organic&_branch_match_id=1661839579850332232";

test("an Instagram Branch tail is not a track and is not sent to Spotify", () => {
  const parsed = classifyTakedownQuery(FRAGMENT);
  assert.equal(parsed.ok, false);
  if (parsed.ok) return;
  assert.equal(parsed.reason, "fragment");
  const target = takedownTarget(FRAGMENT);
  assert.ok("error" in target);
  assert.match(target.error, /Instagram share link/);
  assert.equal("url" in target, false);
  assert.equal("isrc" in target, false);
});

test("a full track link keeps its id when the share query ends in that same tail", () => {
  const url = `https://open.spotify.com/track/${ID}?si=abc&dlsi=70f330dd3f3d4e1a&~channel=instagram&feature=organic&_branch_match_id=1661839579850332232`;
  assert.deepEqual(takedownTarget(url), { url: `https://open.spotify.com/track/${ID}` });
  assert.deepEqual(takedownTarget(`spotify:track:${ID}`), { url: `https://open.spotify.com/track/${ID}` });
  assert.deepEqual(takedownTarget(`https://open.spotify.com/intl-hu/album/${ID}`), { url: `https://open.spotify.com/album/${ID}` });
});

test("a URL-encoded canonical track inside a short link is unwrapped", () => {
  const canonical = encodeURIComponent(`https://open.spotify.com/track/${ID}`);
  const share = `https://spotify.link/AbCdEf?$canonical_url=${canonical}&~channel=instagram&feature=organic`;
  assert.deepEqual(takedownTarget(share), { url: `https://open.spotify.com/track/${ID}` });
});

test("a short link with no track id is refused", () => {
  const target = takedownTarget("https://spotify.link/AbCdEf");
  assert.ok("error" in target && /short link/.test(target.error));
});

test("ISRCs are accepted and artist profiles are not", () => {
  assert.deepEqual(takedownTarget("us-um7-1703861"), { isrc: "USUM71703861" });
  const artist = takedownTarget(`https://open.spotify.com/artist/${ID}`);
  assert.ok("error" in artist && /artist profile/.test(artist.error));
  const junk = takedownTarget("not a link");
  assert.ok("error" in junk && /neither/.test(junk.error));
});

test("the premium-owner 403 is explained without treating it as a bad key", () => {
  const body = JSON.stringify({
    error: {
      status: 403,
      message: "Active premium subscription required for the owner of the app. When the subscription status changes, it can take a few hours before requests are allowed again.",
    },
  });
  const wrapped = `Spotify 403: ${body.slice(0, 160)}`;
  assert.equal(explainSpotifyFailure(403, body), SPOTIFY_PREMIUM_OWNER);
  assert.equal(explainSpotifyMessage(wrapped), SPOTIFY_PREMIUM_OWNER);
  assert.match(SPOTIFY_PREMIUM_OWNER, /does not bypass/);
  assert.match(SPOTIFY_PREMIUM_OWNER, /Premium/);
  assert.equal(explainSpotifyFailure(404, body), null);
  assert.equal(explainSpotifyFailure(403, "User not registered in the Developer Dashboard"), null);
});

test("takedown prefers its own app pair and ignores a half-filled one", () => {
  assert.equal(pickTakedownCredentials({ takedownId: "new-app", takedownSecret: "", id: "old-app", secret: "old-secret" }, { id: "vault-app", secret: "vault-secret" })?.source, "takedown-vault");
  assert.equal(pickTakedownCredentials({ takedownId: "new-app", takedownSecret: "new-secret", id: "old-app", secret: "old-secret" }, { id: "vault-app", secret: "vault-secret" })?.id, "new-app");
  assert.equal(pickTakedownCredentials({ id: "old-app", secret: "old-secret" }, null)?.source, "app");
  assert.equal(pickTakedownCredentials({}, { id: "", secret: "x" }), null);
});
