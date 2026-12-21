import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { DEFAULT_APPEARANCE } from "./theme.ts";
import {
  CHRISTMAS_THEME_ID,
  DEFAULT_THEME_ID,
  NEW_GAME_SCORE_IDS,
  WINTER_SEASON,
  bellNotes,
  christmasCountdown,
  resolveAppearance,
  snowFlakeCount,
  themeChoicePatch,
} from "./winter.ts";

test("christmas theme is the default for new and existing users", () => {
  const fresh = resolveAppearance(null);
  assert.equal(fresh.theme, CHRISTMAS_THEME_ID);
  assert.equal(fresh.snowFx, "light");
  assert.equal(fresh.christmasLights, true);
  assert.equal(fresh.christmasSound, true); // sound on by default now
  assert.equal(resolveAppearance({ christmasSoundChoice: false }).christmasSound, false); // explicit off wins

  // Existing user with a stored theme but no explicit choice this season:
  // Christmas shows, other settings are preserved.
  const existing = resolveAppearance({ theme: "sakura", font: "nunito", uiScale: 15 });
  assert.equal(existing.theme, CHRISTMAS_THEME_ID);
  assert.equal(existing.font, "nunito");
  assert.equal(existing.uiScale, 15);
});

test("explicit settings choice wins forever after", () => {
  const current = resolveAppearance(null);
  const back = themeChoicePatch("discord", current);
  assert.equal(back.themeChoiceSeason, WINTER_SEASON);
  assert.equal(back.snowFx, "off");
  assert.equal(back.christmasLights, false);
  const resolved = resolveAppearance({ ...current, ...back });
  assert.equal(resolved.theme, "discord");
  assert.equal(resolved.snowFx, "off");

  const keep = themeChoicePatch(CHRISTMAS_THEME_ID, { ...current, snowFx: "off" });
  assert.equal(keep.snowFx, "light");
  assert.equal(resolveAppearance({ ...current, ...keep }).theme, CHRISTMAS_THEME_ID);

  // Any existing theme choice also sticks.
  const sakura = themeChoicePatch("sakura", current);
  assert.equal(resolveAppearance({ ...current, ...sakura }).theme, "sakura");
  assert.equal(DEFAULT_APPEARANCE.theme, "discord"); // plain default unchanged
});

test("snow flake counts scale and cap", () => {
  assert.equal(snowFlakeCount("off", 1440), 0);
  assert.ok(snowFlakeCount("light", 390) >= 24);
  assert.ok(snowFlakeCount("heavy", 1440) > snowFlakeCount("light", 1440));
  assert.ok(snowFlakeCount("heavy", 8000) <= 220);
  assert.ok(snowFlakeCount("light", 8000) <= 110);
});

test("christmas countdown", () => {
  assert.equal(christmasCountdown(new Date(2026, 11, 20)).days, 5);
  assert.match(christmasCountdown(new Date(2026, 11, 24)).label, /Christmas Eve/);
  assert.equal(christmasCountdown(new Date(2026, 11, 25)).isChristmas, true);
  assert.equal(christmasCountdown(new Date(2026, 11, 26)).isChristmas, true);
  assert.ok(christmasCountdown(new Date(2026, 11, 27)).days > 300); // wraps to next year
});

test("bell synth recipe is ordered and quiet", () => {
  const notes = bellNotes();
  assert.ok(notes.length >= 10);
  for (let i = 1; i < notes.length; i++) assert.ok(notes[i].at >= notes[i - 1].at - 0.001 || notes[i].at > 0.7);
  assert.ok(notes.every((n) => n.freq > 400 && n.gain <= 0.08 && n.dur > 0));
});

test("latest game_scores migration covers the 9 winter games and all registry ids", () => {
  // newest game_scores migration wins: it must list every registry id,
  // including games added after the winter batch (reversi, hangman, ...)
  const sql = readFileSync(new URL("../../supabase/migrations/20261221001000_game_scores_nightly_games.sql", import.meta.url), "utf8");
  const gamesTs = readFileSync(new URL("./games.ts", import.meta.url), "utf8");
  const registry = [...gamesTs.split("export type GameId =")[1].split(";")[0].matchAll(/"([a-z0-9]+)"/g)].map((m) => m[1]);
  assert.equal(NEW_GAME_SCORE_IDS.length, 9);
  for (const id of NEW_GAME_SCORE_IDS) {
    assert.ok(registry.includes(id), `${id} in games registry`);
    assert.ok(sql.includes(`'${id}'`), `${id} in migration`);
  }
  for (const id of registry) assert.ok(sql.includes(`'${id}'`), `migration covers ${id}`);
  assert.match(sql, /drop constraint if exists game_scores_game_check/);
  assert.match(sql, /not valid/);
});

test("snow + lights ON by default, explicit OFF sticks (theme-settings bug)", () => {
  const fresh = resolveAppearance(null);
  assert.equal(fresh.theme, CHRISTMAS_THEME_ID);
  assert.equal(fresh.snowFx, "light");
  assert.equal(fresh.christmasLights, true);
  // Explicit OFF before ever picking a theme must survive resolve/reload.
  const off = resolveAppearance({ snowFx: "off", snowFxChoice: "off", christmasLights: false, christmasLightsChoice: false });
  assert.equal(off.snowFx, "off");
  assert.equal(off.christmasLights, false);
  assert.equal(off.theme, CHRISTMAS_THEME_ID);
  // Explicit heavy/on also sticks.
  const heavy = resolveAppearance({ snowFxChoice: "heavy", christmasLightsChoice: true });
  assert.equal(heavy.snowFx, "heavy");
  assert.equal(heavy.christmasLights, true);
});

test("theme choice patch stamps snow/lights choices", () => {
  const current = resolveAppearance(null);
  const leave = themeChoicePatch(DEFAULT_THEME_ID, current);
  assert.equal(leave.snowFxChoice, "off");
  assert.equal(leave.christmasLightsChoice, false);
  const back = resolveAppearance({ ...current, ...leave });
  assert.equal(back.theme, DEFAULT_THEME_ID);
  assert.equal(back.snowFx, "off");
  const join = themeChoicePatch(CHRISTMAS_THEME_ID, back);
  assert.equal(join.snowFx, "off"); // explicit off respected even re-picking Christmas
  assert.equal(join.christmasLights, false);
});
