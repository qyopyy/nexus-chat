import { test } from "node:test";
import assert from "node:assert/strict";
import {
  callIsActive,
  onVisibilityReturn,
  showPersistentCallBar,
  teardownOnViewSwitch,
  teardownOnVisibilityChange,
} from "./callPersistence.ts";

test("view switches and tab visibility never tear a call down", () => {
  assert.equal(teardownOnViewSwitch(), false);
  assert.equal(teardownOnVisibilityChange(true), false);
  assert.equal(teardownOnVisibilityChange(false), false);
});

test("returning to a hidden tab mid-call only resumes audio", () => {
  assert.equal(onVisibilityReturn(false, "connected"), "resume-audio");
  assert.equal(onVisibilityReturn(false, "connecting"), "resume-audio");
  assert.equal(onVisibilityReturn(true, "connected"), "none");
  assert.equal(onVisibilityReturn(false, "idle"), "none");
  assert.equal(callIsActive("connected"), true);
  assert.equal(callIsActive("idle"), false);
});

test("persistent call bar: shown away from the call's stage, hidden on it", () => {
  const base = { status: "connected", callConversationId: "c1" };
  assert.equal(showPersistentCallBar({ ...base, viewConversationId: "c1", hub: null }), false, "watching the call itself");
  assert.equal(showPersistentCallBar({ ...base, viewConversationId: "c2", hub: null }), true, "reading another chat");
  assert.equal(showPersistentCallBar({ ...base, viewConversationId: null, hub: "studio" }), true, "in Studio");
  assert.equal(showPersistentCallBar({ ...base, viewConversationId: null, hub: "apps" }), true, "in Apps");
  assert.equal(showPersistentCallBar({ ...base, viewConversationId: null, hub: null }), true, "home list");
  assert.equal(showPersistentCallBar({ status: "idle", callConversationId: null, viewConversationId: null, hub: "studio" }), false);
  assert.equal(showPersistentCallBar({ status: "connecting", callConversationId: "c1", viewConversationId: "c1", hub: "games" }), true);
});
