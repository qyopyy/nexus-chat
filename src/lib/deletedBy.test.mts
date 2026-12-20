import test from "node:test";
import assert from "node:assert/strict";
import { canSeeDeletedTombstone, keepDeletedAt, removedBy } from "./deletedBy.ts";

const base = { deleted_at: "2026-11-28T10:00:00Z", author_id: "a" };
test("staff deletions get a labelled bar", () => {
  assert.equal(removedBy({ ...base, deleted_by: "b", deleted_by_role: "founder" })?.text, "Removed by the founder");
  assert.equal(removedBy({ ...base, deleted_by: "b", deleted_by_role: "owner" })?.text, "Removed by the founder");
  assert.equal(removedBy({ ...base, deleted_by: "b", deleted_by_role: "admin" })?.text, "Removed by an admin");
  assert.equal(removedBy({ ...base, deleted_by: "b", deleted_by_role: "moderator" })?.text, "Removed by a moderator");
});
test("only admins and founders keep the deleted placeholder", () => {
  assert.equal(canSeeDeletedTombstone("admin"), true);
  assert.equal(canSeeDeletedTombstone("founder"), true);
  assert.equal(canSeeDeletedTombstone("owner"), true);
  assert.equal(canSeeDeletedTombstone("Founder"), true);
  assert.equal(canSeeDeletedTombstone("moderator"), false);
  assert.equal(canSeeDeletedTombstone("member"), false);
  assert.equal(canSeeDeletedTombstone(null), false);
});
test("a partial message update does not clear a deletion already on screen", () => {
  assert.equal(keepDeletedAt("2026-12-19T13:20:56Z", undefined), "2026-12-19T13:20:56Z");
  assert.equal(keepDeletedAt("2026-12-19T13:20:56Z", "2026-12-19T13:21:00Z"), "2026-12-19T13:21:00Z");
  assert.equal(keepDeletedAt("2026-12-19T13:20:56Z", null), null);
  assert.equal(keepDeletedAt(null, undefined), null);
});
test("own deletions, old deletions and live messages stay plain", () => {
  assert.equal(removedBy({ ...base, deleted_by: "a", deleted_by_role: "admin" }), null);
  assert.equal(removedBy({ ...base }), null);
  assert.equal(removedBy({ author_id: "a", deleted_by: "b", deleted_by_role: "admin" }), null);
  assert.equal(removedBy({ ...base, deleted_by: "b", deleted_by_role: "member" }), null);
});
import { canPurgeDeletedMessage } from "./deletedBy.ts";
test("only admin+ can purge tombstones, never live messages or higher ranks", () => {
  const t = { deleted: true, mine: false };
  assert.equal(canPurgeDeletedMessage({ ...t, myRole: "founder", authorRole: "admin" }), true);
  assert.equal(canPurgeDeletedMessage({ ...t, myRole: "admin", authorRole: "member" }), true);
  assert.equal(canPurgeDeletedMessage({ ...t, myRole: "admin", authorRole: "moderator" }), true);
  assert.equal(canPurgeDeletedMessage({ ...t, myRole: "admin", authorRole: "admin" }), false);
  assert.equal(canPurgeDeletedMessage({ ...t, myRole: "admin", authorRole: "founder" }), false);
  assert.equal(canPurgeDeletedMessage({ ...t, myRole: "moderator", authorRole: "member" }), false);
  assert.equal(canPurgeDeletedMessage({ ...t, myRole: "member", authorRole: "member" }), false);
  assert.equal(canPurgeDeletedMessage({ deleted: true, mine: true, myRole: "admin", authorRole: "admin" }), true);
  assert.equal(canPurgeDeletedMessage({ deleted: false, mine: false, myRole: "founder", authorRole: "member" }), false);
});
