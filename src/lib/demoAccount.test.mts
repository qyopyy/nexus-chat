import { test } from "node:test";
import assert from "node:assert/strict";
import { DEMO_EMAILS, isDemoEmail, normalizeEmail, staffSurfacesHidden } from "./demoAccount.ts";

test("demo email is recognised case- and space-insensitively", () => {
  assert.equal(isDemoEmail("test2@example.com"), true);
  assert.equal(isDemoEmail("  Test2@Example.COM "), true);
  assert.ok(DEMO_EMAILS.includes("test2@example.com"));
});

test("real accounts are not demo accounts", () => {
  assert.equal(isDemoEmail("owner@qyopy.hu"), false);
  assert.equal(isDemoEmail("test2@example.com.evil.test"), false);
  assert.equal(isDemoEmail(""), false);
  assert.equal(isDemoEmail(null), false);
  assert.equal(isDemoEmail(undefined), false);
  assert.equal(isDemoEmail(42), false);
});

test("staff surfaces hide only for the demo account", () => {
  assert.equal(staffSurfacesHidden("test2@example.com"), true);
  assert.equal(staffSurfacesHidden("someone@else.test"), false);
  assert.equal(staffSurfacesHidden(null), false);
});

test("normalizeEmail trims and lower-cases", () => {
  assert.equal(normalizeEmail("  A@B.C "), "a@b.c");
  assert.equal(normalizeEmail(null), "");
});
