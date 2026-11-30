import test from "node:test";
import assert from "node:assert/strict";
import { deviceLimits, phonePlatform, privacyFindings, scanProfileText, threatSummary } from "./phoneProtect.ts";

test("platform is honest about what a phone allows", () => {
  assert.equal(phonePlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"), "ios");
  assert.equal(phonePlatform("Mozilla/5.0 (Linux; Android 14)"), "android");
  assert.match(deviceLimits("ios").join(" "), /does not let Nexus scan other apps/);
  assert.match(deviceLimits("android").join(" "), /cannot list or scan apps/);
});

test("privacy settings and scam profiles", () => {
  const privacy = privacyFindings({ twoFactor: false, locationSharing: true, encryptedDms: false });
  assert.equal(threatSummary(privacy), "block");
  const scam = scanProfileText({
    username: "helpdesk92",
    displayName: "Nexus Support",
    bio: "Account locked. Send your seed phrase on Telegram. Act now.",
    createdAt: "2026-11-29T00:00:00Z",
    now: Date.parse("2026-11-30T12:00:00Z"),
  });
  assert.ok(scam.flags.filter((flag) => flag.level === "bad").length >= 3);
  const calm = scanProfileText({ username: "ada", displayName: "Ada", bio: "I make music." });
  assert.equal(calm.flags[0]?.level, "ok");
});
