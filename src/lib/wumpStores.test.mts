import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanParked } from "./wumpParked.ts";
import { cleanPhotoPins } from "./wumpPhotoPins.ts";

test("cleanParked validates coordinates and trims the note", () => {
  assert.deepEqual(cleanParked({ lat: 47.5, lng: 19.04, at: 123, note: "  Level B2  " }), { lat: 47.5, lng: 19.04, at: 123, note: "Level B2" });
  assert.equal(cleanParked({ lat: 999, lng: 0 }), null);
  assert.equal(cleanParked(null), null);
  assert.equal(cleanParked("nope"), null);
  assert.equal(cleanParked({ lat: 47.5, lng: 19.04, note: "   " })?.note, null);
});

test("cleanPhotoPins keeps the legacy shape and gates images", () => {
  const pins = cleanPhotoPins([
    { id: "a", name: "Spot", lat: 1, lng: 2 },
    { id: "b", name: "With photo", lat: 3, lng: 4, img: "data:image/jpeg;base64,xyz" },
    { id: "c", name: "Bad img", lat: 3, lng: 4, img: "https://example.com/x.png" },
    { id: "d", name: "Bad coords", lat: "x", lng: 4 },
    null,
  ]);
  assert.equal(pins.length, 3);
  assert.equal(pins[0].img, null);
  assert.match(pins[1].img ?? "", /^data:image\/jpeg/);
  assert.equal(pins[2].img, null);
});
