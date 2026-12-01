import assert from "node:assert/strict";
import test from "node:test";
import { tooManyTickets } from "./ticketRate.ts";

test("the sixth ticket in the window is refused, and an old one does not count", () => {
  const hits = new Map<string, number[]>();
  const now = 1_000_000;
  for (let i = 0; i < 5; i++) assert.equal(tooManyTickets(hits, "a", now + i), false);
  assert.equal(tooManyTickets(hits, "a", now + 6), true);
  assert.equal(tooManyTickets(hits, "a", now + 11 * 60_000), false);
});
