import test from "node:test";
import assert from "node:assert/strict";
import { RIDER_THEMES, backgroundFileOk, themeById } from "./riderLook.ts";

test("ride themes include synthwave and ice", () => {
  assert.equal(themeById("missing").id, "synth");
  assert.ok(RIDER_THEMES.some((t) => t.id === "ice"));
  assert.equal(new Set(RIDER_THEMES.map((t) => t.id)).size, RIDER_THEMES.length);
});

test("backgrounds are png or jpg under 8 MB", () => {
  assert.equal(backgroundFileOk({ type: "image/png", name: "night.png", size: 1000 }), null);
  assert.equal(backgroundFileOk({ type: "image/jpeg", name: "night.jpg", size: 1000 }), null);
  assert.equal(backgroundFileOk({ type: "", name: "night.jpeg", size: 1000 }), null);
  assert.match(backgroundFileOk({ type: "image/gif", name: "night.gif", size: 1000 }) ?? "", /PNG or JPG/);
  assert.match(backgroundFileOk({ type: "image/png", name: "big.png", size: 9 * 1024 * 1024 }) ?? "", /8 MB/);
});
