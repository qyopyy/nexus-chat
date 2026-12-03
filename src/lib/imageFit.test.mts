import test from "node:test";
import assert from "node:assert/strict";
import { renderImageUrl } from "./imageFit.ts";

const SRC = "https://example.supabase.co/storage/v1/object/public/avatars/user/avatar-1.jpg";

test("public avatars ask for a small copy", () => {
  assert.equal(
    renderImageUrl(SRC, 80),
    "https://example.supabase.co/storage/v1/render/image/public/avatars/user/avatar-1.jpg?width=80&quality=72&resize=cover",
  );
});

test("gifs and outside links stay as they are", () => {
  assert.equal(renderImageUrl(SRC.replace(".jpg", ".gif"), 80), null);
  assert.equal(renderImageUrl("https://i.scdn.co/image/abc", 80), null);
  assert.equal(renderImageUrl("blob:http://localhost/x", 40), null);
});
