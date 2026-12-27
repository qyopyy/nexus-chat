import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { DEFAULT_APPEARANCE, THEMES, THEME_GROUPS } from "./theme.ts";
import { NEWYEAR_SEASON, NEWYEAR_THEME_ID } from "./newYear.ts";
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

const IN_SEASON = new Date(2026, 11, 28, 12);
const OUT_OF_SEASON = new Date(2027, 1, 10, 12);

test("the New Year theme is the seasonal default for whoever had the festive look", () => {
  // a new user, and a user who never picked a theme: New Year through the season, their own theme after it
  const fresh = resolveAppearance(null, IN_SEASON);
  assert.equal(fresh.theme, NEWYEAR_THEME_ID);
  assert.equal(resolveAppearance(null, OUT_OF_SEASON).theme, DEFAULT_APPEARANCE.theme);
  const stored = { theme: "vinyl" };
  assert.equal(resolveAppearance(stored, IN_SEASON).theme, NEWYEAR_THEME_ID);
  assert.equal(resolveAppearance(stored, OUT_OF_SEASON).theme, "vinyl");
  assert.deepEqual(stored, { theme: "vinyl" }, "the stored theme is never overwritten by the seasonal default");
  // picked Christmas during the winter season: New Year now, and the default once the season is over (the Christmas theme is gone)
  const festive = { theme: CHRISTMAS_THEME_ID, themeChoiceSeason: WINTER_SEASON };
  assert.equal(resolveAppearance(festive, IN_SEASON).theme, NEWYEAR_THEME_ID);
  assert.equal(resolveAppearance(festive, OUT_OF_SEASON).theme, DEFAULT_THEME_ID);
  // picked another theme during the winter season: they chose not to have the festive look, and keep it
  const optedOut = { theme: "vinyl", themeChoiceSeason: WINTER_SEASON };
  assert.equal(resolveAppearance(optedOut, IN_SEASON).theme, "vinyl");
  assert.equal(resolveAppearance(optedOut, OUT_OF_SEASON).theme, "vinyl");
  // the edges of the season
  assert.equal(resolveAppearance(null, new Date(2026, 11, 25, 23, 59)).theme, DEFAULT_APPEARANCE.theme);
  assert.equal(resolveAppearance(null, new Date(2026, 11, 26)).theme, NEWYEAR_THEME_ID);
  assert.equal(resolveAppearance(null, new Date(2027, 0, 2, 23, 59)).theme, NEWYEAR_THEME_ID);
  assert.equal(resolveAppearance(null, new Date(2027, 0, 3)).theme, DEFAULT_APPEARANCE.theme);
});

test("an explicit choice in the new season wins from then on", () => {
  const current = resolveAppearance(null, IN_SEASON);
  const leave = themeChoicePatch("vinyl", current);
  assert.equal(leave.themeChoiceSeason, NEWYEAR_SEASON);
  assert.equal(resolveAppearance({ ...current, ...leave }, IN_SEASON).theme, "vinyl");
  // New Year picked on purpose stays after the season: it is a theme like any other
  const stay = themeChoicePatch(NEWYEAR_THEME_ID, current);
  assert.equal(resolveAppearance({ ...current, ...stay }, OUT_OF_SEASON).theme, NEWYEAR_THEME_ID);
  // the retired Christmas id, from an old device or an old link, becomes New Year
  assert.equal(themeChoicePatch(CHRISTMAS_THEME_ID, current).theme, NEWYEAR_THEME_ID);
  assert.equal(resolveAppearance({ theme: CHRISTMAS_THEME_ID, themeChoiceSeason: NEWYEAR_SEASON }, OUT_OF_SEASON).theme, NEWYEAR_THEME_ID);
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
  const sql = readFileSync(new URL("../../supabase/migrations/20261222140000_game_scores_batch_142.sql", import.meta.url), "utf8");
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

test("Christmas is packed away: snow, lights and the sleigh bells are off whatever was stored", () => {
  const loud = { snowFx: "heavy" as const, snowFxChoice: "heavy" as const, christmasLights: true, christmasLightsChoice: true, christmasSound: true, christmasSoundChoice: true };
  for (const now of [IN_SEASON, OUT_OF_SEASON]) {
    const a = resolveAppearance(loud, now);
    assert.equal(a.snowFx, "off");
    assert.equal(a.christmasLights, false);
    assert.equal(a.christmasSound, false);
  }
  assert.equal((THEMES as Record<string, unknown>)[CHRISTMAS_THEME_ID], undefined, "the Christmas theme is gone");
  assert.ok(THEMES[NEWYEAR_THEME_ID], "the New Year theme took its place");
  assert.deepEqual(THEME_GROUPS.find((g) => g.id === "seasonal")?.themes, [NEWYEAR_THEME_ID]);
  // the script that paints before React runs follows the same rule
  const boot = readFileSync(new URL("../components/ThemeBoot.tsx", import.meta.url), "utf8");
  assert.match(boot, /NEWYEAR_SEASON/);
  assert.match(boot, /m===11&&d>=26\)\|\|\(m===0&&d<=2/);
  assert.match(boot, /a\.snowFx="off";a\.christmasLights=false;a\.christmasSound=false;/);
  // and nothing mounts the Christmas overlay any more
  const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(layout, /ChristmasFx/);
  assert.match(layout, /<NewYearFx \/>/);
});

test("theme choice patch stamps snow/lights choices", () => {
  const current = resolveAppearance(null, IN_SEASON);
  const leave = themeChoicePatch(DEFAULT_THEME_ID, current);
  assert.equal(leave.snowFxChoice, "off");
  assert.equal(leave.christmasLightsChoice, false);
  const back = resolveAppearance({ ...current, ...leave }, IN_SEASON);
  assert.equal(back.theme, DEFAULT_THEME_ID);
  assert.equal(back.snowFx, "off");
  const join = themeChoicePatch(CHRISTMAS_THEME_ID, back);
  assert.equal(join.snowFx, "off"); // explicit off respected even re-picking Christmas
  assert.equal(join.christmasLights, false);
});
