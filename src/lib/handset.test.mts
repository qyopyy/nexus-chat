import assert from "node:assert/strict";
import test from "node:test";
import { detectPlatform, isPhoneDevice, looksLikePhone } from "./phoneDevice.ts";

test("phone detection stays quiet when a page is prerendered without window", () => {
  assert.equal(typeof window, "undefined");
  assert.equal(isPhoneDevice(), false);
  assert.equal(detectPlatform(), "web");
  assert.equal(looksLikePhone("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)"), true);
  assert.equal(looksLikePhone("Mozilla/5.0 (Macintosh)"), false);
});
