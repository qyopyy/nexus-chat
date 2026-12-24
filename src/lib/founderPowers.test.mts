import assert from "node:assert/strict";
import test from "node:test";
import {
  canUseFounderPowers,
  isMissingDisplayNameRpc,
  normalizeDisplayNameInput,
  normalizeUsernameInput,
  renameErrorMessage,
  suspensionSummary,
  userHasVerified,
  verifiedBadgeId,
  FOUNDER_RANK,
  VERIFIED_BADGE_KEY,
} from "./founderPowers.ts";
import type { Badge } from "./types.ts";

const badge = (id: string, key: string | null): Badge => ({
  id,
  key,
  name: key ?? id,
  icon: "⭐",
  color: "#000000",
  description: null,
  priority: 0,
});
const catalog: Record<string, Badge> = {
  b1: badge("b1", "verified"),
  b2: badge("b2", "artist"),
  b3: badge("b3", null),
};

test("founder gate is rank 5 and up", () => {
  assert.equal(FOUNDER_RANK, 5);
  assert.equal(canUseFounderPowers(5), true);
  assert.equal(canUseFounderPowers(6), true);
  assert.equal(canUseFounderPowers(4), false);
  assert.equal(canUseFounderPowers(0), false);
});

test("verified badge lookup follows the catalog key, not the name", () => {
  assert.equal(VERIFIED_BADGE_KEY, "verified");
  assert.equal(verifiedBadgeId(catalog), "b1");
  assert.equal(verifiedBadgeId({}), null);
  assert.equal(verifiedBadgeId({ b2: badge("b2", "artist") }), null);
});

test("userHasVerified needs the actual verified badge id", () => {
  assert.equal(userHasVerified(["b2", "b1"], catalog), true);
  assert.equal(userHasVerified(["b2"], catalog), false);
  assert.equal(userHasVerified([], catalog), false);
  assert.equal(userHasVerified(["b1"], {}), false);
});

test("username input is normalised the way the server does it", () => {
  assert.deepEqual(normalizeUsernameInput("  @NewName "), { ok: true, value: "newname" });
  assert.deepEqual(normalizeUsernameInput("@@qyopy_2"), { ok: true, value: "qyopy_2" });
  assert.deepEqual(normalizeUsernameInput("a.b_c9"), { ok: true, value: "a.b_c9" });
  // one- and two-letter usernames are allowed (check_username_rules is {1,24})
  assert.deepEqual(normalizeUsernameInput("a"), { ok: true, value: "a" });
  assert.deepEqual(normalizeUsernameInput("@Ab"), { ok: true, value: "ab" });
  assert.deepEqual(normalizeUsernameInput("x9"), { ok: true, value: "x9" });
});

test("username input rejects what check_username_rules rejects", () => {
  for (const bad of ["", "   ", "@", "a".repeat(25), "has space", "dash-name", "emoji😀x", ".dot", "dot.", "_under", "under_", "two..dots"]) {
    const r = normalizeUsernameInput(bad);
    assert.equal(r.ok, false, `expected rejection: ${JSON.stringify(bad)}`);
  }
});

test("display name input trims, collapses whitespace and caps at 40", () => {
  assert.deepEqual(normalizeDisplayNameInput("  Martin   Csattos "), { ok: true, value: "Martin Csattos" });
  assert.equal(normalizeDisplayNameInput("   ").ok, false);
  assert.equal(normalizeDisplayNameInput("x".repeat(41)).ok, false);
  assert.equal(normalizeDisplayNameInput("x".repeat(40)).ok, true);
});

test("rename errors map to honest wording", () => {
  assert.match(renameErrorMessage("That username is taken"), /taken/);
  assert.match(renameErrorMessage("That username is reserved"), /reserved/);
  assert.equal(renameErrorMessage("Usernames are 1–24 characters: letters, numbers, _ and ."), "Usernames are 1–24 characters: letters, numbers, _ and .");
  assert.match(renameErrorMessage("Cannot rename someone at or above your rank"), /ranked below you/);
  assert.match(renameErrorMessage("Admins only"), /ranked below you/);
  assert.match(renameErrorMessage("User not found"), /no longer exists/);
  assert.match(renameErrorMessage(""), /refused/);
  assert.match(renameErrorMessage(null), /refused/);
  assert.match(renameErrorMessage("some other db complaint"), /some other db complaint/);
});

test("missing display-name RPC is recognised as migration-pending", () => {
  assert.equal(
    isMissingDisplayNameRpc("Could not find the function public.admin_set_display_name(p_name, p_user) in the schema cache"),
    true,
  );
  assert.equal(isMissingDisplayNameRpc("function public.admin_set_display_name(uuid, text) does not exist"), true);
  assert.equal(isMissingDisplayNameRpc("Founder only"), false);
  assert.equal(isMissingDisplayNameRpc("Could not find the function public.admin_ban in the schema cache"), false);
  assert.equal(isMissingDisplayNameRpc(null), false);
});

test("suspension summary distinguishes permanent, timed and active", () => {
  const now = Date.parse("2026-12-24T12:00:00Z");
  assert.equal(suspensionSummary({ banned_until: null, ban_reason: null }, now), null);
  assert.equal(suspensionSummary({ banned_until: "2026-12-20T12:00:00Z", ban_reason: null }, now), null);
  assert.equal(suspensionSummary({ banned_until: "infinity", ban_reason: null }, now), "Permanent ban");
  assert.equal(suspensionSummary({ banned_until: "infinity", ban_reason: "spam" }, now), "Permanent ban — spam");
  const timed = suspensionSummary({ banned_until: "2026-12-25T12:00:00Z", ban_reason: null }, now);
  assert.ok(timed && timed.startsWith("Suspended until"));
});
