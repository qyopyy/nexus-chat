import { test } from "node:test";
import assert from "node:assert/strict";
import { NO_STRING_LIST, selectMyBadgeIds, type AppState } from "../store/app.ts";

/**
 * Regression test for the React error #185 crash (hotfix 1.57.1).
 *
 * Zustand v5 binds hooks through React's useSyncExternalStore, whose
 * snapshot comparison is Object.is. A selector that fabricates a fresh
 * [] on every call — e.g. `s.userBadges[id] ?? []` for a user who has no
 * badges yet — returns a "changed" snapshot on every check, so React
 * re-renders forever and throws #185 ("Maximum update depth exceeded").
 * Brand-new accounts hit exactly that in Settings → My Account, because
 * the badge loader only creates a userBadges entry for users who own at
 * least one badge (see src/lib/admin.ts).
 *
 * The contract that prevents it: for unchanged state, a selector must
 * return the identical reference on every call.
 */
const stateWith = (userId: string | null, userBadges: Record<string, string[]>): AppState =>
  ({ userId, userBadges }) as unknown as AppState;

test("selectMyBadgeIds is identity-stable for a user with no badges", () => {
  const s = stateWith("brand-new-user", {});
  const first = selectMyBadgeIds(s);
  const second = selectMyBadgeIds(s);
  assert.equal(first, second, "two snapshot reads must return the same reference");
  assert.equal(first, NO_STRING_LIST, "missing entry must fall back to the shared constant, not a fresh []");
  assert.deepEqual([...first], []);
});

test("selectMyBadgeIds is identity-stable when signed out", () => {
  const s = stateWith(null, {});
  assert.equal(selectMyBadgeIds(s), NO_STRING_LIST);
  assert.equal(selectMyBadgeIds(s), selectMyBadgeIds(s));
});

test("selectMyBadgeIds returns the stored array itself for a user with badges", () => {
  const mine = ["founder", "og"];
  const s = stateWith("u1", { u1: mine, u2: ["beta"] });
  assert.equal(selectMyBadgeIds(s), mine);
  assert.equal(selectMyBadgeIds(s), selectMyBadgeIds(s));
  assert.deepEqual([...selectMyBadgeIds(s)], ["founder", "og"]);
});

test("selectMyBadgeIds stays stable across unrelated state changes", () => {
  // Simulates presence/profile updates landing in the store while the
  // userBadges map is untouched: the snapshot React compares must not move.
  const before = stateWith("new-user", {});
  const after = stateWith("new-user", {});
  assert.equal(selectMyBadgeIds(before), selectMyBadgeIds(after));
});
