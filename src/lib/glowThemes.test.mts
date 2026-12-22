import assert from "node:assert/strict";
import test from "node:test";
import { BG_ANIMS, THEME_GROUPS, THEMES } from "./theme.ts";

/** Relative luminance (0 = black, 1 = white) for the "make sure it's dark" check. */
function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
}

test("Pentagon Black-Red + Obsidian Black-Blue themes exist, grouped, and are dark", () => {
  for (const id of ["pentagon", "obsidian"]) {
    const t = THEMES[id];
    assert.ok(t, id);
    // Every surface colour stays dark (chat/side/rail/panel/menu).
    for (const k of ["rail", "side", "chat", "panel", "menu", "wall"] as const) {
      assert.ok(luminance(t.colors[k]) < 0.02, `${id}.${k} ${t.colors[k]} should be near-black`);
    }
    assert.ok(THEME_GROUPS.some((g) => g.themes.includes(id)), `${id} in a picker group`);
  }
  assert.match(THEMES.pentagon.name, /Pentagon/);
  assert.match(THEMES.obsidian.name, /Obsidian/);
  // Accents: deep red vs electric blue.
  assert.ok(parseInt(THEMES.pentagon.colors.accent.slice(1), 16) >> 16 > 0xb0);
  assert.ok((parseInt(THEMES.obsidian.colors.accent.slice(1), 16) & 255) > 0xb0);
});

test("glow themes ship an animated background with reduced-motion + saver guards", () => {
  for (const id of ["pentagon", "obsidian"]) {
    const anim = BG_ANIMS[id];
    assert.ok(anim, id);
    assert.match(anim.css, /animation:/);
    assert.match(anim.css, /radial-gradient/);
    assert.match(anim.css, /prefers-reduced-motion: reduce/);
    assert.match(anim.css, new RegExp(`bg-anim-${id}`));
  }
});
