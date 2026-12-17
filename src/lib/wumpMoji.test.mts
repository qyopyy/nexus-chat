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
