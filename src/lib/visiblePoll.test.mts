import assert from "node:assert/strict";
import test from "node:test";
import { coalesce, tabHidden } from "./visiblePoll.ts";
import { cdnCacheHeaders, privateNoStoreHeaders, publicCacheControl } from "./cdnCache.ts";

test("tabHidden reads visibilityState first", () => {
  assert.equal(tabHidden({ visibilityState: "hidden" }), true);
  assert.equal(tabHidden({ visibilityState: "visible", hidden: true }), false);
  assert.equal(tabHidden({ hidden: true }), true);
  assert.equal(tabHidden(null), false);
});

test("coalesce shares one in-flight promise", async () => {
  let runs = 0;
  const run = () =>
    new Promise<number>((resolve) => {
      runs += 1;
      setTimeout(() => resolve(runs), 20);
    });
  const [a, b] = await Promise.all([coalesce("k", run), coalesce("k", run)]);
  assert.equal(a, 1);
  assert.equal(b, 1);
  assert.equal(runs, 1);
  const c = await coalesce("k", run);
  assert.equal(c, 2);
});

test("public cache headers include s-maxage and stale-while-revalidate", () => {
  assert.equal(publicCacheControl(300, 600), "public, s-maxage=300, stale-while-revalidate=600");
  const headers = cdnCacheHeaders(60);
  assert.equal(headers["CDN-Cache-Control"], headers["Cache-Control"]);
  assert.match(headers["Vercel-CDN-Cache-Control"], /s-maxage=60/);
  assert.equal(privateNoStoreHeaders()["Cache-Control"], "private, no-store");
});
