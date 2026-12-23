import { test } from "node:test";
import assert from "node:assert/strict";
import { mentionsUser, notifyModeFor, silencedByMode } from "./notifyModes.ts";

test("chats with no explicit mode default to 'all' and never silence", () => {
  // The 1.62.0 per-chat modes must never mute a chat the user never touched:
  // an absent/partial map resolves to "all" for every conversation.
  assert.equal(notifyModeFor(undefined, "c1"), "all");
  assert.equal(notifyModeFor(null, "c1"), "all");
  assert.equal(notifyModeFor({}, "c1"), "all");
  assert.equal(notifyModeFor({ c2: "muted" }, "c1"), "all");
  assert.equal(silencedByMode(notifyModeFor(undefined, "c1"), "hello", "martin"), false);
  assert.equal(silencedByMode(notifyModeFor({}, "c1"), "@martin hi", "martin"), false);
});

test("explicit modes resolve and silence as labelled", () => {
  const map = { a: "muted" as const, b: "mentions" as const, c: "all" as const };
  assert.equal(notifyModeFor(map, "a"), "muted");
  assert.equal(notifyModeFor(map, "b"), "mentions");
  assert.equal(silencedByMode("muted", "anything", "martin"), true);
  assert.equal(silencedByMode("all", "anything", "martin"), false);
  // mentions mode: silent unless the message @-mentions me
  assert.equal(silencedByMode("mentions", "hello all", "martin"), true);
  assert.equal(silencedByMode("mentions", "@martin ping", "martin"), false);
});

test("mentionsUser needs a real word-boundary @mention", () => {
  assert.equal(mentionsUser("hey @Martin!", "martin"), true);
  assert.equal(mentionsUser("hey @martin2", "martin"), false);
  assert.equal(mentionsUser("no mention", "martin"), false);
  assert.equal(mentionsUser(null, "martin"), false);
  assert.equal(mentionsUser("@martin", null), false);
});
