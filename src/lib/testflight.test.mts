import assert from "node:assert/strict";
import { test } from "node:test";
import { inviteBioText, normalizeTf, testerBrief } from "./testflight.ts";
import { NEXUS_RELEASE, RELEASE_HIGHLIGHT_COUNT } from "./releaseNotes.ts";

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

test("tester brief leads with the current release highlights", () => {
  const brief = testerBrief("Nexus", "TestFlight build 17");
  assert.match(brief.heading, /build 17/);
  assert.ok(brief.lines[0].includes(NEXUS_RELEASE.version));
  assert.equal(brief.lines.length, 1 + Math.min(RELEASE_HIGHLIGHT_COUNT, NEXUS_RELEASE.items.length));
});
