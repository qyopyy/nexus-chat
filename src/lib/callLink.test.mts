import assert from "node:assert/strict";
import test from "node:test";
import { callLinkPhase } from "./callLink.ts";

const peer = (connection: string) => ({ connection });

test("idle call has no status", () => {
  assert.equal(callLinkPhase({ status: "idle", participants: {}, callPingMs: null }), null);
});

test("joining the call is connecting", () => {
  assert.equal(callLinkPhase({ status: "connecting", participants: {}, callPingMs: null }), "connecting");
});

test("alone in the call is waiting", () => {
  assert.equal(callLinkPhase({ status: "connected", participants: {}, callPingMs: null }), "waiting");
});

test("a peer that is still opening stays on connecting", () => {
  assert.equal(
    callLinkPhase({ status: "connected", participants: { a: peer("connecting") }, callPingMs: null }),
    "connecting",
  );
});

test("a live peer with a low ping is connected", () => {
  assert.equal(
    callLinkPhase({ status: "connected", participants: { a: peer("connected") }, callPingMs: 42 }),
    "connected",
  );
});

test("a live peer with a high ping warns, and the warning holds until it clearly drops", () => {
  assert.equal(
    callLinkPhase({ status: "connected", participants: { a: peer("connected") }, callPingMs: 240 }),
    "high-ping",
  );
  assert.equal(
    callLinkPhase({ status: "connected", participants: { a: peer("connected") }, callPingMs: 170 }, "high-ping"),
    "high-ping",
  );
  assert.equal(
    callLinkPhase({ status: "connected", participants: { a: peer("connected") }, callPingMs: 120 }, "high-ping"),
    "connected",
  );
});

test("hanging up or a dropped link is disconnecting", () => {
  assert.equal(callLinkPhase({ status: "disconnecting", participants: {}, callPingMs: 40 }), "disconnecting");
  assert.equal(
    callLinkPhase({ status: "connected", participants: { a: peer("failed") }, callPingMs: null }),
    "disconnecting",
  );
});
