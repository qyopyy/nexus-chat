import test from "node:test";
import assert from "node:assert/strict";
import { newestHandset, pluginReport, ringPath } from "./phonePlugins.ts";

test("a missing plugin stays off", () => {
  const rows = pluginReport({ Haptics: true, Geolocation: false });
  assert.equal(rows.find((row) => row.name === "Haptics")?.on, true);
  assert.equal(rows.find((row) => row.name === "LocalNotifications")?.on, false);
  assert.deepEqual(ringPath(rows), { haptics: true, banner: false, location: false });
});

test("ring targets the phone seen most recently, including a native app stored as a computer", () => {
  const hit = newestHandset([
    { kind: "computer", platform: "web", last_seen: "2026-12-01T12:00:00Z" },
    { kind: "computer", platform: "ios", last_seen: "2026-12-01T12:05:00Z", label: "app" },
    { kind: "phone", platform: "ios", last_seen: "2026-12-01T11:00:00Z", label: "old" },
  ]);
  assert.equal(hit?.label, "app");
});
