import test from "node:test";
import assert from "node:assert/strict";
import { offered, readProviders } from "./authProviders.ts";

test("only what is on is offered", () => {
  const p = readProviders({ external: { apple: false, google: true, github: true, twitter: false, email: true }, passkeys_enabled: true });
  assert.ok(p);
  assert.equal(offered("google", p), true);
  assert.equal(offered("apple", p), false);
  assert.equal(offered("x", p), false);
  assert.equal(offered("custom:tiktok", p), false);
  assert.equal(offered("x", readProviders({ external: { twitter: true } })), true);
  assert.equal(p.passkeys, true);
});

test("no answer changes nothing", () => {
  assert.equal(readProviders(null), null);
  assert.equal(readProviders({ message: "no" }), null);
  assert.equal(offered("apple", null), true);
});
