import assert from "node:assert/strict";
import test from "node:test";
import { buildCaptionPack, buildLeaseContract, cleanFanUrl, fanLinkShareText, hashtagSet, leaseTier, rotateBy, slugifyTitle } from "./creatorStudio.ts";

test("lease contract includes the tier terms, split and parties", () => {
  const text = buildLeaseContract({
    producer: "MA Beats",
    artist: "KicsiDen",
    beatTitle: "Midnight Phonk",
    tier: "premium",
    price: "79",
    currency: "usd",
    date: "2026-12-22",
    termYears: 3,
    producerShare: 50,
  });
  assert.match(text, /Premium Lease/);
  assert.match(text, /USD 79/);
  assert.match(text, /250,000/);
  assert.match(text, /Producer 50% \/ Artist 50%/);
  assert.match(text, /prod\. by MA Beats/);
  assert.match(text, /3 years/);
});

test("exclusive contract transfers rights and drops the lease language", () => {
  const text = buildLeaseContract({ producer: "P", artist: "A", beatTitle: "B", tier: "exclusive", price: "500", currency: "EUR", date: "2026-01-01", termYears: 99, producerShare: 30 });
  assert.match(text, /EXCLUSIVE RIGHTS/);
  assert.match(text, /removed from sale/);
  assert.equal(leaseTier("exclusive").streams, "Unlimited");
});

test("caption pack is deterministic per track and respects platform", () => {
  const a = buildCaptionPack({ title: "NOVA", artist: "Martin", genre: "phonk", mood: "dark", platform: "instagram", releaseDate: "", outNow: true });
  const b = buildCaptionPack({ title: "NOVA", artist: "Martin", genre: "phonk", mood: "dark", platform: "instagram", releaseDate: "", outNow: true });
  assert.deepEqual(a, b);
  assert.equal(a.captions.length, 3);
  assert.ok(a.hashtags.includes("#phonk"));
  assert.ok(a.hashtags.includes("#darkvibes"));
  assert.ok(a.full.includes("NOVA"));
  const x = buildCaptionPack({ title: "NOVA", artist: "Martin", genre: "phonk", mood: "", platform: "x", releaseDate: "", outNow: true });
  assert.ok(x.hashtags.length <= 5);
  assert.ok(x.captions.every((c) => c.length <= 240));
});

test("hashtag sizes grow small < medium < large and dedupe", () => {
  const s = hashtagSet("rap", "", "small");
  const m = hashtagSet("rap", "", "medium");
  const l = hashtagSet("rap", "", "large");
  assert.ok(s.length < m.length && m.length < l.length);
  assert.equal(new Set(l).size, l.length);
});

test("rotateBy wraps deterministically", () => {
  assert.deepEqual(rotateBy([1, 2, 3], 4), [2, 3, 1]);
  assert.deepEqual(rotateBy([], 3), []);
});

test("fan urls validate against the platform host", () => {
  assert.ok(cleanFanUrl("spotify", "open.spotify.com/track/abc"));
  assert.equal(cleanFanUrl("spotify", "https://youtube.com/watch?v=x"), null);
  assert.ok(cleanFanUrl("youtube", "https://youtu.be/abc123"));
  assert.equal(cleanFanUrl("apple", "not a url"), null);
  assert.equal(cleanFanUrl("soundcloud", "https://evil-soundcloud.com/x"), null);
});

test("slug + share text", () => {
  assert.equal(slugifyTitle("Éjfél Phonk (VIP Mix)"), "ejfel-phonk-vip-mix");
  const text = fanLinkShareText("NOVA", "Martin", "nova", [{ platform: "spotify", url: "https://open.spotify.com/track/1" }]);
  assert.match(text, /nexusproject\.cc\/l\/nova/);
  assert.match(text, /Spotify:/);
});
