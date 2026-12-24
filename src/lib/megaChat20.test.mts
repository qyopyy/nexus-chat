import { test } from "node:test";
import assert from "node:assert/strict";
import { isValidRoleIcon, ROLE_ICON_CHOICES } from "./roleIconsCore.ts";
import { checklistProgress, CHECKLIST_ITEMS, type ChecklistSignals } from "./onboardingChecklistCore.ts";
import { ACHIEVEMENTS, earnedAchievements, type AchievementSignals } from "./achievementsCore.ts";

test("role icon validation accepts emoji and rejects junk", () => {
  for (const c of ROLE_ICON_CHOICES) assert.ok(isValidRoleIcon(c), c);
  assert.equal(isValidRoleIcon(""), false);
  assert.equal(isValidRoleIcon("<script>"), false);
  assert.equal(isValidRoleIcon("a b"), false);
  assert.equal(isValidRoleIcon(null), false);
  assert.equal(isValidRoleIcon("⭐".repeat(9)), false);
});

const NONE: ChecklistSignals = { hasAvatar: false, joinedServer: false, sentMessage: false, hasFriend: false, playedGame: false, postedGram: false };

test("checklist progress counts done items and completion", () => {
  assert.deepEqual(checklistProgress(NONE), { done: 0, total: CHECKLIST_ITEMS.length, complete: false });
  const all = Object.fromEntries(CHECKLIST_ITEMS.map((i) => [i.id, true])) as unknown as ChecklistSignals;
  const p = checklistProgress(all);
  assert.equal(p.done, p.total);
  assert.equal(p.complete, true);
  const half = { ...NONE, hasAvatar: true, sentMessage: true };
  assert.equal(checklistProgress(half).done, 2);
});

const BASE: AchievementSignals = { messages: 0, gameScores: 0, uploads: 0, streakDays: 0, firstCall: false, serversJoined: 0, friends: 0 };

test("achievements: nothing earned from empty signals", () => {
  assert.equal(earnedAchievements(BASE).length, 0);
});

test("achievements: thresholds earn the right badges", () => {
  const s: AchievementSignals = { messages: 100, gameScores: 1, uploads: 10, streakDays: 7, firstCall: true, serversJoined: 3, friends: 5 };
  const ids = earnedAchievements(s).map((a) => a.id);
  assert.deepEqual(ids, ACHIEVEMENTS.map((a) => a.id));
  const almost: AchievementSignals = { ...BASE, messages: 99 };
  assert.ok(!earnedAchievements(almost).some((a) => a.id === "chatterbox"));
  assert.ok(earnedAchievements(almost).some((a) => a.id === "first-steps"));
});

test("achievement progress clamps at the goal", () => {
  const chat = ACHIEVEMENTS.find((a) => a.id === "chatterbox")!;
  assert.deepEqual(chat.progress({ ...BASE, messages: 250 }), { now: 100, goal: 100 });
  assert.deepEqual(chat.progress({ ...BASE, messages: 40 }), { now: 40, goal: 100 });
});
