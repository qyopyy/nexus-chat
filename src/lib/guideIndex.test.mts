import test from "node:test";
import assert from "node:assert/strict";
import { askGuide, placeForGuide } from "./guideIndex.ts";

test("where is my phone opens Locator and does not ring by itself", () => {
  const reply = askGuide("Where is my phone?");
  assert.equal(reply.kind, "answer");
  assert.equal(reply.actions[0]?.kind, "route");
  assert.equal(reply.actions.some((action) => action.kind === "ring"), true);
});

test("ring my phone is a command, and open music lands on the music tab", () => {
  const ring = askGuide("ring my phone");
  assert.equal(ring.kind, "do");
  assert.equal(ring.actions[0]?.kind, "ring");
  const music = askGuide("open music");
  assert.equal(music.kind, "do");
  assert.equal(music.actions[0]?.kind, "hub");
  if (music.actions[0]?.kind === "hub") {
    assert.equal(placeForGuide(music.actions[0])?.mobileTab, "music");
  }
});

test("phone check is findable", () => {
  const reply = askGuide("plugins are not ringing");
  assert.ok(reply.hits.some((entry) => entry.id === "phonecheck") || reply.text.toLowerCase().includes("phone"));
});
