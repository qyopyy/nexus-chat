import assert from "node:assert/strict";
import test from "node:test";
import { assessTurnConfig, turnFactsFromEnv } from "./turnHealth.ts";

test("ephemeral-ready is the ok state with no steps", () => {
  const a = assessTurnConfig({ hasTurnUrl: true, hasStaticCredential: true, ephemeralReady: true });
  assert.equal(a.state, "ephemeral");
  assert.equal(a.tone, "ok");
  assert.deepEqual(a.steps, []);
});

test("static shipped credential warns and gives the full migration steps", () => {
  const a = assessTurnConfig({ hasTurnUrl: true, hasStaticCredential: true, ephemeralReady: false });
  assert.equal(a.state, "static");
  assert.equal(a.tone, "warn");
  assert.ok(a.steps.some((s) => s.includes("TURN_SECRET")));
  assert.ok(a.steps.some((s) => s.includes("NEXT_PUBLIC_TURN_CREDENTIAL")));
});

test("URL without credentials is a warning, no URL is info", () => {
  const bare = assessTurnConfig({ hasTurnUrl: true, hasStaticCredential: false, ephemeralReady: false });
  assert.equal(bare.tone, "warn");
  const none = assessTurnConfig({ hasTurnUrl: false, hasStaticCredential: false, ephemeralReady: false });
  assert.equal(none.state, "none");
  assert.equal(none.tone, "info");
});

test("facts come from presence only", () => {
  assert.deepEqual(turnFactsFromEnv({ NEXT_PUBLIC_TURN_URL: "turn:x", NEXT_PUBLIC_TURN_USERNAME: "u", NEXT_PUBLIC_TURN_CREDENTIAL: "c" }), {
    hasTurnUrl: true,
    hasStaticCredential: true,
    ephemeralReady: false,
  });
  assert.deepEqual(turnFactsFromEnv({}), { hasTurnUrl: false, hasStaticCredential: false, ephemeralReady: false });
  assert.equal(turnFactsFromEnv({ NEXT_PUBLIC_TURN_URL: "  " }).hasTurnUrl, false);
});
