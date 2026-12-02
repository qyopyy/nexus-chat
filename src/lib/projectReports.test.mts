import test from "node:test";
import assert from "node:assert/strict";
import { cleanReport } from "./projectReportsCheck.ts";

test("a report requires https and a reason", () => {
  assert.equal(cleanReport({ url: "https://example.com", reason: "Asks for a password" })?.url, "https://example.com");
  assert.equal(cleanReport({ url: "http://example.com", reason: "Asks for a password" }), null);
});
