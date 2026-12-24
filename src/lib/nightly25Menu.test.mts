import assert from "node:assert/strict";
import test from "node:test";
import {
  parseDock, toggleDock, APPS_DOCK_CAP,
  readableFontFamily, spacingValues,
  makeSettingsBackup, serializeSettingsBackup, parseSettingsBackup, BACKUP_KEYS,
} from "./nightly25Menu.ts";

test("apps dock: parse filters unknown ids, toggle respects the cap", () => {
  assert.deepEqual(parseDock(JSON.stringify(["drive", "bogus", "drive", "games"]), ["drive", "games"]), ["drive", "games"]);
  assert.deepEqual(parseDock("junk", ["drive"]), []);
  let dock: string[] = [];
  for (let i = 0; i < APPS_DOCK_CAP; i++) dock = toggleDock(dock, `app${i}`).dock;
  assert.equal(dock.length, APPS_DOCK_CAP);
  const full = toggleDock(dock, "one-more");
  assert.equal(full.full, true);
  assert.equal(full.dock.length, APPS_DOCK_CAP);
  const removed = toggleDock(dock, "app0");
  assert.equal(removed.added, false);
  assert.equal(removed.dock.length, APPS_DOCK_CAP - 1);
});

test("readable font pack: family and spacing values", () => {
  assert.equal(readableFontFamily("default"), null);
  assert.ok(readableFontFamily("readable")!.includes("Atkinson Hyperlegible"));
  assert.deepEqual(spacingValues("normal"), { letter: "normal", word: "normal" });
  assert.equal(spacingValues("wider").letter, "0.06em");
});

test("settings backup: round-trip keeps only allowlisted, well-typed prefs", () => {
  const text = serializeSettingsBackup({ reduceMotion: true, saturation: 80, colorBlind: "redgreen", hackerKey: "x", devMode: true });
  const parsed = JSON.parse(text) as { prefs: Record<string, unknown> };
  assert.equal(parsed.prefs.reduceMotion, true);
  assert.equal(parsed.prefs.saturation, 80);
  assert.ok(!("hackerKey" in parsed.prefs));
  assert.ok(!("devMode" in parsed.prefs)); // devMode is not part of the backup allowlist
  const back = parseSettingsBackup(text);
  assert.equal(back.ok, true);
  if (back.ok) assert.equal(back.prefs.colorBlind, "redgreen");
  for (const k of Object.keys(makeSettingsBackup({}).prefs)) assert.ok((BACKUP_KEYS as readonly string[]).includes(k));
});

test("settings backup: bad files are rejected with a human error", () => {
  assert.equal(parseSettingsBackup("not json").ok, false);
  assert.equal(parseSettingsBackup("{}").ok, false);
  assert.equal(parseSettingsBackup(JSON.stringify({ kind: "nexus-settings-backup", version: 1, prefs: { saturation: "lots" } })).ok, false);
  const clamped = parseSettingsBackup(JSON.stringify({ kind: "nexus-settings-backup", version: 1, prefs: { saturation: 500 } }));
  assert.equal(clamped.ok, true);
  if (clamped.ok) assert.equal(clamped.prefs.saturation, 100);
});
