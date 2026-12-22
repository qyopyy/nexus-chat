import { test } from "node:test";
import assert from "node:assert/strict";
import { fallbackFeed, relTime, shapeCommits, UPDATES_CACHE_MS, UPDATES_CDN_FALLBACK, UPDATES_CDN_OK } from "./updatesFeed.ts";

const raw = [
  {
    sha: "265782a1b2c3d4e5f60718293a4b5c6d7e8f90a1",
    html_url: "https://github.com/qyopyy/nexus-chat/commit/265782a1b2c3d4e5f60718293a4b5c6d7e8f90a1",
    commit: { message: "1.48.0: Genius lyrics, GIPHY quota economy\n\nLong body that must not leak into the row title.", author: { name: "Martin", date: "2026-12-22T10:00:00Z" } },
    author: { login: "qyopyy" },
  },
  {
    sha: "abc1234def567890abc1234def567890abc12345",
    html_url: "https://github.com/qyopyy/nexus-chat/commit/abc1234def567890abc1234def567890abc12345",
    commit: { message: "Fix PWA manifest test", author: { name: "A Contributor", date: "2026-12-22T09:00:00Z" } },
    author: null, // unlinked git author → fall back to the git name
  },
];

test("shapeCommits: first line, short sha, author preference, link", () => {
  const rows = shapeCommits(raw);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].title, "1.48.0: Genius lyrics, GIPHY quota economy");
  assert.equal(rows[0].shortSha, "265782a");
  assert.equal(rows[0].author, "qyopyy"); // GitHub login wins over git name
  assert.equal(rows[0].url, raw[0].html_url);
  assert.equal(rows[1].author, "A Contributor");
});

test("shapeCommits: malformed entries are dropped, never guessed", () => {
  assert.deepEqual(shapeCommits(null), []);
  assert.deepEqual(shapeCommits({ message: "rate limited" }), []);
  assert.deepEqual(shapeCommits("nope"), []);
  const rows = shapeCommits([
    { sha: "", commit: { message: "x", author: { date: "2026-12-22T09:00:00Z" } } },
    { sha: "deadbeef", commit: { message: "", author: { date: "2026-12-22T09:00:00Z" } } },
    { sha: "deadbeef", commit: { message: "ok title", author: { date: "not-a-date" } } },
    { sha: "deadbeefcafe", commit: { message: "  \nsecond line only", author: { date: "2026-12-22T09:00:00Z" } } },
    null,
    42,
  ]);
  assert.deepEqual(rows, []);
});

test("shapeCommits: missing html_url falls back to the canonical commit URL", () => {
  const rows = shapeCommits([{ sha: "cafebabe1234567890", commit: { message: "Hi", author: { name: "M", date: "2026-12-22T09:00:00Z" } }, author: null }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].url, "https://github.com/qyopyy/nexus-chat/commit/cafebabe1234567890");
  assert.equal(rows[0].author, "M");
});

test("fallbackFeed: timeline-only body, honestly flagged", () => {
  const body = fallbackFeed(123_456);
  assert.equal(body.ok, true);
  assert.equal(body.githubOk, false);
  assert.deepEqual(body.commits, []);
  assert.equal(body.at, 123_456);
});

test("cache policy: 5 min server cache; fallback CDN window is shorter", () => {
  assert.equal(UPDATES_CACHE_MS, 300_000);
  assert.match(UPDATES_CDN_OK, /s-maxage=300/);
  assert.match(UPDATES_CDN_FALLBACK, /s-maxage=60/);
});

test("relTime: human ages, garbage in → empty", () => {
  const now = Date.parse("2026-12-22T12:00:00Z");
  assert.equal(relTime("2026-12-22T11:59:40Z", now), "just now");
  assert.equal(relTime("2026-12-22T11:30:00Z", now), "30 min ago");
  assert.equal(relTime("2026-12-22T09:00:00Z", now), "3 h ago");
  assert.equal(relTime("2026-12-20T12:00:00Z", now), "2 d ago");
  assert.equal(relTime("junk", now), "");
});
