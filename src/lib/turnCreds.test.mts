import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { TURN_TTL_SECONDS, parseTurnAnswer, turnExpiry, turnFresh, turnUsername, type EphemeralTurn } from "./turnCreds.ts";

const NOW = 1_800_000_000_000;

test("coturn username is the expiry timestamp, credential is HMAC-SHA1 of it", () => {
  // Reference implementation of coturn's use_auth_secret scheme, pinned
  // so the server route's WebCrypto mint can be checked against it.
  const expiry = turnExpiry(NOW);
  const username = turnUsername(expiry);
  assert.equal(username, String(Math.floor(NOW / 1000) + TURN_TTL_SECONDS));
  const credential = createHmac("sha1", "test-secret").update(username).digest("base64");
  assert.equal(credential.length, 28); // base64 of a 20-byte SHA-1 digest
  assert.notEqual(createHmac("sha1", "other-secret").update(username).digest("base64"), credential);
});

test("tagged usernames keep the expiry first", () => {
  assert.equal(turnUsername(1900000000, "martin"), "1900000000:martin");
});

test("parseTurnAnswer accepts a configured answer and reads expiry from the username", () => {
  const exp = Math.floor(NOW / 1000) + 3600;
  const turn = parseTurnAnswer(
    { configured: true, urls: ["turn:turn.example.com:3478"], username: String(exp), credential: "abc=", ttlSeconds: 3600 },
    NOW,
  );
  assert.ok(turn);
  assert.equal(turn.expiresAtMs, exp * 1000);
  assert.deepEqual(turn.urls, ["turn:turn.example.com:3478"]);
});

test("parseTurnAnswer rejects unconfigured, malformed and already-expired answers", () => {
  assert.equal(parseTurnAnswer({ configured: false }, NOW), null);
  assert.equal(parseTurnAnswer(null, NOW), null);
  assert.equal(parseTurnAnswer({ configured: true, urls: [], username: "1", credential: "x" }, NOW), null);
  const past = Math.floor(NOW / 1000) - 10;
  assert.equal(parseTurnAnswer({ configured: true, urls: ["turn:x"], username: String(past), credential: "x" }, NOW), null);
});

test("turnFresh keeps a five-minute safety margin", () => {
  const turn: EphemeralTurn = { urls: ["turn:x"], username: "1", credential: "c", expiresAtMs: NOW + 10 * 60_000 };
  assert.equal(turnFresh(turn, NOW), true);
  assert.equal(turnFresh({ ...turn, expiresAtMs: NOW + 4 * 60_000 }, NOW), false);
  assert.equal(turnFresh(null, NOW), false);
});
