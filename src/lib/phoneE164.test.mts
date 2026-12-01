import assert from "node:assert/strict";
import test from "node:test";
import { phoneE164 } from "./phoneE164.ts";

test("phone sign-in numbers need a country code", () => {
  assert.equal(phoneE164("+36 30 123 4567"), "+36301234567");
  assert.equal(phoneE164("06301234567"), null);
  assert.equal(phoneE164("+123"), null);
});
