import assert from "node:assert/strict";
import test from "node:test";
import { airpodsItems, collectFindPins, deviceFindPin, itemFindPin } from "./wumpFind.ts";

test("a sharing device becomes a Find pin", () => {
  const pin = deviceFindPin({
    device_id: "abc",
    label: "iPhone",
    share_location: true,
    lat: 47.4979,
    lng: 19.0402,
    accuracy_m: 12,
    loc_at: "2026-12-19T12:00:00Z",
    lost: true,
  });
  assert.equal(pin?.id, "device:abc");
  assert.equal(pin?.lost, true);
  assert.equal(deviceFindPin({ device_id: "abc", label: "iPhone", share_location: false, lat: 47.5, lng: 19 }), null);
});

test("AirPods use the last stamped place, not a live bud radio", () => {
  const pin = itemFindPin({
    id: "buds",
    name: "AirPods Pro",
    kind: "airpods",
    lat: 47.5,
    lng: 19.04,
    accuracy_m: 18,
    place: "Mátyás utca",
    seen_at: "2026-12-19T12:01:00Z",
  });
  assert.equal(pin?.kind, "airpods");
  assert.equal(pin?.name, "AirPods Pro");
  assert.equal(itemFindPin({ id: "buds", name: "AirPods", kind: "airpods", lat: null, lng: null, accuracy_m: null, place: null, seen_at: null }), null);
});

test("Find collects devices and AirPods and skips empty rows", () => {
  const pins = collectFindPins(
    [
      { device_id: "phone", label: "Phone", share_location: true, lat: 47.5, lng: 19.04 },
      { device_id: "mac", label: "Mac", share_location: false, lat: 47.5, lng: 19.04 },
    ],
    [
      { id: "1", name: "AirPods", kind: "airpods", lat: 47.51, lng: 19.05, accuracy_m: 20, place: null, seen_at: null },
      { id: "2", name: "Keys", kind: "keys", lat: null, lng: null, accuracy_m: null, place: null, seen_at: null },
    ],
  );
  assert.deepEqual(pins.map((pin) => pin.id), ["device:phone", "item:1"]);
  assert.equal(airpodsItems([{ id: "1", name: "AirPods", kind: "airpods", lat: null, lng: null, accuracy_m: null, place: null, seen_at: null }]).length, 1);
});
