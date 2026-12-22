import { test } from "node:test";
import assert from "node:assert/strict";
import { BADGE_KIND_COLORS, badgeIconKind } from "./badgeIcons.ts";

test("catalog keys map to drawn icons", () => {
  assert.equal(badgeIconKind({ key: "founder" }), "founder");
  assert.equal(badgeIconKind({ key: "owner" }), "owner");
  assert.equal(badgeIconKind({ key: "moderator" }), "moderator");
  assert.equal(badgeIconKind({ key: "admin" }), "admin");
  assert.equal(badgeIconKind({ key: "verified" }), "verified");
  assert.equal(badgeIconKind({ key: "premium" }), "premium");
  assert.equal(badgeIconKind({ key: "vip" }), "premium");
  assert.equal(badgeIconKind({ key: "og" }), "og");
  assert.equal(badgeIconKind({ key: "early" }), "og");
  assert.equal(badgeIconKind({ key: "beta" }), "beta");
  assert.equal(badgeIconKind({ key: "producer" }), "producer");
  assert.equal(badgeIconKind({ key: "christmas_2026" }), "christmas");
});

test("role pseudo-badges resolve by their role key", () => {
  assert.equal(badgeIconKind({ key: "role-founder", name: "Founder", icon: "✦" }), "founder");
  assert.equal(badgeIconKind({ key: "role-owner", name: "Owner", icon: "👑" }), "owner");
  assert.equal(badgeIconKind({ key: "role-admin", name: "Admin", icon: "🛡️" }), "admin");
  assert.equal(badgeIconKind({ key: "role-moderator", name: "Moderator", icon: "🔨" }), "moderator");
  assert.equal(badgeIconKind({ key: "role-vip", name: "VIP", icon: "💎" }), "premium");
});

test("legacy emoji icons map when the key is unknown", () => {
  assert.equal(badgeIconKind({ key: "custom-1", icon: "👑" }), "owner");
  assert.equal(badgeIconKind({ key: null, icon: "🛡️" }), "admin");
  assert.equal(badgeIconKind({ icon: "🎄" }), "christmas");
  assert.equal(badgeIconKind({ icon: "🤖" }), "bot");
});

test("name keywords are the last fallback; unknown badges stay emoji", () => {
  assert.equal(badgeIconKind({ name: "Head Moderator" }), "moderator");
  assert.equal(badgeIconKind({ name: "Music Producer" }), "producer");
  assert.equal(badgeIconKind({ name: "Christmas 2026" }), "christmas");
  assert.equal(badgeIconKind({ key: "mystery", name: "Mystery Box", icon: "📦" }), "emoji");
  assert.equal(badgeIconKind({}), "emoji");
});

test("every drawn kind has a brand colour", () => {
  for (const kind of ["founder", "owner", "admin", "moderator", "verified", "premium", "bot", "og", "beta", "producer", "christmas", "artist", "developer", "partner", "supporter"] as const) {
    assert.match(BADGE_KIND_COLORS[kind], /^#[0-9a-f]{6}$/i, kind);
  }
});
