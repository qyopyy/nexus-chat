import assert from "node:assert/strict";
import test from "node:test";
import { decideCallAccess, missingDatabaseFunction, schemaNotReady, type RpcBool } from "./callAccess.ts";

const missing: RpcBool = {
  data: null,
  error: { code: "PGRST202", message: "Could not find the function public.pin_call_topic_allowed(p_topic) in the schema cache" },
};
const member: RpcBool = { data: true, error: null };
const outsider: RpcBool = { data: false, error: null };
const down: RpcBool = { data: null, error: { code: "PGRST301", message: "JWT expired" } };

test("a missing PIN function is not treated as a database outage", () => {
  assert.equal(missingDatabaseFunction(missing.error), true);
  assert.equal(missingDatabaseFunction({ code: "42883", message: "function does not exist" }), true);
  assert.equal(missingDatabaseFunction(down.error), false);
  assert.equal(missingDatabaseFunction(null), false);
});

test("an installed PIN check allows members and closes everyone else", () => {
  assert.equal(decideCallAccess(member, null), "allow");
  assert.equal(decideCallAccess(outsider, member), "closed");
});

test("without PIN rooms, the live membership check still decides", () => {
  assert.equal(decideCallAccess(missing, member), "allow");
  assert.equal(decideCallAccess(missing, outsider), "closed");
});

test("a missing column is not shown as a database failure", () => {
  assert.equal(schemaNotReady({ code: "42703", message: "column user_privacy.pin_calls_enabled does not exist" }), true);
  assert.equal(schemaNotReady({ code: "PGRST204", message: "Could not find the 'pin_calls_enabled' column of 'user_privacy' in the schema cache" }), true);
  assert.equal(schemaNotReady({ code: "PGRST301", message: "JWT expired" }), false);
});

test("a failed lookup asks the person to try again and does not open the call", () => {
  assert.equal(decideCallAccess(down, member), "retry");
  assert.equal(decideCallAccess(missing, down), "retry");
  assert.equal(decideCallAccess(missing, null), "retry");
});
