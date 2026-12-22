import assert from "node:assert/strict";
import test from "node:test";
import { clampZoom, IDENTITY_ZOOM, isZoomed, MAX_SCALE, panBy, pinchZoom, toggleZoom, TOGGLE_SCALE, wheelZoom, zoomAt } from "./photoZoom.ts";

const view = { w: 400, h: 400 };
const content = { w: 400, h: 300 }; // letterboxed image box

test("clampZoom centres at 1x and clamps scale", () => {
  assert.deepEqual(clampZoom({ scale: 1, tx: 50, ty: -20 }, view, content), { scale: 1, tx: 0, ty: 0 });
  assert.equal(clampZoom({ scale: 99, tx: 0, ty: 0 }, view, content).scale, MAX_SCALE);
  assert.equal(clampZoom({ scale: 0.2, tx: 0, ty: 0 }, view, content).scale, 1);
});

test("clampZoom limits pan to half the overflow per axis", () => {
  // at 2x: scaled 800x600 in a 400x400 view -> max offsets (200, 100)
  const z = clampZoom({ scale: 2, tx: 999, ty: -999 }, view, content);
  assert.equal(z.tx, 200);
  assert.equal(z.ty, -100);
});

test("zoomAt keeps the focal point stationary", () => {
  const z = zoomAt(IDENTITY_ZOOM, { x: 100, y: 0 }, 2, view, content);
  assert.equal(z.scale, 2);
  // focal (100,0): tx = 100 - (100 - 0) * 2 = -100, inside the clamp range
  assert.equal(z.tx, -100);
  assert.equal(z.ty, 0);
  // zooming back out around the same point returns to identity
  const back = zoomAt(z, { x: 100, y: 0 }, 1, view, content);
  assert.deepEqual(back, { scale: 1, tx: 0, ty: 0 });
});

test("toggleZoom goes 1x -> 2.5x -> 1x", () => {
  const inZ = toggleZoom(IDENTITY_ZOOM, { x: 0, y: 0 }, view, content);
  assert.equal(inZ.scale, TOGGLE_SCALE);
  assert.ok(isZoomed(inZ));
  const out = toggleZoom(inZ, { x: 40, y: 40 }, view, content);
  assert.deepEqual(out, { scale: 1, tx: 0, ty: 0 });
  assert.ok(!isZoomed(out));
});

test("wheel zoom is exponential, directional and clamped", () => {
  const up = wheelZoom(IDENTITY_ZOOM, { x: 0, y: 0 }, -240, view, content);
  assert.ok(up.scale > 1.4 && up.scale < 1.6, `got ${up.scale}`);
  const down = wheelZoom(up, { x: 0, y: 0 }, 240, view, content);
  assert.ok(Math.abs(down.scale - 1) < 0.05, `got ${down.scale}`);
  const maxed = wheelZoom(IDENTITY_ZOOM, { x: 0, y: 0 }, -100000, view, content);
  assert.equal(maxed.scale, MAX_SCALE);
});

test("pinch zoom scales by distance ratio from the gesture start", () => {
  const z = pinchZoom(IDENTITY_ZOOM, 1, 100, 200, { x: 0, y: 0 }, view, content);
  assert.equal(z.scale, 2);
  const same = pinchZoom(IDENTITY_ZOOM, 1, 0, 200, { x: 0, y: 0 }, view, content);
  assert.equal(same.scale, 1); // degenerate start distance is a no-op
});

test("panBy only pans while zoomed and stays clamped", () => {
  assert.deepEqual(panBy(IDENTITY_ZOOM, 30, 30, view, content), { scale: 1, tx: 0, ty: 0 });
  const z = panBy({ scale: 2, tx: 0, ty: 0 }, 50, -40, view, content);
  assert.deepEqual(z, { scale: 2, tx: 50, ty: -40 });
  const clamped = panBy(z, 9999, 0, view, content);
  assert.equal(clamped.tx, 200);
});
