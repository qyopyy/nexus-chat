import assert from "node:assert/strict";
import test from "node:test";
import { absenceWeeks } from "./kretaWeek.ts";

test("absences in the same Monday week stay together and unjustified ones are counted", () => {
  const weeks = absenceWeeks([
    { date: "2026-12-01", subject: "Math", kind: "absence", minutes: 45, justified: "no" },
    { date: "2026-12-03", subject: "Art", kind: "late", minutes: 10, justified: "yes" },
    { date: "2026-11-20", subject: "PE", kind: "absence", minutes: 45, justified: "na" },
    { date: "not-a-date", subject: "X", kind: "absence", minutes: 1, justified: "no" },
  ]);
  assert.equal(weeks.length, 2);
  assert.equal(weeks[0]?.week, "2026-11-30");
  assert.equal(weeks[0]?.absences, 1);
  assert.equal(weeks[0]?.late, 1);
  assert.equal(weeks[0]?.unjustified, 1);
  assert.equal(weeks[0]?.minutes, 55);
});
