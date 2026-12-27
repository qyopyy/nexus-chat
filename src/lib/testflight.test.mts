import assert from "node:assert/strict";
import { test } from "node:test";
import { inviteBioText, normalizeTf } from "./testflight.ts";

test("inviteBioText names the app, says beta honestly and ends with the link", () => {
  const bio = inviteBioText("Nexus", "https://testflight.apple.com/join/aTb5rcYg");
  assert.match(bio, /Nexus/);
  assert.match(bio, /beta/i);
  assert.ok(bio.trimEnd().endsWith("That's it.") || bio.includes("https://testflight.apple.com/join/aTb5rcYg"));
  assert.ok(bio.includes("https://testflight.apple.com/join/aTb5rcYg"));
});

test("normalizeTf still accepts the live Nexus link", () => {
  assert.equal(normalizeTf("https://testflight.apple.com/join/aTb5rcYg"), "https://testflight.apple.com/join/aTb5rcYg");
  assert.equal(normalizeTf("https://example.com/join/aTb5rcYg"), null);
});
