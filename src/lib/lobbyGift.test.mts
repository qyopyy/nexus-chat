import assert from "node:assert/strict";
import test from "node:test";
import { giftTimeLabel, nextLobbyGiftState, parseLobbyGiftState } from "./lobbyGift.ts";

test("gift starts unopened, opens once, and dismissal is final", () => {
  assert.equal(nextLobbyGiftState("unopened", "open"), "opened");
  assert.equal(nextLobbyGiftState("opened", "open"), "opened");
  assert.equal(nextLobbyGiftState("dismissed", "open"), "dismissed");
  assert.equal(nextLobbyGiftState("unopened", "dismiss"), "dismissed");
  assert.equal(nextLobbyGiftState("opened", "dismiss"), "dismissed");
  assert.equal(nextLobbyGiftState("dismissed", "dismiss"), "dismissed");
});

test("stored state parses defensively — junk means unopened", () => {
  assert.equal(parseLobbyGiftState(null), "unopened");
  assert.equal(parseLobbyGiftState(undefined), "unopened");
  assert.equal(parseLobbyGiftState(""), "unopened");
  assert.equal(parseLobbyGiftState("wrapped"), "unopened");
  assert.equal(parseLobbyGiftState("opened"), "opened");
  assert.equal(parseLobbyGiftState("dismissed"), "dismissed");
});

test("player time labels are mm:ss and never NaN", () => {
  assert.equal(giftTimeLabel(0), "0:00");
  assert.equal(giftTimeLabel(65), "1:05");
  assert.equal(giftTimeLabel(197.9), "3:17");
  assert.equal(giftTimeLabel(Number.NaN), "0:00");
  assert.equal(giftTimeLabel(-4), "0:00");
});
