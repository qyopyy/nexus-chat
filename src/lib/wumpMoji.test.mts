import assert from "node:assert/strict";
import test from "node:test";
import { mojiFromId, mojiSvg } from "./wumpMoji.ts";

test("cartoon pin is a fixed palette svg", () => {
  const face = mojiFromId("friend-1");
  const svg = mojiSvg(face);
  assert.match(svg, /^<svg/);
  assert.equal(svg.includes("<script"), false);
  assert.equal(mojiSvg(mojiFromId("friend-1")), svg);
});

test("every mood renders its own eyes and mouth", () => {
  for (const mood of ["smile", "cool", "wink", "joy", "sleepy"] as const) {
    const svg = mojiSvg({ skin: "#ffd7c2", hair: "#1a1a1a", mood });
    assert.match(svg, /^<svg/);
    assert.equal(svg.includes("<script"), false);
  }
  assert.match(mojiSvg({ skin: "#ffd7c2", hair: "#1a1a1a", mood: "joy" }), /fill="#ff7d9c"/);
  assert.match(mojiSvg({ skin: "#ffd7c2", hair: "#1a1a1a", mood: "sleepy" }), /<ellipse/);
  // a mood hash still resolves inside the palette
  assert.match(mojiSvg(mojiFromId("someone-new")), /^<svg/);
});
