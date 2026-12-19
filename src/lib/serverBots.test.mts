import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { BG_ANIMS, THEME_GROUPS, THEMES } from "./theme.ts";

test("official bots cover moderation, welcome, levels, polls, music, and translate", () => {
  const src = readFileSync(new URL("./bots.ts", import.meta.url), "utf8");
  for (const key of ["mod", "welcome", "level", "poll", "dj", "translate", "utility", "games", "stats"]) {
    assert.equal(src.includes(`key: "${key}"`), true);
  }
});

test("new themes and animated backgrounds are listed", () => {
  assert.equal(THEMES.sakura.name, "Sakura");
  assert.equal(THEMES.ice.name, "Ice");
  assert.equal(THEMES.vinyl.name, "Vinyl");
  assert.equal(THEME_GROUPS.some((group) => group.themes.includes("sakura")), true);
  assert.equal(Boolean(BG_ANIMS.rain && BG_ANIMS.grid && BG_ANIMS.bloom), true);
});
