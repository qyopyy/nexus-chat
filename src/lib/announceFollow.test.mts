import { test } from "node:test";
import assert from "node:assert/strict";

/**
 * Regression test for the 1.72.1 hotfix (React error #185): FollowingCard
 * passes loadFollows straight to useSyncExternalStore as its snapshot
 * getter. React compares snapshots with Object.is, so loadFollows MUST
 * return the identical array reference until the follow list changes —
 * the original implementation parsed localStorage fresh per call, which
 * looped renders into "maximum update depth exceeded" on the Home
 * sidebar for every user, followed channels or not.
 */

const backing = new Map<string, string>();
const localStorageStub = {
  getItem: (k: string) => (backing.has(k) ? backing.get(k)! : null),
  setItem: (k: string, v: string) => void backing.set(k, String(v)),
  removeItem: (k: string) => void backing.delete(k),
  clear: () => backing.clear(),
};

Object.defineProperty(globalThis, "window", {
  value: { addEventListener: () => {}, removeEventListener: () => {} },
  configurable: true,
});
(globalThis as { localStorage?: unknown }).localStorage = localStorageStub;

const { loadFollows, setFollowing, isFollowing, EMPTY_FOLLOWS } = await import("./announceFollow.ts");

test("loadFollows honours the useSyncExternalStore snapshot contract", () => {
  // Empty state: the empty snapshot is the shared constant, every time.
  const a = loadFollows();
  const b = loadFollows();
  assert.equal(a, b, "consecutive reads must return the identical reference");
  assert.equal(a, EMPTY_FOLLOWS);
  assert.deepEqual(a, []);

  // Following a channel swaps in a new reference with the new contents,
  // and persists through the storage backing.
  setFollowing("conv-1", true);
  const c = loadFollows();
  assert.notEqual(c, a, "a real change must produce a new reference");
  assert.deepEqual(c, ["conv-1"]);
  assert.deepEqual(JSON.parse(backing.get("nexus.announceFollow.v1")!), ["conv-1"]);
  assert.equal(loadFollows(), c, "unchanged data keeps the same reference");
  assert.equal(isFollowing("conv-1"), true);

  // A redundant setFollowing (no change) must not churn the reference.
  setFollowing("conv-1", true);
  assert.equal(loadFollows(), c);

  // Unfollowing swaps the reference again; contents back to empty.
  setFollowing("conv-1", false);
  const d = loadFollows();
  assert.notEqual(d, c);
  assert.deepEqual(d, []);
  assert.equal(loadFollows(), d);
  assert.equal(isFollowing("conv-1"), false);
});
