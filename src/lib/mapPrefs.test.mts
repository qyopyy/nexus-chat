import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
// These modules import each other without ".ts" (the Next.js way); teach plain `node --test` to find them.
register("data:text/javascript," + encodeURIComponent(`
import fs from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(spec, ctx, next) {
  if (spec.startsWith(".") && !/\\.[mc]?[jt]sx?$/.test(spec) && ctx.parentURL) {
    const base = new URL(spec, ctx.parentURL);
    for (const ext of [".ts", ".tsx", "/index.ts"]) {
      const u = new URL(base.href + ext);
      if (fs.existsSync(fileURLToPath(u))) return next(u.href, ctx);
    }
  }
  return next(spec, ctx);
}`));
const { cleanPrefs, DEFAULT_PREFS, fmtDist, fmtSpeed } = await import("./mapPrefs.ts");
const { allMapThemes, autoStyle, hueOf, luminance, mapThemeById, themeVars, tileFilter } = await import("./mapThemes.ts");

test("prefs: junk becomes defaults, valid values stay", () => {
  assert.deepEqual(cleanPrefs(null), DEFAULT_PREFS);
  assert.deepEqual(cleanPrefs("x"), DEFAULT_PREFS);
  const p = cleanPrefs({ theme: "dracula", style: "satellite", vehicle: { id: "taxi", color: "#ff0000" }, voice: false, units: "mi", headingUp: false });
  assert.equal(p.theme, "dracula");
  assert.equal(p.style, "satellite");
  assert.equal(p.vehicle.id, "taxi");
  assert.equal(p.voice, false);
  assert.equal(p.units, "mi");
  const bad = cleanPrefs({ theme: "nope", style: "hacker", vehicle: { id: "tank", color: "url(x)" }, units: 7 });
  assert.equal(bad.theme, "navy");
  assert.equal(bad.style, null);
  assert.equal(bad.vehicle.color, DEFAULT_PREFS.vehicle.color);
  assert.equal(bad.units, "km");
});

test("units", () => {
  assert.equal(fmtDist(280, "km"), "280 m");
  assert.equal(fmtDist(4400, "km"), "4.4 km");
  assert.equal(fmtDist(100, "mi"), "330 ft");
  assert.equal(fmtDist(4400, "mi"), "2.7 mi");
  assert.deepEqual(fmtSpeed(10, "km"), { value: 36, unit: "km/h" });
  assert.deepEqual(fmtSpeed(10, "mi"), { value: 22, unit: "mph" });
  assert.deepEqual(fmtSpeed(-3, "km"), { value: 0, unit: "km/h" });
});

test("themes: navy first, all Nexus themes included, dark/light sensible", () => {
  const all = allMapThemes();
  assert.equal(all[0].id, "navy");
  assert.ok(all.length >= 12);
  assert.equal(new Set(all.map((t) => t.id)).size, all.length);
  assert.equal(mapThemeById("light").dark, false);
  assert.equal(mapThemeById("telegram").dark, true);
  assert.equal(mapThemeById("zzz").id, "navy");
  assert.equal(autoStyle(mapThemeById("light")), "streets");
  assert.equal(autoStyle(mapThemeById("navy")), "dark");
});

test("theme variables and tile tint", () => {
  const v = themeVars(mapThemeById("navy"));
  for (const k of ["--m-sheet", "--m-txt", "--m-accent", "--m-route", "--m-on-accent"]) assert.ok(v[k], k);
  assert.match(v["--m-sheet"], /^rgba\(\d+,\d+,\d+,[\d.]+\)$/);
  assert.match(tileFilter(mapThemeById("navy"), "dark"), /hue-rotate\(1[5-9]\d/);
  assert.match(tileFilter(mapThemeById("navy"), "dark", "light"), /^invert\(1\) hue-rotate\(180deg\) /);
  assert.equal(tileFilter(mapThemeById("navy"), "satellite"), "none");
  assert.equal(tileFilter(mapThemeById("light"), "dark"), "none");
  assert.ok(luminance("#ffffff") > 0.99 && luminance("#000000") < 0.01);
  assert.ok(Math.abs(hueOf("#3b82f6") - 217) < 2);
});

test("prefs: powertrain, ev, bias, friends", () => {
  assert.equal(DEFAULT_PREFS.powertrain, null);
  const p = cleanPrefs({ powertrain: "electric", ev: { batteryKwh: 77.4, socPct: 130 }, routeBias: "eco", friends: false, shareLocation: true });
  assert.equal(p.powertrain, "electric");
  assert.equal(p.ev.batteryKwh, 77);
  assert.equal(p.ev.socPct, 100);
  assert.equal(p.routeBias, "eco");
  assert.equal(p.friends, false);
  assert.equal(p.shareLocation, true);
  const bad = cleanPrefs({ powertrain: "steam", ev: { batteryKwh: "x" }, routeBias: 3, shareLocation: "yes" });
  assert.equal(bad.powertrain, null);
  assert.equal(bad.ev.batteryKwh, 60);
  assert.equal(bad.routeBias, "balanced");
  assert.equal(bad.shareLocation, false);
});
