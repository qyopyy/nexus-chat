import assert from "node:assert/strict";
import test from "node:test";
import {
  cameraMovedEnough,
  closestNearby,
  clusterFaces,
  clusterNeedsPicker,
  keyedBasemapFailed,
  nearbyMeetLine,
  presenceBubble,
} from "./wumpPresence.ts";

test("presence bubble prefers a saved place role, then motion and street", () => {
  assert.equal(presenceBubble({ place_status: "home", activity: "still", place_name: "Home" }), "At home");
  assert.equal(presenceBubble({ activity: "walk", place_name: "Andrássy út" }), "Walking · Andrássy út");
  assert.equal(presenceBubble({ activity: "still" }), "Still");
  assert.equal(presenceBubble(null), null);
});

test("nearby meet line names the closest friend and a walk estimate", () => {
  const closest = closestNearby([
    { id: "b", name: "Bo", meters: 240 },
    { id: "a", name: "Ada", meters: 80 },
  ]);
  assert.equal(closest?.id, "a");
  assert.equal(nearbyMeetLine(closest, 1), "Ada is close · ~1 min walk");
  assert.equal(nearbyMeetLine(null, 4), null);
});

test("cluster picker opens when pins stay stacked", () => {
  assert.equal(clusterNeedsPicker(14, 400, 3), false);
  assert.equal(clusterNeedsPicker(17, 400, 3), true);
  assert.equal(clusterNeedsPicker(15, 12, 2), true);
  assert.equal(clusterNeedsPicker(18, 4, 1), false);
});

test("cluster faces keep three initials and a leftover count", () => {
  assert.deepEqual(clusterFaces(["Ada", "Bo", "Cy", "Di"]), { faces: ["A", "B", "C"], extra: 1, count: 4 });
});

test("camera skip ignores tiny GPS jitter", () => {
  const here = { lat: 47.4979, lng: 19.0402 };
  assert.equal(cameraMovedEnough(here, { lat: 47.49791, lng: 19.04021 }, 15, 15), false);
  assert.equal(cameraMovedEnough(here, { lat: 47.499, lng: 19.041 }, 15, 15), true);
  assert.equal(cameraMovedEnough(null, here, 15, 16), true);
});

test("keyed basemap errors are the ones that should fall back", () => {
  assert.equal(keyedBasemapFailed("Failed to fetch"), true);
  assert.equal(keyedBasemapFailed("AJAXError: 401"), true);
  assert.equal(keyedBasemapFailed("tile missing"), false);
});
