import test from "node:test";
import assert from "node:assert/strict";
import { projectExport } from "./projectExport.ts";

test("the export is versioned JSON", () => {
  const parsed = JSON.parse(projectExport({ device: "Phone", steps: ["name"], accent: "teal" }));
  assert.equal(parsed.version, "1.19.0");
  assert.equal(parsed.device, "Phone");
});
