import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_DRIVE_SETTINGS, driveCalm, driveThemeAttr, parseDriveSettings, serializeDriveSettings } from "./driveSettings.ts";

test("defaults: Proton Clean, list view, auto-sort on, confirm delete on", () => {
  assert.deepEqual(parseDriveSettings(null), DEFAULT_DRIVE_SETTINGS);
  assert.equal(parseDriveSettings(null).theme, "proton");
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
  assert.equal(parseDriveSettings({ theme: "solarized" }).theme, "proton");
  assert.equal(parseDriveSettings("not json").theme, "proton");
  assert.equal(parseDriveSettings({ defaultView: "mosaic" }).defaultView, "list");
});

test("theme attribute + calm rules", () => {
  assert.equal(driveThemeAttr("app"), undefined);
  assert.equal(driveThemeAttr("vice"), "vice");
  assert.equal(driveThemeAttr("proton"), "proton");
  assert.equal(driveCalm({}), false);
  assert.equal(driveCalm({ reduceMotion: true }), true);
  assert.equal(driveCalm({ dataSaver: true }), true);
});
