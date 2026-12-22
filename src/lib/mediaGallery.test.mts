import assert from "node:assert/strict";
import test from "node:test";
import { classifyMessage, galleryItems, type GalleryMessage } from "./mediaGallery.ts";

const m = (patch: Partial<GalleryMessage>): GalleryMessage => ({
  id: "1",
  conversation_id: "c1",
  author_id: "u1",
  content: "",
  created_at: "2026-01-01T00:00:00Z",
  attachment_url: null,
  attachment_name: null,
  attachment_type: null,
  deleted_at: null,
  ...patch,
});

test("classifyMessage sorts messages into gallery kinds", () => {
  assert.equal(classifyMessage(m({ attachment_url: "sb://a", attachment_type: "image/png" })), "photos");
  assert.equal(classifyMessage(m({ attachment_url: "sb://a", attachment_type: "video/mp4" })), "videos");
  assert.equal(classifyMessage(m({ attachment_url: "sb://a", attachment_type: "application/pdf" })), "files");
  assert.equal(classifyMessage(m({ attachment_url: "sb://a", attachment_type: null })), "files");
  assert.equal(classifyMessage(m({ content: "look https://example.com" })), "links");
  assert.equal(classifyMessage(m({ content: "just text" })), null);
  assert.equal(classifyMessage(m({ attachment_url: "sb://a", attachment_type: "image/png", deleted_at: "2026-01-02T00:00:00Z" })), null);
  // an attachment wins over a link in the same message
  assert.equal(classifyMessage(m({ attachment_url: "sb://a", attachment_type: "image/png", content: "https://x.co" })), "photos");
});

test("galleryItems sorts newest first, dedupes and drops non-media", () => {
  const items = galleryItems([
    m({ id: "a", created_at: "2026-01-01T00:00:00Z", content: "https://a.co" }),
    m({ id: "b", created_at: "2026-01-03T00:00:00Z", attachment_url: "sb://x", attachment_type: "image/jpeg" }),
    m({ id: "b", created_at: "2026-01-03T00:00:00Z", attachment_url: "sb://x", attachment_type: "image/jpeg" }),
    m({ id: "c", created_at: "2026-01-02T00:00:00Z", content: "no media" }),
  ]);
  assert.deepEqual(items.map((i) => i.message.id), ["b", "a"]);
  assert.deepEqual(items.map((i) => i.kind), ["photos", "links"]);
});
