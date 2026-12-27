// 999 Studio on a phone (1.105.0). The fit itself is checked in a browser at every iPhone size; these tests
// hold the handful of stylesheet decisions that fit rests on, so that a later tidy-up cannot quietly undo one.
// Each says what breaks on a phone when the rule goes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// comments out: they explain the rules in the very words the tests look for
const css = "\n" + readFileSync(new URL("../app/daw/daw.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** What is between the brace at `open` and its partner. */
function body(open: number): string {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return css.slice(open + 1, i);
  }
  throw new Error("unclosed block");
}

/** The body of the first rule that starts a line with `start` (so ".dw-x {" is that rule, not ".dw-y .dw-x {"). */
function block(start: string): string {
  const at = css.search(new RegExp(`\\n[ \\t]*${start.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  assert.ok(at >= 0, `no rule in daw.css starts with: ${start}`);
  return body(css.indexOf("{", at));
}

/** Every @media block whose query contains `query`. */
function media(query: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (;;) {
    const at = css.indexOf("@media", from);
    if (at < 0) return out;
    const open = css.indexOf("{", at);
    if (css.slice(at, open).includes(query)) out.push(body(open));
    from = open + 1;
  }
}

test("the studio is its own full-window frame and scrolls by itself", () => {
  // Laid out inside the Nexus <body> (padded for the notch, not scrolling on app screens) the studio sat one
  // notch too low with its transport cut off, and the projects screen could not be scrolled by finger.
  const frame = block('[data-daw-theme="999"]');
  assert.match(frame, /position: absolute;/);
  assert.match(frame, /inset: 0;/);
  assert.match(frame, /overflow-y: auto;/);
  // no layer of its own: with one, sheets and the studio would be held under the Nexus-wide decorations
  assert.doesNotMatch(frame, /z-index/);
  assert.doesNotMatch(frame, /position: fixed/);
  assert.doesNotMatch(frame, /-webkit-overflow-scrolling/);
  // its screens fill the frame, not the window: the window's height is the frame's business now
  assert.doesNotMatch(css, /(?:min-)?height: 100dvh/);
  assert.match(block(".dw-studio {"), /height: 100%;/);
});

test("each screen keeps clear of the notch and the home indicator by itself", () => {
  assert.match(block(".dw-signin, .dw-splash {"), /env\(safe-area-inset-top, 0px\).*env\(safe-area-inset-bottom, 0px\)/s);
  assert.match(block(".dw-top {"), /env\(safe-area-inset-top, 0px\)/);
  assert.match(block(".dw-dock {"), /env\(safe-area-inset-bottom, 0px\)/);
  // on its side the notch is at the left or the right: the song, the panel and centred sheets stay out from under it
  assert.match(block(".dw-arr-scroll {"), /inset: 0 env\(safe-area-inset-right, 0px\) 0 env\(safe-area-inset-left, 0px\)/);
  assert.match(block(".dw-panel {"), /padding-left: env\(safe-area-inset-left, 0px\); padding-right: env\(safe-area-inset-right, 0px\)/);
  assert.ok(media("(min-width: 640px)").some((m) => /\.dw-scrim \{[^}]*env\(safe-area-inset-left, 0px\)/.test(m)));
});

test("a phone on its side gets one bar and the song beside the panel", () => {
  const turned = media("(orientation: landscape) and (max-height: 520px) and (min-width: 560px)");
  assert.ok(turned.length >= 1);
  const main = turned[0];
  // stacked, the two bars, the panel and the transport left the song 7 pixels
  assert.match(main, /\.dw-sub, \.dw-dock \{ display: none; \}/);
  assert.match(main, /\.dw-studio \{ grid-template-columns: minmax\(0, 1fr\) calc\(clamp\(320px, 40vw, 400px\) \+ env\(safe-area-inset-right, 0px\)\)/);
  assert.match(main, /\.dw-top-mid \{ display: flex;/, "the transport moves into the one bar");
  assert.match(main, /\.dw-studio\[data-panel="min"\] \.dw-panel \{ grid-column: 1 \/ -1;/, "closed, the panel is a strip under a full-width song");
  // the width floor keeps this away from an upright phone whose keyboard made the window short
  for (const q of css.match(/@media \(orientation: landscape\)[^{]*/g) ?? []) assert.match(q, /\(min-width: 560px\)/);
});

test("the computer layout needs a window tall enough to be one", () => {
  // a large iPhone on its side is over 900 wide: without the height it got the computer layout, panel 280 high
  const wide = css.match(/@media \(min-width: 900px\)[^{]*/g) ?? [];
  assert.ok(wide.length >= 2);
  for (const q of wide) assert.match(q, /and \(min-height: 521px\)/);
});

test("a short upright phone gives rows back to the song", () => {
  assert.ok(media("(max-height: 700px)").some((m) => /\.dw-studio\[data-panel="half"\] \.dw-panel \{ height: clamp\(190px, 38dvh, 440px\); \}/.test(m)));
});

test("what a finger has to hit is big enough, and a name is a target of its own", () => {
  const touch = media("(pointer: coarse)").join("\n");
  assert.match(touch, /\.dw-switch \{ width: 46px; height: 28px;/);
  assert.match(touch, /\.dw-range \{ min-height: 30px; \}/);
  assert.match(touch, /\.dw-strip \.dw-ms \{ width: 32px; height: 28px; \}/);
  assert.match(touch, /\.dw-strip \.dw-fxchip \{ min-height: 28px;/);
  // Chrome on a phone hands a tap to the nearest thing that answers one. These rules are what make the name row
  // of a track, and the name on a mixer strip, answer for themselves instead of the button a pixel away.
  assert.match(css, /\.dw-th-row:not\(\.dw-th-ctl\):active \{ opacity: [0-9.]+; \}/);
  assert.match(css, /\.dw-strip-name:active \{ opacity: [0-9.]+; \}/);
  // a card must not stay lifted after a tap
  assert.ok(media("(hover: none)").some((m) => /\.dw-card:hover:not\(:active\)[^{]*\{ transform: none; \}/.test(m)));
});

test("the mixer keeps its strips whole in a short panel and scrolls", () => {
  // squeezed into the panel, every track's name folded to nothing and the buttons hung out under the strip
  const mixer = block(".dw-mixer {");
  assert.match(mixer, /display: grid;/);
  assert.match(mixer, /grid-template-rows: minmax\(max-content, 1fr\);/);
  assert.match(mixer, /overflow: auto;/);
  assert.match(block(".dw-strip-name {"), /flex: none;/);
});

test("the six digits are large, and the field they are typed into is not one iOS zooms into", () => {
  assert.match(block(".dw-code-digits {"), /font-size: clamp\(38px, 12\.5vw, 54px\);/);
  // the size is on the wrapper: Nexus sizes phone text fields from their parent, with more weight than a class
  assert.match(block(".dw-join-digits {"), /font-size: clamp\(30px, 10vw, 40px\);/);
  assert.match(block(".dw-join-field {"), /font-size: 1em;/);
  // on a turned phone the people and the ways to invite sit side by side, so the code is in view
  assert.ok(media("(orientation: landscape) and (max-height: 520px) and (min-width: 560px)").some((m) => /\.dw-share \{ display: grid; grid-template-columns:/.test(m)));
});
