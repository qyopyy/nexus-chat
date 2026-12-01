import assert from "node:assert/strict";
import test from "node:test";
import { sectionReport } from "./linkSections.ts";

test("sections count real buttons and a window that ends before it starts is bad", () => {
  const now = Date.parse("2026-12-01T12:00:00Z");
  const report = sectionReport([
    { label: "Live", url: "https://a.example", section: "Music", start: "2026-12-01T00:00:00Z", end: "2026-12-02T00:00:00Z" },
    { label: "Later", url: "https://b.example", section: "Music", start: "2026-12-03T00:00:00Z" },
    { label: "Bad", url: "https://c.example", start: "2026-12-05T00:00:00Z", end: "2026-12-04T00:00:00Z" },
  ], now);
  assert.equal(report.sections.find((row) => row.name === "Music")?.count, 2);
  assert.equal(report.sections.find((row) => row.name === "Ungrouped")?.count, 1);
  assert.deepEqual(report.windows.map((row) => row.state), ["live", "later", "bad"]);
});
