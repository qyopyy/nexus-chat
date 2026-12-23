import assert from "node:assert/strict";
import test from "node:test";
import { finaleState, hoursToFinale, seasonSummary } from "./adventFinale.ts";
import { tagCueSheet, tagPlacements, DEFAULT_TAG_PLAN } from "./beatTag.ts";
import { filterByFolder, toggleInFolder, type ChatFolder } from "./chatFolders.ts";
import { cleanupPlan, fmtBytes, overLimitUsers } from "./quotaCleanup.ts";
import { makeFlakes, stepFlakes } from "./snowGlobe.ts";
import { cardLines, wrapText } from "./thankYou.ts";
import { buildDigest, digestToText, type SummaryMessage } from "./threadSummary.ts";

// ── advent finale ───────────────────────────────────────────────────────────
test("finale is live on Dec 24–25 local time only", () => {
  assert.equal(finaleState(new Date(2026, 11, 23, 23, 0)), "before");
  assert.equal(finaleState(new Date(2026, 11, 24, 0, 30)), "live");
  assert.equal(finaleState(new Date(2026, 11, 25, 23, 59)), "live");
  assert.equal(finaleState(new Date(2026, 11, 26, 0, 1)), "after");
  assert.ok(hoursToFinale(new Date(2026, 11, 23, 12, 0)) === 12);
});

test("seasonSummary counts doors, premium and finale doors", () => {
  const s = seasonSummary(
    [
      { day: 24, premiumDays: 7 },
      { day: 25, premiumDays: 7 },
      { day: 1, premiumDays: 0 },
    ],
    12,
  );
  assert.equal(s.doorsOpened, 3);
  assert.equal(s.premiumDays, 14);
  assert.equal(s.finaleDoorsOpened, 2);
  assert.equal(s.complete, false);
});

// ── beat tag placements ─────────────────────────────────────────────────────
test("tagPlacements spaces tags and respects the outro guard", () => {
  const at = tagPlacements(95, 3, { ...DEFAULT_TAG_PLAN, firstAt: 2, every: 30, outroGuard: 4 });
  assert.deepEqual(at, [2, 32, 62]);
  assert.deepEqual(tagPlacements(5, 3, DEFAULT_TAG_PLAN), []);
  assert.ok(tagCueSheet("Beat", 95, 3, DEFAULT_TAG_PLAN).includes("3 placements"));
});

// ── chat folders (pure parts) ───────────────────────────────────────────────
test("filterByFolder + toggleInFolder", () => {
  const folder: ChatFolder = { id: "f1", name: "Work", emoji: "💼", position: 0, conversationIds: ["a", "c"] };
  const chats = [{ id: "a" }, { id: "b" }, { id: "c" }];
  assert.deepEqual(filterByFolder(chats, folder).map((c) => c.id), ["a", "c"]);
  assert.equal(filterByFolder(chats, null).length, 3);
  assert.deepEqual(toggleInFolder(folder, "a").conversationIds, ["c"]);
  assert.deepEqual(toggleInFolder(folder, "b").conversationIds, ["a", "c", "b"]);
});

// ── quota cleanup ───────────────────────────────────────────────────────────
test("fmtBytes + overLimitUsers + cleanupPlan ranking", () => {
  assert.equal(fmtBytes(1536), "1.5 KB");
  assert.equal(fmtBytes(5 * 1024 ** 3), "5 GB");
  const users = [
    { user_id: "u1", username: "big", bytes: 300, files: 3, limit_bytes: 100 },
    { user_id: "u2", username: "ok", bytes: 50, files: 1, limit_bytes: 100 },
  ];
  assert.deepEqual(overLimitUsers(users).map((u) => u.user_id), ["u1"]);
  const plan = cleanupPlan({ totalBytes: 1000, orphans: { total_objects: 4, total_bytes: 500 }, users, byKind: [], defaultBytes: 100 });
  assert.equal(plan[0].id, "orphans");
  assert.ok(plan.some((s) => s.id === "over-u1"));
});

// ── snow globe ──────────────────────────────────────────────────────────────
test("flakes settle at the bottom and stay in bounds", () => {
  let flakes = makeFlakes(20, 300, 400);
  for (let i = 0; i < 600; i++) flakes = stepFlakes(flakes, 300, 400, 0, i * 16);
  for (const f of flakes) {
    assert.ok(f.y <= 400 - f.r + 0.001);
    assert.ok(f.x >= -4.5 && f.x <= 304.5);
  }
});

// ── thank-you cards ─────────────────────────────────────────────────────────
test("cardLines + wrapText", () => {
  const lines = cardLines({ designId: "frost", to: "Anna", from: "Martin", message: "Thanks a lot!", giftLine: "🎁 Day 24" });
  assert.equal(lines.title, "Thank you, Anna!");
  assert.ok(lines.body.includes("🎁 Day 24"));
  assert.deepEqual(wrapText("one two three four", 7), ["one two", "three", "four"]);
});

// ── thread summary ──────────────────────────────────────────────────────────
test("buildDigest extracts participants, links, questions and decisions", () => {
  const msgs: SummaryMessage[] = [
    { id: "1", author_id: "a", content: "Here is the plan https://example.com/spec for the release", created_at: "2026-12-20T10:00:00Z" },
    { id: "2", author_id: "b", content: "We decided to go with Friday for the drop, confirmed with the label and the distributor in writing", created_at: "2026-12-20T10:05:00Z", reactions: 3 },
    { id: "3", author_id: "a", content: "Who is bringing the hard drive?", created_at: "2026-12-20T10:06:00Z" },
    { id: "4", author_id: "a", content: "ok", created_at: "2026-12-20T10:07:00Z" },
  ];
  const d = buildDigest(msgs);
  assert.equal(d.messageCount, 4);
  assert.equal(d.participants[0].userId, "a");
  assert.deepEqual(d.links, ["https://example.com/spec"]);
  assert.equal(d.openQuestions.length, 1);
  assert.equal(d.decisions.length, 1);
  assert.equal(d.topReacted[0].id, "2");
  const text = digestToText(d, "Chat", (id) => (id === "a" ? "Anna" : "Ben"));
  assert.ok(text.includes("Thread summary"));
  assert.ok(text.includes("Anna"));
});
