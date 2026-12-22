import assert from "node:assert/strict";
import test from "node:test";
import { hasKindForMessage, messageMatchesFilters, parseSearchQuery } from "./searchFilters.ts";

test("parseSearchQuery extracts filters and leaves the rest as text", () => {
  const f = parseSearchQuery("hello world from:@Martin has:image after:2026-01-01 before:2026-02-01");
  assert.equal(f.text, "hello world");
  assert.equal(f.from, "Martin");
  assert.deepEqual(f.has, ["image"]);
  assert.equal(f.after, "2026-01-01");
  assert.equal(f.before, "2026-02-01");
});

test("parseSearchQuery accepts from:user without @ and dedupes has:", () => {
  const f = parseSearchQuery("from:bob has:link has:link has:GIF cats");
  assert.equal(f.from, "bob");
  assert.deepEqual(f.has, ["link", "gif"]);
  assert.equal(f.text, "cats");
});

test("junk tokens stay in the text", () => {
  const f = parseSearchQuery("has:banana before:2026-13-40 after:tomorrow from: real talk");
  assert.equal(f.has, undefined);
  assert.equal(f.before, undefined);
  assert.equal(f.after, undefined);
  assert.equal(f.from, undefined);
  assert.equal(f.text, "has:banana before:2026-13-40 after:tomorrow from: real talk");
});

test("empty query parses to empty text", () => {
  assert.deepEqual(parseSearchQuery("   "), { text: "" });
});

const base = { author_id: "u1", created_at: "2026-01-15T12:00:00Z", content: "", attachment_url: null, attachment_name: null, attachment_type: null };

test("hasKindForMessage classifies attachments, gifs and links", () => {
  assert.deepEqual(hasKindForMessage({ ...base, attachment_url: "sb://x", attachment_type: "image/png" }), ["image", "file"]);
  assert.deepEqual(hasKindForMessage({ ...base, attachment_url: "sb://x", attachment_type: "image/gif" }), ["image", "gif", "file"]);
  assert.deepEqual(hasKindForMessage({ ...base, attachment_url: "sb://x", attachment_type: "video/mp4" }), ["video", "file"]);
  assert.deepEqual(hasKindForMessage({ ...base, attachment_url: "sb://x", attachment_type: "audio/mpeg" }), ["audio", "file"]);
  assert.deepEqual(hasKindForMessage({ ...base, attachment_url: "sb://x", attachment_type: "application/pdf" }), ["file"]);
  assert.ok(hasKindForMessage({ ...base, content: "[gif: party]" }).includes("gif"));
  assert.ok(hasKindForMessage({ ...base, content: "see https://example.com/x" }).includes("link"));
  assert.deepEqual(hasKindForMessage({ ...base, content: "plain" }), []);
});

test("messageMatchesFilters: text, from, has and date bounds", () => {
  const byName = { martin: "u1", bob: "u2" };
  const m = { ...base, content: "Hello https://x.co", attachment_url: "sb://a", attachment_type: "image/png" };
  assert.equal(messageMatchesFilters(m, parseSearchQuery("hello"), byName), true);
  assert.equal(messageMatchesFilters(m, parseSearchQuery("bye"), byName), false);
  assert.equal(messageMatchesFilters(m, parseSearchQuery("from:@martin"), byName), true);
  assert.equal(messageMatchesFilters(m, parseSearchQuery("from:bob"), byName), false);
  assert.equal(messageMatchesFilters(m, parseSearchQuery("from:nobody"), byName), false);
  assert.equal(messageMatchesFilters(m, parseSearchQuery("has:image has:link"), byName), true);
  assert.equal(messageMatchesFilters(m, parseSearchQuery("has:video"), byName), false);
  // after is inclusive of the named day, before is exclusive
  assert.equal(messageMatchesFilters(m, parseSearchQuery("after:2026-01-15"), byName), true);
  assert.equal(messageMatchesFilters(m, parseSearchQuery("after:2026-01-16"), byName), false);
  assert.equal(messageMatchesFilters(m, parseSearchQuery("before:2026-01-16"), byName), true);
  assert.equal(messageMatchesFilters(m, parseSearchQuery("before:2026-01-15"), byName), false);
});
