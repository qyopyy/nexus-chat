// 999 Studio — look and motion (1.107.0). The lists and the arithmetic are
// tested here; that every theme and motion the lists name really exists in
// the stylesheet is tested here too, by reading it. How it looks and moves
// is checked in a browser.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DAW_MOTIONS, DAW_SPEEDS, DAW_THEMES, DEFAULT_LOOK, cleanLook, parseLook, scrollIntoRow, speedFactor, tabDirection, tabInk, themeOf, toneColor, toneRgb } from "./dawLook.ts";

const css = fs.readFileSync(new URL("../app/daw/daw.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

test("a stored look is kept when it is one, and falls back part by part when it is not", () => {
  assert.deepEqual(cleanLook({ theme: "ember", motion: "zoom", speed: "quick" }), { theme: "ember", motion: "zoom", speed: "quick" });
  assert.deepEqual(cleanLook({ theme: "plaid", motion: "zoom", speed: 3 }), { theme: DEFAULT_LOOK.theme, motion: "zoom", speed: DEFAULT_LOOK.speed });
  assert.deepEqual(cleanLook(null), DEFAULT_LOOK);
  assert.deepEqual(cleanLook("slide"), DEFAULT_LOOK);
  assert.deepEqual(parseLook('{"theme":"aurora"}'), { ...DEFAULT_LOOK, theme: "aurora" });
  assert.deepEqual(parseLook("{not json"), DEFAULT_LOOK);
  assert.deepEqual(parseLook(null), DEFAULT_LOOK);
  // the defaults are a copy each time: changing one answer must not change the next
  const a = parseLook(null);
  a.theme = "ember";
  assert.equal(parseLook(null).theme, DEFAULT_LOOK.theme);
});

test("the default is the studio's own theme, with tabs that slide", () => {
  assert.equal(DEFAULT_LOOK.theme, "galaxy");
  assert.equal(DEFAULT_LOOK.motion, "slide");
  assert.equal(speedFactor(DEFAULT_LOOK.speed), 1);
  assert.equal(themeOf("galaxy").sky.turn, 0);
  assert.equal(themeOf("galaxy").sky.keep, 1);
});

test("the lists have no doubles, and every entry says what it is", () => {
  for (const list of [DAW_THEMES, DAW_MOTIONS, DAW_SPEEDS] as const) {
    const ids = list.map((x) => x.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const x of list) assert.ok(x.name.length > 2);
  }
  for (const t of DAW_THEMES) assert.ok(t.about.length > 10);
  for (const m of DAW_MOTIONS) assert.ok(m.about.length > 10);
  assert.ok(DAW_THEMES.length >= 6);
  assert.ok(DAW_MOTIONS.length >= 6);
  const factors = DAW_SPEEDS.map((s) => s.factor);
  assert.ok(factors[0] > factors[1] && factors[1] > factors[2], "calm is slower than normal, quick is faster");
});

test("a panel arrives from the side its tab is on", () => {
  const row = ["instrument", "editor", "fx", "mixer", "loops"];
  assert.equal(tabDirection(row, "editor", "mixer"), "fwd");
  assert.equal(tabDirection(row, "mixer", "instrument"), "back");
  assert.equal(tabDirection(row, "fx", "fx"), "none");
  assert.equal(tabDirection(row, null, "fx"), "none");
  assert.equal(tabDirection(row, "tune", "fx"), "none", "a tab that left the row gives no side");
  assert.equal(tabDirection(row, "fx", "chop"), "none");
});

test("the travelling line sits inside the tab, and never has a negative width", () => {
  assert.deepEqual(tabInk(100, 80), { x: 111, w: 58 });
  assert.deepEqual(tabInk(0, 10), { x: 5, w: 0 });
  assert.deepEqual(tabInk(40, 60, 0), { x: 40, w: 60 });
});

test("the tab row scrolls only as far as it takes to show the open tab", () => {
  assert.equal(scrollIntoRow(0, 300, 40, 80), 0, "already in view");
  assert.equal(scrollIntoRow(0, 300, 280, 80), 84, "past the right edge: its right edge plus the margin comes into view");
  assert.equal(scrollIntoRow(200, 300, 120, 80), 96, "past the left edge");
  assert.equal(scrollIntoRow(50, 300, 10, 80), 0, "never before the start");
  assert.equal(scrollIntoRow(77, 0, 500, 80), 77, "a row with no width is left alone");
});

test("turning a colour for a sky keeps its brightness", () => {
  const light = (r: number, g: number, b: number) => (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
  for (const [r, g, b] of [[150, 110, 255], [12, 6, 34], [255, 246, 255], [5, 3, 11]] as const) {
    for (const t of DAW_THEMES) {
      const [r2, g2, b2] = toneRgb(r, g, b, t.sky);
      assert.ok(Math.abs(light(r2, g2, b2) - light(r, g, b)) <= 1.01, `${t.id}: ${r},${g},${b} -> ${r2},${g2},${b2}`);
      for (const v of [r2, g2, b2]) assert.ok(v >= 0 && v <= 255 && Number.isInteger(v));
    }
  }
});

test("Galaxy leaves the sky exactly as it was painted, and the other themes do not", () => {
  const galaxy = themeOf("galaxy").sky;
  assert.equal(toneColor("150, 110, 255", galaxy), "150, 110, 255");
  assert.equal(toneColor("#0c0622", galaxy), "#0c0622");
  for (const t of DAW_THEMES.filter((x) => x.id !== "galaxy")) {
    assert.notEqual(toneColor("150, 110, 255", t.sky), "150, 110, 255", t.id);
    assert.match(toneColor("#0c0622", t.sky), /^#[0-9a-f]{6}$/);
    assert.match(toneColor("150, 110, 255", t.sky), /^\d+, \d+, \d+$/);
  }
  assert.equal(toneColor("not a colour", themeOf("ember").sky), "not a colour");
});

test("Graphite takes nearly all the colour out of the sky; Ember turns it warm", () => {
  const [r, g, b] = toneRgb(150, 110, 255, themeOf("graphite").sky);
  assert.ok(Math.max(r, g, b) - Math.min(r, g, b) < 30, `graphite sky is grey: ${r},${g},${b}`);
  const [er, , eb] = toneRgb(150, 110, 255, themeOf("ember").sky);
  assert.ok(er > eb, "ember sky is more red than blue");
});

test("every theme in the list has its colours in the stylesheet, and the picker shows those same colours", () => {
  for (const t of DAW_THEMES) {
    if (t.id === "galaxy") continue; // Galaxy is the base theme itself
    const m = new RegExp(`\\.daw-scope\\[data-look="${t.id}"\\]\\s*\\{([^}]*)\\}`).exec(css);
    assert.ok(m, `${t.id} has a block`);
    const block = m![1];
    for (const v of ["--ink", "--deck", "--rail", "--groove", "--groove-2", "--line", "--line-hi", "--line-soft", "--hair", "--bone", "--ash", "--smoke", "--accent", "--accent-hi", "--accent-lo", "--accent-text", "--glow", "--glow-2", "--space-0", "--space-1", "--space-2"]) {
      assert.match(block, new RegExp(`${v}:\\s*[^;]+;`), `${t.id} sets ${v}`);
    }
    assert.match(block, new RegExp(`--ink:\\s*${t.swatch.ink};`), `${t.id}: the picker's page colour is the theme's`);
    assert.match(block, new RegExp(`--rail:\\s*${t.swatch.rail};`));
    assert.match(block, new RegExp(`--accent:\\s*${t.swatch.accent};`));
    assert.match(block, new RegExp(`--bone:\\s*${t.swatch.bone};`));
    assert.doesNotMatch(block, /--signal/, "red keeps its meaning in every theme");
  }
});

test("the base theme names every colour a theme can change, so no rule falls back to violet", () => {
  const base = /\[data-daw-theme="999"\]\s*\{([^}]*)\}/.exec(css);
  assert.ok(base);
  for (const v of ["--line-hi", "--hair", "--glow-2", "--space-0", "--space-1", "--space-2"]) assert.match(base![1], new RegExp(`${v}:`));
  const rest = css.slice(css.indexOf("}", css.indexOf('[data-daw-theme="999"]')));
  // the surfaces and the sky of Galaxy, written out as numbers anywhere past the base block, would not follow a theme
  for (const fixed of ["rgba(226, 214, 255", "rgba(14, 8, 32", "rgba(21, 12, 44", "rgba(31, 19, 64", "rgba(124, 77, 255", "#0c0622", "#5a44a8"]) {
    assert.equal(rest.includes(fixed), false, `${fixed} is written out instead of taken from the theme`);
  }
});

test("every motion in the list is in the stylesheet, and Off really is off", () => {
  for (const m of DAW_MOTIONS) {
    assert.match(css, new RegExp(`\\.daw-scope\\[data-motion="${m.id}"\\]`), `${m.id} has rules`);
    if (m.id !== "none") assert.match(css, new RegExp(`\\.dw-motion-demo\\[data-demo="${m.id}"\\] i\\s*\\{[^}]*animation:`), `${m.id} is shown on its card`);
  }
  assert.match(css, /\.daw-scope\[data-motion="none"\] \.dw-panel-body > \* > \*:not\(\.dw-scrim\)\s*\{\s*animation:\s*none;/);
  assert.match(css, /\.daw-scope\[data-motion="none"\] \.dw-sheet, \.daw-scope\[data-motion="none"\] \.dw-scrim\s*\{\s*animation:\s*none;/);
  assert.match(css, /\.daw-scope\[data-motion="none"\]\s*\{\s*--sheet-out:\s*0;/);
  assert.match(css, /\.daw-scope\[data-motion="none"\] \.dw-tab-ink\s*\{\s*transition:\s*none;/);
});

test("Slide brings a panel in from the side it is marked with", () => {
  assert.match(css, /\[data-motion="slide"\] \.dw-panel-body\[data-dir="fwd"\] > \* > \*:not\(\.dw-scrim\)\s*\{\s*animation-name:\s*dw-in-right;/);
  assert.match(css, /\[data-motion="slide"\] \.dw-panel-body\[data-dir="back"\] > \* > \*:not\(\.dw-scrim\)\s*\{\s*animation-name:\s*dw-in-left;/);
  assert.match(css, /@keyframes dw-in-right\s*\{\s*from\s*\{[^}]*translate3d\(36px, 0, 0\)/);
  assert.match(css, /@keyframes dw-in-left\s*\{\s*from\s*\{[^}]*translate3d\(-36px, 0, 0\)/);
});

test("each speed is in the stylesheet with the factor the list gives it", () => {
  for (const s of DAW_SPEEDS) {
    if (s.factor === 1) assert.match(css, /\[data-daw-theme="999"\]\s*\{\s*--mo:\s*1;/);
    else assert.match(css, new RegExp(`\\.daw-scope\\[data-speed="${s.id}"\\]\\s*\\{\\s*--mo:\\s*${String(s.factor).replace(".", "\\.")};`));
  }
});

test("arrivals move and fade and nothing else, and leave nothing behind that could trap a fixed sheet", () => {
  const frames = [...css.matchAll(/@keyframes (dw-(?:in|sheet|screen|out)-[a-z-]+)\s*\{((?:[^{}]|\{[^}]*\})*)\}/g)];
  assert.ok(frames.length >= 12);
  for (const [, name, body] of frames) {
    const props = [...body.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
    for (const p of props) assert.ok(p === "opacity" || p === "transform", `${name} animates ${p}`);
    // an arrival says where it comes from and nothing about where it ends; a leaving only where it goes
    if (/-(in|up|right|left|zoom|settle)\b/.test(name) && !/down|shrink|out/.test(name)) assert.doesNotMatch(body, /\bto\s*\{|100%\s*\{/, `${name} has no end state`);
  }
});

test("a device that asks for less motion gets none of it, and a sheet then closes at once", () => {
  const blocks = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\)\s*\{((?:[^{}]|\{[^}]*\})*)\}/g)].map((m) => m[1]).join("\n");
  assert.match(blocks, /\.daw-scope\s*\{\s*--sheet-out:\s*0;/);
  assert.match(blocks, /\.dw-tab-ink\s*\{\s*transition:\s*none !important;/);
  assert.match(blocks, /\.dw-motion-demo i\s*\{\s*animation:\s*none !important;/);
  assert.match(blocks, /animation-duration:\s*0\.01ms !important/);
});

test("the studio's frame carries the look before the first paint, and the sheet is where it is changed", () => {
  const frame = fs.readFileSync(new URL("../components/daw/DawGalaxy.tsx", import.meta.url), "utf8");
  assert.match(frame, /data-look=\{look\.theme\} data-motion=\{look\.motion\} data-speed=\{look\.speed\}/);
  assert.match(frame, /document\.currentScript\.parentElement/);
  assert.match(frame, /useLayoutEffect\(\(\) => \{\s*setLookState\(storedLook\(\)\);/);
  const sheet = fs.readFileSync(new URL("../components/daw/DawLook.tsx", import.meta.url), "utf8");
  assert.match(sheet, /setLook\(\{ theme: /);
  assert.match(sheet, /setLook\(\{ motion: /);
  assert.match(sheet, /setLook\(\{ speed: /);
  const dialogs = fs.readFileSync(new URL("../components/daw/DawDialogs.tsx", import.meta.url), "utf8");
  assert.match(dialogs, /studio\.openDialog\("look"\)/);
  assert.match(dialogs, /getPropertyValue\("--sheet-out"\)/);
  const projects = fs.readFileSync(new URL("../components/daw/DawProjects.tsx", import.meta.url), "utf8");
  assert.match(projects, /aria-label="Look and motion"/);
});
