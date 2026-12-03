import test from "node:test";
import assert from "node:assert/strict";
import { CONTENT_CACHE_SEC, contentCacheControl, supabasePublic } from "./contentCache.ts";
import { profilePhotoUrl } from "./imageFit.ts";

test("public content is cached for two hours", () => {
  assert.equal(CONTENT_CACHE_SEC, 7200);
  assert.match(contentCacheControl, /s-maxage=7200/);
  const init = supabasePublic({ apikey: "x" }, "{}");
  assert.equal(init.method, "POST");
  assert.equal(init.next?.revalidate, 7200);
});

test("a missing or resized profile address is not painted as a blank photo", () => {
  assert.equal(profilePhotoUrl(null), null);
  assert.equal(profilePhotoUrl("  "), null);
  assert.equal(profilePhotoUrl("https://x.supabase.co/storage/v1/render/image/public/avatars/a.jpg"), null);
  assert.equal(profilePhotoUrl("https://x.supabase.co/storage/v1/object/public/avatars/a.jpg"), "https://x.supabase.co/storage/v1/object/public/avatars/a.jpg");
});
