import assert from "node:assert/strict";
import test from "node:test";
import {
  captureTemplate,
  filterEmojisByName,
  filterMembersByRole,
  isValidHexColor,
  missingRequiredAnswers,
  normaliseQuestions,
  parseQuestions,
  parseTemplateCode,
  parseTemplates,
  readableTextOn,
  roleCounts,
  slowmodeExempt,
  slowmodeRemaining,
  summariseInvites,
  templateCode,
  templatePlan,
} from "./megaServer.ts";

test("slowmodeExempt covers VIP and every staff rank, never regular members", () => {
  for (const role of ["vip", "moderator", "admin", "owner", "founder"]) {
    assert.equal(slowmodeExempt(role), true, role);
  }
  assert.equal(slowmodeExempt("member"), false);
  assert.equal(slowmodeExempt(null), false);
  assert.equal(slowmodeExempt(undefined), false);
  assert.equal(slowmodeExempt(""), false);
  assert.equal(slowmodeExempt("superuser"), false);
});

test("slowmodeRemaining counts down and floors at zero", () => {
  const t0 = 1_000_000;
  assert.equal(slowmodeRemaining(t0, 30, t0 + 10_000), 20);
  assert.equal(slowmodeRemaining(t0, 30, t0 + 30_000), 0);
  assert.equal(slowmodeRemaining(t0, 30, t0 + 99_000), 0);
  assert.equal(slowmodeRemaining(null, 30, t0), 0);
  assert.equal(slowmodeRemaining(t0, 0, t0), 0);
});

test("templates capture, code round-trip and plan skips existing channels", () => {
  const tpl = captureTemplate("  Music server ", [
    { name: "general", kind: "text", topic: "Say hi" },
    { name: "stage", kind: "voice" },
    { name: "  ", kind: "text" },
  ], 123);
  assert.equal(tpl.name, "Music server");
  assert.equal(tpl.channels.length, 2);
  const back = parseTemplateCode(templateCode(tpl), 456);
  assert.equal(back?.name, "Music server");
  assert.deepEqual(back?.channels.map((c) => c.name), ["general", "stage"]);
  assert.equal(parseTemplateCode("NXTPL1.not-base64!!", 1), null);
  assert.equal(parseTemplateCode("hello", 1), null);
  const plan = templatePlan(tpl, [{ name: "General", kind: "text" }]);
  assert.deepEqual(plan.map((c) => c.name), ["stage"]);
  assert.equal(parseTemplates('[{"id":"a","name":"x","channels":[]},{"id":2}]').length, 1);
});

test("summariseInvites totals uses, expiry and exhaustion", () => {
  const now = Date.parse("2026-12-21T12:00:00Z");
  const s = summariseInvites([
    { uses: 5, max_uses: 10, expires_at: "2026-12-21T20:00:00Z" },
    { uses: 10, max_uses: 10, expires_at: null },
    { uses: 2, max_uses: null, expires_at: "2027-01-01T00:00:00Z" },
  ], now);
  assert.deepEqual(s, { total: 3, totalUses: 17, expiringSoon: 1, exhausted: 1, topUses: 10 });
});

test("role colours validate and pick readable text", () => {
  assert.equal(isValidHexColor("#5865F2"), true);
  assert.equal(isValidHexColor("5865F2"), false);
  assert.equal(readableTextOn("#FEE75C"), "#000000");
  assert.equal(readableTextOn("#000000"), "#ffffff");
  assert.equal(readableTextOn("junk"), "#ffffff");
});

test("member role filter and counts", () => {
  const members = [
    { user_id: "1", role: "owner" },
    { user_id: "2", role: "admin" },
    { user_id: "3", role: "member" },
    { user_id: "4", role: "member" },
  ];
  assert.equal(filterMembersByRole(members, "member").length, 2);
  assert.equal(filterMembersByRole(members, "all").length, 4);
  assert.deepEqual(roleCounts(members), { all: 4, owner: 1, admin: 1, member: 2 });
});

test("join questions normalise, cap and validate answers", () => {
  const qs = normaliseQuestions([
    { id: "a", q: "  How did you find us? ", required: true },
    { id: "b", q: "   ", required: false },
    ...Array.from({ length: 8 }, (_, i) => ({ id: `q${i}`, q: `Q${i}`, required: false })),
  ]);
  assert.equal(qs.length, 5);
  assert.equal(qs[0].q, "How did you find us?");
  assert.deepEqual(missingRequiredAnswers(qs, {}), ["a"]);
  assert.deepEqual(missingRequiredAnswers(qs, { a: "Discord" }), []);
  assert.equal(parseQuestions('[{"id":"x","q":"Hi?","required":true}]').length, 1);
  assert.deepEqual(parseQuestions("nope"), []);
});

test("emoji name filter ignores colons and case", () => {
  const list = [{ name: "party_blob" }, { name: "catjam" }, { name: "PartyParrot" }];
  assert.deepEqual(filterEmojisByName(list, ":PARTY:").map((e) => e.name), ["party_blob", "PartyParrot"]);
  assert.equal(filterEmojisByName(list, "").length, 3);
});
