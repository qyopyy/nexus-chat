import assert from "node:assert/strict";
import test from "node:test";
import { applyNavCamera, lookAheadCenter, navCamera, normalizeBearing, smoothBearing, type NavMapLike } from "./navCamera.ts";
import { haversine } from "./navCore.ts";

const POS: [number, number] = [47.4979, 19.0402];

test("normalizeBearing wraps into [0, 360)", () => {
  assert.equal(normalizeBearing(0), 0);
  assert.equal(normalizeBearing(360), 0);
  assert.equal(normalizeBearing(-90), 270);
  assert.equal(normalizeBearing(725), 5);
});

test("smoothBearing takes the short way round the compass", () => {
  // 350° → 10° is a +20° turn, not −340°.
  const s = smoothBearing(350, 10, 0.5);
  assert.ok(s > 355 || s < 5, `expected near 0/360, got ${s}`);
  assert.equal(smoothBearing(null, 42), 42);
  assert.equal(smoothBearing(90, 90), 90);
  // A quarter-step toward a right angle lands between the two.
  const q = smoothBearing(0, 90, 0.25);
  assert.ok(q > 20 && q < 25, `expected ~22.5, got ${q}`);
});

test("lookAheadCenter moves the centre the asked distance along the bearing", () => {
  const north = lookAheadCenter(POS, 0, 100);
  assert.ok(Math.abs(haversine(POS, north) - 100) < 1.5);
  assert.ok(north[0] > POS[0] && Math.abs(north[1] - POS[1]) < 0.0005); // due north: latitude grows, longitude ~same
  const east = lookAheadCenter(POS, 90, 100);
  assert.ok(east[1] > POS[1] && Math.abs(east[0] - POS[0]) < 0.0005);
});

test("POV camera is tilted, zoomed in, heading-up and centred ahead of the driver", () => {
  const cam = navCamera({ view: "pov", pos: POS, headingDeg: 90 });
  assert.ok(cam);
  assert.equal(cam.bearing, 90);
  assert.ok(cam.pitch >= 45 && cam.pitch <= 60);
  assert.ok(cam.zoom >= 16.5);
  assert.ok(haversine(POS, cam.center) > 30); // centre sits ahead, driver low on screen
});

test("POV without any heading still tilts, facing north", () => {
  const cam = navCamera({ view: "pov", pos: POS, headingDeg: null });
  assert.ok(cam);
  assert.equal(cam.bearing, 0);
  assert.ok(cam.pitch > 0);
});

test("north-up follow is flat and unrotated; overview leaves the camera to the caller", () => {
  const north = navCamera({ view: "north", pos: POS, headingDeg: 123 });
  assert.deepEqual(north, { center: POS, zoom: 16.5, bearing: 0, pitch: 0 });
  assert.equal(navCamera({ view: "overview", pos: POS, headingDeg: 90 }), null);
});

test("applyNavCamera sends bearing/pitch only to engines that support them", () => {
  const cam = navCamera({ view: "pov", pos: POS, headingDeg: 45 })!;
  const calls: unknown[] = [];
  const glMap: NavMapLike = {
    setView: () => undefined,
    easeTo: (c, z, o) => calls.push(["easeTo", c, z, o]),
    flyTo: (c, z, o) => calls.push(["flyTo", c, z, o]),
    getBearing: () => 0,
  };
  assert.equal(applyNavCamera(glMap, cam, { fly: true }), true);
  const fly = calls[0] as [string, unknown, unknown, Record<string, unknown>];
  assert.equal(fly[0], "flyTo");
  assert.equal(fly[3].bearing, 45);
  assert.ok((fly[3].pitch as number) > 0);

  calls.length = 0;
  const plainMap: NavMapLike = {
    setView: (c, z) => calls.push(["setView", c, z]),
    easeTo: (c, z, o) => calls.push(["easeTo", c, z, o]),
  };
  assert.equal(applyNavCamera(plainMap, cam), true);
  const ease = calls[0] as [string, unknown, unknown, Record<string, unknown>];
  assert.equal(ease[0], "easeTo");
  assert.equal(ease[3].bearing, undefined);
  assert.equal(ease[3].pitch, undefined);

  assert.equal(applyNavCamera(null, cam), false);
});
