import assert from "node:assert/strict";
import test from "node:test";
import { backupChecks, backupVerdict, onboardingProgress, onboardingSteps, releaseProgress, sizeText, storageSummary } from "./adminPower.ts";

test("storage summary totals, unlimited count and 80% watchlist", () => {
  const rows = [
    { id: "1", username: "a", usedBytes: 900, quotaBytes: 1000 },
    { id: "2", username: "b", usedBytes: 100, quotaBytes: null },
    { id: "3", username: "c", usedBytes: 5000, quotaBytes: 10000 },
  ];
  const s = storageSummary(rows);
  assert.equal(s.totalUsed, 6000);
  assert.equal(s.totalQuota, 11000);
  assert.equal(s.unlimitedUsers, 1);
  assert.deepEqual(s.overPct.map((o) => o.user.username), ["a"]);
  assert.equal(s.top[0].username, "c");
  assert.equal(sizeText(1536), "1.5 KB");
  assert.equal(sizeText(-1), "—");
});

test("backup checker flags a stale, checksum-less export", () => {
  const now = new Date(2026, 11, 22).getTime();
  const checks = backupChecks({ generatedAt: now - 30 * 86400_000, tables: 42, rows: 5000, hasChecksum: false, hasMediaManifest: true, sizeBytes: 2_000_000 }, now);
  assert.equal(checks.find((c) => c.id === "fresh")?.ok, false);
  assert.equal(checks.find((c) => c.id === "checksum")?.ok, false);
  assert.equal(checks.find((c) => c.id === "tables")?.ok, true);
  const verdict = backupVerdict(checks);
  assert.equal(verdict.ok, 5);
  const none = backupChecks({ generatedAt: null, tables: 0, rows: 0, hasChecksum: false, hasMediaManifest: false, sizeBytes: 0 }, now);
  assert.equal(backupVerdict(none).label, "Backup at risk ⚠️");
});

test("release progress counts the fixed item list", () => {
  const p = releaseProgress({ merged: true, health: true });
  assert.equal(p.done, 2);
  assert.equal(p.total, 8);
});

test("onboarding steps map facts, friend count is numeric", () => {
  const steps = onboardingSteps({ hasAvatar: true, hasDisplayName: false, friendCount: 2, sentMessage: false, joinedSpace: false, postedStory: false, playedGame: true, notificationsOn: false });
  assert.equal(steps.length, 8);
  assert.equal(steps.find((s) => s.id === "friendCount")?.done, true);
  assert.equal(steps.find((s) => s.id === "hasDisplayName")?.done, false);
  assert.equal(onboardingProgress(steps), 38);
});
