import test from "node:test";
import assert from "node:assert/strict";
import { formatCount, publicHttpsHost, readCount, socialTargets } from "./followerCounts.ts";

test("bio links become one target per platform", () => {
  const rows = socialTargets([
    { url: "https://instagram.com/qyopy" },
    { url: "https://www.instagram.com/p/abc" },
    { url: "https://www.tiktok.com/@qyopy" },
    { url: "https://soundcloud.com/qyopy" },
    { url: "https://x.com/qyopy" },
    { url: "https://github.com/qyopyy" },
    { url: "https://bsky.app/profile/qyopy.bsky.social" },
    { url: "https://www.youtube.com/@qyopy" },
    { url: "https://mastodon.social/@qyopy" },
    { url: "http://127.0.0.1/@nope" },
  ]);
  assert.deepEqual(rows.map((row) => row.platform), ["instagram", "tiktok", "soundcloud", "x", "github", "bluesky", "youtube", "mastodon"]);
  assert.equal(rows[1].handle, "qyopy");
  assert.equal(publicHttpsHost("127.0.0.1"), false);
  assert.equal(publicHttpsHost("localhost"), false);
});

test("counts come from the public payloads", () => {
  assert.equal(readCount("github", JSON.stringify({ followers: 42 })), 42);
  assert.equal(readCount("bluesky", JSON.stringify({ followersCount: 7 })), 7);
  assert.equal(readCount("mastodon", JSON.stringify({ followers_count: 3 })), 3);
  assert.equal(readCount("x", JSON.stringify([{ followers_count: 99 }])), 99);
  assert.equal(readCount("instagram", JSON.stringify({ data: { user: { edge_followed_by: { count: 1200 } } } })), 1200);
  assert.equal(readCount("tiktok", `{"followerCount":5500}`), 5500);
  assert.equal(readCount("soundcloud", `{"followers_count":80}`), 80);
  assert.equal(readCount("youtube", `"subscriberCountText":{"simpleText":"1.2M subscribers"}`), 1_200_000);
  assert.equal(formatCount(1200), "1,200");
  assert.equal(formatCount(1_200_000), "1.2M");
});
