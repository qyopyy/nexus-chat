import assert from "node:assert/strict";
import test from "node:test";
import { WALLPAPER_PRESETS, presetCss, presetStars } from "./wallpaperPresets.ts";

test("presets are complete and unique", () => {
  assert.ok(WALLPAPER_PRESETS.length >= 6);
  const ids = new Set(WALLPAPER_PRESETS.map((p) => p.id));
  assert.equal(ids.size, WALLPAPER_PRESETS.length);
  for (const p of WALLPAPER_PRESETS) {
    assert.equal(p.stops.length, 3);
    assert.ok(p.stops.every((s) => /^#[0-9a-f]{6}$/i.test(s)));
    assert.ok(p.glows.length >= 1);
    assert.match(presetCss(p), /linear-gradient/);
  }
});

test("star fields are deterministic per preset", () => {
  assert.deepEqual(presetStars("midnight"), presetStars("midnight"));
  assert.notDeepEqual(presetStars("midnight"), presetStars("mono"));
  const stars = presetStars("midnight", 10);
  assert.equal(stars.length, 10);
  assert.ok(stars.every((s) => s.x >= 0 && s.x < 1 && s.y >= 0 && s.y < 1));
});
