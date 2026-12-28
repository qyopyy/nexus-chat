import assert from "node:assert/strict";
import test from "node:test";
import { checklistScore, daysUntil, launchChecklist, type LaunchFacts } from "./launchChecklist.ts";

const NOW = Date.parse("2026-12-28T00:00:00Z");

const FACTS: LaunchFacts = {
  appStore: { state: "Waiting for Review", checkedOn: "2026-12-26" },
  testflight: { publicLinkLive: true, buildLabel: "build 17" },
  quota: { restrictionOn: "2027-01-08" },
  upstreams: { anthropic: false, cobalt: false },
  turnEphemeral: false,
  now: NOW,
};

test("daysUntil counts whole days and tolerates bad dates", () => {
  assert.equal(daysUntil("2027-01-08", NOW), 11);
  assert.equal(daysUntil("2026-12-28", NOW), 0);
  assert.equal(daysUntil("junk", NOW), Number.POSITIVE_INFINITY);
});

test("checklist covers the six launch rows with honest statuses", () => {
  const items = launchChecklist(FACTS);
  assert.deepEqual(
    items.map((i) => i.id),
    ["app-store", "testflight", "quota", "anthropic-key", "cobalt", "turn"],
  );
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  assert.equal(byId["app-store"].status, "waiting");
  assert.equal(byId["testflight"].status, "done");
  assert.equal(byId["anthropic-key"].status, "action");
  assert.ok(byId["anthropic-key"].nextStep?.includes("ANTHROPIC_API_KEY"));
  assert.equal(byId["quota"].status, "waiting"); // 11 days out
  assert.match(byId["quota"].detail, /11 days left/);
});

test("quota turns urgent inside a week and after the date", () => {
  const soon = launchChecklist({ ...FACTS, quota: { restrictionOn: "2027-01-02" } });
  assert.equal(soon.find((i) => i.id === "quota")?.status, "action");
  const past = launchChecklist({ ...FACTS, quota: { restrictionOn: "2026-12-20" } });
  assert.match(past.find((i) => i.id === "quota")?.detail ?? "", /has passed/);
});

test("score counts done and action rows", () => {
  const score = checklistScore(launchChecklist(FACTS));
  assert.equal(score.total, 6);
  assert.equal(score.done, 1);
  assert.equal(score.actions, 2);
});
