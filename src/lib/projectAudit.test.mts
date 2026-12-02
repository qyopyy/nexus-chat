import test from "node:test";
import assert from "node:assert/strict";
import { cleanAudit } from "./projectAuditCheck.ts";

test("an audit action has to be one of the known names", () => {
  assert.equal(cleanAudit({ action: "mute", detail: "until Friday" })?.action, "mute");
  assert.equal(cleanAudit({ action: "delete", detail: "" }), null);
});
