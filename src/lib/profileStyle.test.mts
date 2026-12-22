import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  EXTRA_DECORATIONS,
  NAME_COLORS,
  NAME_EFFECTS,
  NAME_GRADIENTS,
  appearanceForServer,
  isDefaultNameStyle,
  mergeServerAppearance,
  nameGradient,
  nameLetters,
  nameStyleProps,
  normalizeNameStyle,
  validDecoration,
} from "./profileStyle.ts";

test("name style normalization rejects junk", () => {
  assert.deepEqual(normalizeNameStyle(null), { color: null, gradient: null, font: "default", effect: "none" });
  assert.deepEqual(normalizeNameStyle({ color: "red", font: "nope", effect: "explode" }), {
    color: null,
    gradient: null,
    font: "default",
    effect: "none",
  });
  assert.deepEqual(normalizeNameStyle({ color: "#E63946", font: "serif", effect: "glow" }), {
    color: "#e63946",
    gradient: null,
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

test("new name effects are registered and build props", () => {
  for (const id of ["wave", "neon", "shimmer", "aurora"] as const) {
    assert.ok(NAME_EFFECTS.some((e) => e.id === id), id);
    const fx = nameStyleProps({ color: "#39ff14", font: "default", effect: id });
    assert.equal(fx.className, `namefx namefx-${id}`);
  }
  // Shimmer sweeps the chosen colour; aurora paints its own fill.
  const shimmer = nameStyleProps({ color: "#39ff14", font: "default", effect: "shimmer" });
  assert.equal(shimmer.style["--name-color"], "#39ff14");
  assert.equal(shimmer.style.color, undefined);
  const aurora = nameStyleProps({ color: "#39ff14", font: "default", effect: "aurora" });
  assert.equal(aurora.style.color, undefined);
  assert.equal(aurora.style.backgroundImage, undefined); // CSS class paints it
});

test("wave letters split with stagger indexes", () => {
  assert.deepEqual(nameLetters("qyopy"), [
    { ch: "q", index: 0 },
    { ch: "y", index: 1 },
    { ch: "o", index: 2 },
    { ch: "p", index: 3 },
    { ch: "y", index: 4 },
  ]);
  assert.deepEqual(nameLetters("a b")[1], { ch: " ", index: 1 });
  assert.deepEqual(nameLetters(""), []);
});

test("gradient presets: normalize, props, glow colour", () => {
  assert.equal(nameGradient("blood-moon")?.from, "#ff2040");
  assert.equal(nameGradient("nope"), null);
  const s = normalizeNameStyle({ color: null, gradient: "royal-ice", font: "default", effect: "glow" });
  assert.equal(s.gradient, "royal-ice");
  assert.equal(normalizeNameStyle({ gradient: "haxx" }).gradient, null);
  assert.equal(isDefaultNameStyle(s), false);
  const fx = nameStyleProps({ color: null, gradient: "royal-ice", font: "default", effect: "glow" });
  assert.equal(fx.style.backgroundImage, "linear-gradient(90deg, #3b6cff, #a5f3fc)");
  assert.equal(fx.style.backgroundClip, "text");
  assert.equal(fx.style.color, "transparent");
  assert.equal(fx.style["--name-color"], "#3b6cff"); // glow takes the gradient start
  // Self-fill effects ignore the stored gradient fill.
  const rb = nameStyleProps({ color: null, gradient: "royal-ice", font: "default", effect: "rainbow" });
  assert.equal(rb.style.backgroundImage, undefined);
  for (const g of NAME_GRADIENTS) assert.ok(nameGradient(g.id), g.id);
});

test("expanded name colour palette", () => {
  assert.ok(NAME_COLORS.length >= 20);
  for (const c of ["#ff2040", "#3b6cff", "#a5f3fc", "#a78bfa", "#39ff14", "#ff7a18", "#f43f5e", "#00e5c7"]) {
    assert.ok(NAME_COLORS.includes(c), c);
  }
});

test("glow CSS uses drop-shadow, never an animated text-shadow (white-bar fix)", () => {
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  const glowBlock = css.slice(css.indexOf("@keyframes nameGlow"), css.indexOf(".namefx-rainbow"));
  assert.match(glowBlock, /drop-shadow\(0 0 1px var\(--name-color/);
  assert.match(glowBlock, /drop-shadow\(0 0 4px var\(--name-color/);
  assert.ok(!/text-shadow/.test(glowBlock), "glow must not animate text-shadow");
  // Both keyframes use the same two-filter list (smooth interpolation).
  const shadows = glowBlock.match(/drop-shadow\(/g) ?? [];
  assert.equal(shadows.length, 4);
  assert.match(css, /\.namefx \{ display: inline-block; background-color: transparent; \}/);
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
