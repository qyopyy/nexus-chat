import assert from "node:assert/strict";
import test from "node:test";
import { TESTFLIGHT_PUBLIC_URL, launchCardDismissed, launchCardFor } from "./launchCard.ts";

test("the launch card belongs to the Nexus app only", () => {
  const card = launchCardFor({ app: "Nexus", version: "1.110.0" });
  assert.ok(card);
  assert.equal(card.href, TESTFLIGHT_PUBLIC_URL);
  assert.match(card.body, /in review with Apple/);
  assert.equal(launchCardFor({ app: "Acetate", version: "1.110.0" }), null);
});

test("dismissal is keyed to the card id", () => {
  const card = launchCardFor({ app: "Nexus", version: "1.110.0" });
  assert.equal(launchCardDismissed(null, card), false);
  assert.equal(launchCardDismissed(card?.id, card), true);
  assert.equal(launchCardDismissed("ios-launch-1.109.0", card), false);
  assert.equal(launchCardDismissed(null, null), true);
});
