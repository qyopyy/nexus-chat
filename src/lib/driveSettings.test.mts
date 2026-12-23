import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_DRIVE_SETTINGS, driveCalm, driveThemeAttr, migrateDriveDefaultTheme, parseDriveSettings, serializeDriveSettings } from "./driveSettings.ts";

test("defaults: Vibely, list view, auto-sort on, confirm delete on", () => {
  assert.deepEqual(parseDriveSettings(null), DEFAULT_DRIVE_SETTINGS);
  assert.equal(parseDriveSettings(null).theme, "vibely");
  assert.equal(parseDriveSettings(null).defaultView, "list");
  assert.equal(parseDriveSettings(null).autoSort, true);
  assert.equal(parseDriveSettings(null).confirmDelete, true);
  assert.equal(parseDriveSettings(null).defaultFolder, "");
});

test("legacy keys seed the settings so nobody's choices reset", () => {
  const s = parseDriveSettings(null, { view: "grid", autoSort: "0" });
  assert.equal(s.defaultView, "grid");
  assert.equal(s.autoSort, false);
  // stored settings win over the legacy seed
  const s2 = parseDriveSettings({ defaultView: "list", autoSort: true }, { view: "grid", autoSort: "0" });
  assert.equal(s2.defaultView, "list");
  assert.equal(s2.autoSort, true);
});

test("unknown values fall back, valid ones survive a round-trip", () => {
  const s = parseDriveSettings({ theme: "vice", defaultView: "grid", autoSort: false, defaultFolder: "  Music/Demos  ", confirmDelete: false });
  assert.equal(s.theme, "vice");
  assert.equal(s.defaultFolder, "Music/Demos");
  assert.equal(s.confirmDelete, false);
  assert.deepEqual(parseDriveSettings(serializeDriveSettings(s)), s);
  assert.equal(parseDriveSettings({ theme: "solarized" }).theme, "vibely");
  assert.equal(parseDriveSettings("not json").theme, "vibely");
  assert.equal(parseDriveSettings({ defaultView: "mosaic" }).defaultView, "list");
});

test("vibely default migration: untouched proton records move once, picks stay", () => {
  const untouched = parseDriveSettings({ theme: "proton", defaultView: "grid" });
  const moved = migrateDriveDefaultTheme(untouched, false);
  assert.equal(moved.changed, true);
  assert.equal(moved.settings.theme, "vibely");
  assert.equal(moved.settings.defaultView, "grid"); // unrelated choices preserved
  // already migrated → never touched again (a later deliberate proton pick survives)
  const again = migrateDriveDefaultTheme(untouched, true);
  assert.equal(again.changed, false);
  assert.equal(again.settings.theme, "proton");
  // deliberate non-default picks are respected verbatim
  for (const theme of ["vice", "midnight", "app", "vibely"] as const) {
    const r = migrateDriveDefaultTheme(parseDriveSettings({ theme }), false);
    assert.equal(r.changed, false);
    assert.equal(r.settings.theme, theme);
  }
});

test("theme attribute + calm rules", () => {
  assert.equal(driveThemeAttr("app"), undefined);
  assert.equal(driveThemeAttr("vice"), "vice");
  assert.equal(driveThemeAttr("proton"), "proton");
  assert.equal(driveThemeAttr("vibely"), "vibely");
  assert.equal(driveCalm({}), false);
  assert.equal(driveCalm({ reduceMotion: true }), true);
  assert.equal(driveCalm({ dataSaver: true }), true);
});
