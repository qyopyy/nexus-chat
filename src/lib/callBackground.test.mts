import { test } from "node:test";
import assert from "node:assert/strict";
import { callMediaSessionText, keepAliveWanted } from "./callBackground.ts";

test("keepAliveWanted runs only in a call with the setting on", () => {
  assert.equal(keepAliveWanted({ inCall: true, settingOn: true }), true);
  assert.equal(keepAliveWanted({ inCall: true, settingOn: false }), false);
  assert.equal(keepAliveWanted({ inCall: false, settingOn: true }), false);
  assert.equal(keepAliveWanted({ inCall: false, settingOn: false }), false);
});

test("callMediaSessionText names the partner when known", () => {
  assert.deepEqual(callMediaSessionText({ partner: "kicsiden" }), {
    title: "Call with kicsiden",
    artist: "Nexus Chat voice call",
  });
  assert.deepEqual(callMediaSessionText({ partner: "  kicsiden  " }), {
    title: "Call with kicsiden",
    artist: "Nexus Chat voice call",
  });
});

test("callMediaSessionText counts extra participants", () => {
  assert.deepEqual(callMediaSessionText({ partner: "kicsiden", others: 2 }), {
    title: "Call with kicsiden + 2 more",
    artist: "Nexus Chat voice call",
  });
  assert.deepEqual(callMediaSessionText({ partner: "kicsiden", others: 0 }), {
    title: "Call with kicsiden",
    artist: "Nexus Chat voice call",
  });
});

test("callMediaSessionText falls back to a generic call title", () => {
  assert.deepEqual(callMediaSessionText({}), { title: "Nexus Chat voice call", artist: "Nexus Chat" });
  assert.deepEqual(callMediaSessionText({ partner: "   " }), { title: "Nexus Chat voice call", artist: "Nexus Chat" });
  assert.deepEqual(callMediaSessionText({ partner: null, others: 3 }), {
    title: "Nexus Chat voice call",
    artist: "Nexus Chat",
  });
});
