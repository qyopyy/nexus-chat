import assert from "node:assert/strict";
import test from "node:test";
import { upstreamRows, upstreamSummary, type UpstreamFlags } from "./upstreamHealth.ts";

const NONE: UpstreamFlags = { anthropic: false, giphy: false, cobalt: false, resend: false, turnStatic: true, turnSecret: false };
const ALL: UpstreamFlags = { anthropic: true, giphy: true, cobalt: true, resend: true, turnStatic: false, turnSecret: true };

test("every row explains its impact and, when missing, its exact fix", () => {
  for (const row of upstreamRows(NONE)) {
    assert.equal(row.ready, false, row.id);
    assert.ok(row.impact.length > 10, row.id);
    assert.ok(row.fix && row.fix.length > 10, row.id);
  }
});

test("ready rows carry no fix step", () => {
  for (const row of upstreamRows(ALL)) {
    assert.equal(row.ready, true, row.id);
    assert.equal(row.fix, null, row.id);
  }
});

test("the TURN row names the shipped static credential as the problem", () => {
  const turn = upstreamRows(NONE).find((r) => r.id === "turnSecret");
  assert.ok(turn);
  assert.match(turn.impact, /long-lived credential/);
  const safe = upstreamRows(ALL).find((r) => r.id === "turnSecret");
  assert.equal(safe?.ready, true);
});

test("summary counts ready rows and points at the first gap", () => {
  const s = upstreamSummary(upstreamRows({ ...ALL, anthropic: false }));
  assert.equal(s.total, 5);
  assert.equal(s.ready, 4);
  assert.equal(s.worst?.id, "anthropic");
  assert.equal(upstreamSummary(upstreamRows(ALL)).worst, null);
});
