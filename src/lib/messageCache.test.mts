import assert from "node:assert/strict";
import test from "node:test";
import { MAX_CACHED_CONVERSATIONS, cacheEvictions } from "./messageCache.ts";

const keys = (n: number) => Array.from({ length: n }, (_, i) => `conv-${i}`);

test("under the cap nothing is evicted", () => {
  assert.deepEqual(cacheEvictions(keys(3), null), []);
  assert.deepEqual(cacheEvictions(keys(MAX_CACHED_CONVERSATIONS), null), []);
});

test("oldest conversations evict first once over the cap", () => {
  assert.deepEqual(cacheEvictions(keys(MAX_CACHED_CONVERSATIONS + 2), null), ["conv-0", "conv-1"]);
});

test("the open conversation is never evicted, even past the cap", () => {
  const evict = cacheEvictions(keys(MAX_CACHED_CONVERSATIONS + 2), "conv-0");
  assert.ok(!evict.includes("conv-0"));
  assert.deepEqual(evict, ["conv-1", "conv-2"]);
});

test("a custom cap is honoured", () => {
  assert.deepEqual(cacheEvictions(keys(5), null, 2), ["conv-0", "conv-1", "conv-2"]);
});
