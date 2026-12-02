import test from "node:test";
import assert from "node:assert/strict";
import { normalizeAsk } from "./guideIndex.ts";

test("Hungarian and other short phrases become the English intents", () => {
  assert.equal(normalizeAsk("Szia"), "hi");
  assert.equal(normalizeAsk("Köszönöm"), "thanks");
  assert.equal(normalizeAsk("Segítség"), "help");
  assert.equal(normalizeAsk("Nyisd meg a zenét"), "open music");
  assert.equal(normalizeAsk("Csörgesd a telefonom"), "ring my phone");
  assert.equal(normalizeAsk("Hol van a telefonom?"), "where is my phone");
  assert.equal(normalizeAsk("Ouvre la musique"), "open music");
  assert.equal(normalizeAsk("Where is the map?"), "Where is the map?");
});
