import assert from "node:assert/strict";
import test from "node:test";
import { proxyShouldSkip } from "./proxyMatch.ts";

test("proxy skips static assets, fonts, manifests, and the Tesla public key file", () => {
  assert.equal(proxyShouldSkip("/_next/static/chunk.js"), true);
  assert.equal(proxyShouldSkip("/_next/image"), true);
  assert.equal(proxyShouldSkip("/favicon.ico"), true);
  assert.equal(proxyShouldSkip("/manifest.webmanifest"), true);
  assert.equal(proxyShouldSkip("/icon-192.png"), true);
  assert.equal(proxyShouldSkip("/.well-known/appspecific/com.tesla.3p.public-key.pem"), true);
  assert.equal(proxyShouldSkip("/southpark/index.html"), true);
  assert.equal(proxyShouldSkip("/wump/app"), false);
  assert.equal(proxyShouldSkip("/api/version"), false);
  assert.equal(proxyShouldSkip("/"), false);
});
