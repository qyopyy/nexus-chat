import { test } from "node:test";
import assert from "node:assert/strict";
import { DEMO_STEPS, FIRST_STEPS, demoTourState, parseVisited, ringDash, tourState } from "./firstSteps.ts";

const none = { hasAvatar: false, joinedServer: false, sentMessage: false, hasFriend: false };

test("a fresh account starts at step one with an empty ring", () => {
  const s = tourState(none);
  assert.equal(s.done, 0);
  assert.equal(s.total, 4);
  assert.equal(s.fraction, 0);
  assert.equal(s.complete, false);
  assert.equal(s.current?.id, "hasAvatar");
});

test("the current step is always the first unfinished one", () => {
  const s = tourState({ ...none, hasAvatar: true, sentMessage: true });
  assert.equal(s.done, 2);
  assert.equal(s.current?.id, "joinedServer");
  assert.equal(s.fraction, 0.5);
});

test("completing everything completes the tour", () => {
  const s = tourState({ hasAvatar: true, joinedServer: true, sentMessage: true, hasFriend: true });
  assert.equal(s.complete, true);
  assert.equal(s.current, null);
  assert.equal(s.fraction, 1);
});

test("every step carries a target the shell can open", () => {
  for (const step of FIRST_STEPS) assert.ok(["profile", "servers", "chats", "friends"].includes(step.target));
});

test("ring dash clamps to the circle", () => {
  const full = ringDash(1);
  assert.equal(full.offset, 0);
  const empty = ringDash(0);
  assert.ok(Math.abs(empty.offset - empty.circumference) < 1e-9);
  assert.equal(ringDash(2).offset, 0);
  assert.equal(ringDash(-1).offset, ringDash(0).offset);
});

test("demo tour tracks visits honestly and completes when all are seen", () => {
  const fresh = demoTourState([]);
  assert.equal(fresh.done, 0);
  assert.equal(fresh.current?.id, "chat");
  const mid = demoTourState(["chat", "report"]);
  assert.equal(mid.done, 2);
  assert.equal(mid.current?.id, "call");
  const full = demoTourState(DEMO_STEPS.map((s) => s.id));
  assert.equal(full.complete, true);
  assert.equal(full.current, null);
  // Unknown ids in storage are dropped, never counted.
  assert.deepEqual(parseVisited(["chat", "bogus", 42, null]), ["chat"]);
  assert.deepEqual(parseVisited("junk"), []);
});
