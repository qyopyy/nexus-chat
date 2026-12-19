import test from "node:test";
import assert from "node:assert/strict";
import { mergeProfileRow, profileNeedsReload } from "./profileMerge.ts";
import type { Profile } from "./types.ts";

const founder = { id: "u1", username: "qyopy", display_name: "qyopy", site_role: "founder" } as Profile;

test("a partial profile update keeps the loaded site role", () => {
  const next = mergeProfileRow(founder, { id: "u1", display_name: "Martin" });
  assert.equal(next?.site_role, "founder");
  assert.equal(next?.display_name, "Martin");
  assert.equal(next?.username, "qyopy");
});

test("a full profile row can change the site role", () => {
  const next = mergeProfileRow(founder, { ...founder, site_role: "admin" });
  assert.equal(next?.site_role, "admin");
});

test("profiles without a role are loaded again", () => {
  assert.equal(profileNeedsReload(undefined), true);
  assert.equal(profileNeedsReload({ id: "u1", username: "qyopy" }), true);
  assert.equal(profileNeedsReload(founder), false);
});
