import { test } from "node:test";
import assert from "node:assert/strict";
import { bumpProfileArgs } from "./bumpRpc.ts";

test("bumpProfileArgs always names both parameters, so the RPC call is never ambiguous", () => {
  const bare = bumpProfileArgs("user-1");
  assert.deepEqual(Object.keys(bare).sort(), ["p_password", "p_user"]);
  assert.equal(bare.p_user, "user-1");
  assert.equal(bare.p_password, null);
});

test("bumpProfileArgs passes a real password through untouched", () => {
  assert.deepEqual(bumpProfileArgs("user-2", "hunter2"), { p_user: "user-2", p_password: "hunter2" });
  assert.deepEqual(bumpProfileArgs("user-2", "  spaced pass  "), { p_user: "user-2", p_password: "  spaced pass  " });
});

test("bumpProfileArgs treats an empty password as no password", () => {
  assert.equal(bumpProfileArgs("user-3", "").p_password, null);
  assert.equal(bumpProfileArgs("user-3", null).p_password, null);
  assert.equal(bumpProfileArgs("user-3", undefined).p_password, null);
});
