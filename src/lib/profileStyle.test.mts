import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  EXTRA_DECORATIONS,
  appearanceForServer,
  isDefaultNameStyle,
  mergeServerAppearance,
  nameStyleProps,
  normalizeNameStyle,
  validDecoration,
} from "./profileStyle.ts";

test("name style normalization rejects junk", () => {
  assert.deepEqual(normalizeNameStyle(null), { color: null, font: "default", effect: "none" });
  assert.deepEqual(normalizeNameStyle({ color: "red", font: "nope", effect: "explode" }), {
    color: null,
    font: "default",
    effect: "none",
  });
  assert.deepEqual(normalizeNameStyle({ color: "#E63946", font: "serif", effect: "glow" }), {
    color: "#e63946",
    font: "serif",
    effect: "glow",
  });
  assert.equal(isDefaultNameStyle(normalizeNameStyle(null)), true);
});

test("name style props: color, font, animated effects", () => {
  const glow = nameStyleProps({ color: "#f4c542", font: "mono", effect: "glow" });
  assert.equal(glow.className, "namefx namefx-glow");
  assert.equal(glow.style.color, "#f4c542");
  assert.match(glow.style.fontFamily, /monospace/);
  const rainbow = nameStyleProps({ color: "#f4c542", font: "default", effect: "rainbow" });
  assert.equal(rainbow.style.color, undefined); // gradient text instead
  assert.equal(nameStyleProps(null).className, "");
});

test("decorations: christmas set valid, junk rejected", () => {
  for (const d of EXTRA_DECORATIONS) assert.equal(validDecoration(d.id), d.id);
  assert.equal(validDecoration("wreath"), "wreath");
  assert.equal(validDecoration("rainbow"), "rainbow");
  assert.equal(validDecoration("haxx"), null);
  assert.equal(validDecoration(null), null);
});

test("appearance sync merge: explicit choice wins", () => {
  const season = "winter-2026";
  // Server explicit choice beats local seasonal default.
  assert.deepEqual(
    mergeServerAppearance({ themeChoiceSeason: null }, { theme: "discord", themeChoiceSeason: season }, season),
    { theme: "discord", themeChoiceSeason: season },
  );
  // Local explicit choice beats a server copy that never chose.
  assert.equal(
    mergeServerAppearance({ themeChoiceSeason: season }, { theme: "christmas", themeChoiceSeason: null }, season),
    null,
  );
  // Neither chose → server copy applies (new device follows account).
  assert.ok(mergeServerAppearance({ themeChoiceSeason: null }, { theme: "christmas" }, season));
  assert.equal(mergeServerAppearance({ themeChoiceSeason: null }, null, season), null);
  assert.equal(mergeServerAppearance({ themeChoiceSeason: null }, {}, season), null);
});

test("appearanceForServer strips huge wallpaper data URLs", () => {
  const out = appearanceForServer({ theme: "christmas", bgImage: "data:image/png;base64," + "x".repeat(5000), bgVideo: "https://x/y.mp4" });
  assert.equal(out.bgImage, null);
  assert.equal(out.bgVideo, "https://x/y.mp4");
  assert.equal(out.theme, "christmas");
});

test("profile migration adds appearance + name_style columns", () => {
  const sql = readFileSync(
    new URL("../../supabase/migrations/20261220234500_profile_appearance_name_style.sql", import.meta.url),
    "utf8",
  );
  assert.match(sql, /add column if not exists appearance jsonb/);
  assert.match(sql, /add column if not exists name_style jsonb/);
});
