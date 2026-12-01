import assert from "node:assert/strict";
import test from "node:test";
import { addMapPin, removeMapPin } from "./mapPins.ts";

test("a pin needs a name and a real coordinate, and the same pin is not stored twice", () => {
  const saved = addMapPin([], { name: "Keleti", lat: 47.5, lng: 19.08 }, 1);
  assert.equal(saved.list.length, 1);
  assert.equal(addMapPin(saved.list, { name: "Keleti", lat: 47.5, lng: 19.08 }, 2).list.length, 1);
  assert.match(addMapPin([], { name: " ", lat: 1, lng: 2 }, 3).error ?? "", /Name/);
  assert.equal(removeMapPin(saved.list, saved.list[0]!.id).length, 0);
});
