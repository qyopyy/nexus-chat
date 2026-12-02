import test from "node:test";
import assert from "node:assert/strict";
import { cleanDeviceName } from "./projectDevices.ts";

test("a device name is trimmed and rejected when it is empty or too long", () => {
  assert.equal(cleanDeviceName("  Phone   " ), "Phone");
  assert.equal(cleanDeviceName("   "), null);
  assert.equal(cleanDeviceName("x".repeat(41)), null);
});
