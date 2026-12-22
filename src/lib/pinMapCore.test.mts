import { test } from "node:test";
import assert from "node:assert/strict";
import { anyPinMoved, distanceMeters, pinFitSignature } from "./pinMapCore.ts";

// Regression tests for the battery-click freeze (1.49.0): the Devices sheet
// map used to rebuild the whole Leaflet map whenever a pin's coordinates
// changed at toFixed(4) precision (~11 m). These pin down the replacement
// rule: GPS jitter must NOT change the view-fit signature; a real move must.

const phone = { id: "phone", lat: 47.4979, lng: 19.0402 };

test("distanceMeters: known distances", () => {
  assert.equal(Math.round(distanceMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 0 })), 0);
  // 0.001° of latitude ≈ 111 m
  const d = distanceMeters({ lat: 47, lng: 19 }, { lat: 47.001, lng: 19 });
  assert.ok(d > 100 && d < 122, `expected ~111 m, got ${d}`);
  // Budapest → Vienna is ~214 km
  const far = distanceMeters({ lat: 47.4979, lng: 19.0402 }, { lat: 48.2082, lng: 16.3738 });
  assert.ok(far > 200_000 && far < 230_000, `expected ~214 km, got ${far}`);
});

test("pinFitSignature: GPS jitter inside a cell keeps the signature", () => {
  const base = pinFitSignature([phone]);
  // ±0.00004° ≈ ±4.5 m of jitter — the old toFixed(4) key flipped on this
  for (const [dLat, dLng] of [[0.00004, 0], [-0.00004, 0.00003], [0.00002, -0.00004], [0, 0]] as const) {
    assert.equal(pinFitSignature([{ ...phone, lat: phone.lat + dLat, lng: phone.lng + dLng }]), base, `jitter ${dLat},${dLng} must not refit`);
  }
  // same pins, different order → same signature
  const a = { id: "a", lat: 47.5, lng: 19.04 };
  const b = { id: "b", lat: 47.51, lng: 19.05 };
  assert.equal(pinFitSignature([a, b]), pinFitSignature([b, a]));
});

test("pinFitSignature: a real move or a set change refits", () => {
  const base = pinFitSignature([phone]);
  // ~0.01° ≈ 1.1 km away
  assert.notEqual(pinFitSignature([{ ...phone, lat: phone.lat + 0.01 }]), base);
  // pin added / removed
  assert.notEqual(pinFitSignature([phone, { id: "keys", lat: 47.5, lng: 19.05 }]), base);
  assert.notEqual(pinFitSignature([]), base);
  // path length is part of the signature
  assert.notEqual(pinFitSignature([phone], 12), pinFitSignature([phone], 13));
});

test("anyPinMoved: threshold at 150 m by default", () => {
  assert.equal(anyPinMoved([phone], [{ ...phone }]), false);
  assert.equal(anyPinMoved([phone], [{ ...phone, lat: phone.lat + 0.0005 }]), false); // ≈56 m
  assert.equal(anyPinMoved([phone], [{ ...phone, lat: phone.lat + 0.002 }]), true); // ≈222 m
  assert.equal(anyPinMoved([phone], []), true);
  assert.equal(anyPinMoved([], [phone]), true);
  assert.equal(anyPinMoved([phone], [{ ...phone, id: "other" }]), true);
});
