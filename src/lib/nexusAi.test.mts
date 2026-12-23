import { test } from "node:test";
import assert from "node:assert/strict";
import { AI_STARTER_CHIPS, answerAi, parseAiIntent, whatsNewSummary } from "./nexusAi.ts";
import { NEXUS_RELEASE } from "./releaseNotes.ts";

test("intent: what's new", () => {
  assert.equal(parseAiIntent("What's new?").type, "whatsNew");
  assert.equal(parseAiIntent("what is the latest version").type, "whatsNew");
  const r = answerAi("What's new?");
  assert.equal(r.kind, "answer");
  assert.ok(r.text.includes(NEXUS_RELEASE.version));
  assert.ok(whatsNewSummary().includes(NEXUS_RELEASE.version));
});

test("intent: search messages extracts the query", () => {
  assert.deepEqual(parseAiIntent("search messages for release date"), { type: "searchMessages", query: "release date" });
  assert.deepEqual(parseAiIntent("find messages about the tour"), { type: "searchMessages", query: "about the tour" });
  const r = answerAi("search messages for release date");
  assert.equal(r.kind, "command");
  assert.equal(r.actions[0].type, "searchMessages");
});

test("intent: create a poll + focus timer are commands with actions", () => {
  assert.equal(parseAiIntent("create a poll").type, "createPoll");
  assert.equal(parseAiIntent("make a poll for friday").type, "createPoll");
  assert.equal(answerAi("create a poll").actions[0].type, "createPoll");
  assert.equal(parseAiIntent("start focus timer").type, "focusTimer");
  const f = answerAi("start the focus timer");
  assert.equal(f.actions[0].type, "appsTool");
  if (f.actions[0].type === "appsTool") assert.equal(f.actions[0].tool, "focus");
});

test("questions fall through to the guide brain with deep-link actions", () => {
  const r = answerAi("where is nexus drive?");
  assert.ok(r.text.length > 0);
  assert.ok(r.actions.length > 0, "expected at least one action");
  const open = answerAi("open games");
  assert.ok(open.actions.length > 0);
  assert.ok(AI_STARTER_CHIPS.length >= 4);
});

test("gibberish still answers politely with chips", () => {
  const r = answerAi("zxqw blorp fnord");
  assert.ok(typeof r.text === "string" && r.text.length > 0);
  assert.ok(Array.isArray(r.chips));
});

test("intent: curly apostrophes from phone keyboards still parse (regression)", () => {
  assert.equal(parseAiIntent("What’s new?").type, "whatsNew");
  assert.equal(parseAiIntent("what’s the latest version").type, "whatsNew");
});

test("intent: bare search has no query; explicit 'messages' beats the app guard (regression)", () => {
  assert.equal(parseAiIntent("search messages for").type, "question");
  assert.equal(parseAiIntent("search for").type, "question");
  assert.equal(parseAiIntent("search").type, "question");
  const bare = answerAi("search messages for");
  assert.ok(bare.text.includes("search your messages for"), bare.text);
  assert.equal(bare.actions.length, 0);
  // "search games" still falls through to the guide (open Games)…
  assert.equal(parseAiIntent("search games").type, "question");
  // …but explicitly searching MESSAGES for games is a message search.
  assert.deepEqual(parseAiIntent("search messages for games"), { type: "searchMessages", query: "games" });
  // Trailing punctuation is not part of the query.
  assert.deepEqual(parseAiIntent("search messages for release date?"), { type: "searchMessages", query: "release date" });
});

test("guide chips are deduped (regression)", () => {
  // Any guide reply must never hand the UI two identical chip labels.
  for (const q of ["where is my phone?", "open music", "hi", "zxqw blorp fnord"]) {
    const r = answerAi(q);
    assert.equal(new Set(r.chips).size, r.chips.length, `${q}: ${r.chips.join(", ")}`);
  }
});

test("intent: submissions, issues and bots (1.58.0)", () => {
  assert.equal(parseAiIntent("report a bug").type, "reportBug");
  assert.equal(parseAiIntent("I want to report an issue with calls").type, "reportBug");
  assert.equal(parseAiIntent("send an update").type, "sendUpdate");
  assert.equal(parseAiIntent("suggest a feature").type, "sendUpdate");
  assert.equal(parseAiIntent("check issues").type, "checkIssues");
  assert.equal(parseAiIntent("is nexus down?").type, "checkIssues");
  assert.equal(parseAiIntent("build a bot").type, "openBots");
  assert.equal(parseAiIntent("open the bot builder").type, "openBots");
  const bug = answerAi("report a bug");
  assert.equal(bug.actions[0].type, "panel");
  const bots = answerAi("build a bot");
  assert.equal(bots.actions[0].type, "panel");
  const issues = answerAi("check issues");
  assert.equal(issues.actions[0].type, "checkIssues");
});
